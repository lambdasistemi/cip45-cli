{-# LANGUAGE LambdaCase #-}
{-# LANGUAGE OverloadedStrings #-}

{- |
Module      : Network.CIP45.Tracker
Description : Find a wallet through WebTorrent trackers
Copyright   : (c) Lambda Sistemi
License     : Apache-2.0

A WebTorrent tracker client that opens one WebRTC data channel to a
wallet.

The client connects to every tracker of its list at once, over a
WebSocket each, and announces the swarm with a bounded pool of WebRTC
offers. It answers offers the wallet relays through a tracker, and it
applies the wallet's answers to its own offers, matched by offer id.
The first data channel that opens, in either direction, is handed to
the caller.

Each tracker is independent: one that does not resolve, refuses the
connection, drops it or stays silent is retried with a growing delay
while the others carry on.

Three results are reported to the run, each at most once:

* 'TrackerAnswered' at the first announce response from any tracker;
* 'NoTrackerAnswered' only when every tracker of the list has failed
  before any answered, and never after 'TrackerAnswered';
* 'ChannelOpen' with the first data channel that opens.

After 'TrackerAnswered', losing every tracker connection is not a
result: the client keeps reconnecting, and the run's scan limit
decides when to give up.
-}
module Network.CIP45.Tracker
    ( Config (..)
    , defaultConfig
    , defaultAnnounceLimit
    , Result (..)
    , Client
    , withClient
    , stopClient
    , pendingOffers
    ) where

import Control.Concurrent (threadDelay)
import Control.Concurrent.Async
    ( Async
    , asyncWithUnmask
    , cancel
    , race_
    , waitCatchSTM
    )
import Control.Concurrent.MVar (MVar, newMVar, withMVar)
import Control.Concurrent.STM
    ( STM
    , TMVar
    , TVar
    , atomically
    , check
    , modifyTVar'
    , newEmptyTMVar
    , newEmptyTMVarIO
    , newTVarIO
    , orElse
    , putTMVar
    , readTMVar
    , readTVar
    , readTVarIO
    , registerDelay
    , retry
    , stateTVar
    , takeTMVar
    , tryPutTMVar
    , tryReadTMVar
    , writeTMVar
    , writeTVar
    )
import Control.Exception
    ( Exception
    , SomeAsyncException
    , bracket
    , catch
    , finally
    , fromException
    , mask_
    , throwIO
    )
import Control.Monad (forM, replicateM, unless, void, when, (>=>))
import Data.Foldable (for_, traverse_)
import Data.IntSet (IntSet)
import Data.IntSet qualified as IntSet
import Data.Map.Strict (Map)
import Data.Map.Strict qualified as Map
import Data.Maybe (catMaybes, fromMaybe, isJust, isNothing)
import Data.Text (Text)
import Data.Text qualified as T
import Data.Unique (Unique, newUnique)
import Network.CIP45.Tracker.Wire
    ( Announcement (..)
    , Id20
    , Inbound (..)
    , Reply (..)
    , decodeInbound
    , encodeAnnouncement
    , encodeReply
    , mkId20
    )
import Network.URI
    ( URI (..)
    , URIAuth (..)
    , parseURI
    )
import Network.WebRTC.DataChannel
    ( Channel
    , ChannelEvent (..)
    , Description (..)
    , DescriptionType (..)
    , GatheringState (..)
    , Peer
    , PeerEvent (..)
    , Runtime
    , getLocalDescription
    , nextChannelEvent
    , nextPeerEvent
    , setLocalDescription
    , setRemoteDescription
    , withChannel
    , withPeer
    )
import Network.WebSockets qualified as WS
import System.Random.Stateful (globalStdGen, uniformByteStringM)
import System.Timeout (timeout)
import Wuss qualified

-- | Connection and timing parameters. Durations are in microseconds.
data Config = Config
    { trackerUrls :: [Text]
    -- ^ WebSocket endpoints announced on concurrently.
    , infoHash :: Id20
    -- ^ Swarm for this run.
    , peerId :: Id20
    -- ^ Local participant.
    , iceServers :: [String]
    -- ^ ICE server URLs passed to libdatachannel.
    , offerBound :: Int
    {- ^ Maximum outstanding offers per tracker, and maximum offers
    from other peers being answered per tracker.
    -}
    , offerLimit :: Int
    {- ^ Lifetime of an offer whose channel has not opened, ours or
    one we answered.
    -}
    , announceLimit :: Int
    {- ^ Time a tracker has to answer an announce, the connection
    included for the first one, before it counts as failed.
    -}
    , backoffInitial :: Int
    -- ^ First reconnect delay.
    , backoffMaximum :: Int
    -- ^ Maximum reconnect delay.
    }
    deriving (Eq, Show)

-- | Default per-tracker announce deadline of fifteen seconds.
defaultAnnounceLimit :: Int
defaultAnnounceLimit = 15000000

{- | Veridian's tracker list, five offers, a fifty-second offer
lifetime, the default announce limit, and reconnect delays from a
quarter of a second to five seconds.
-}
defaultConfig
    :: Id20
    -- ^ Swarm for this run.
    -> Id20
    -- ^ Local participant.
    -> Config
defaultConfig swarm local =
    Config
        { trackerUrls =
            [ "wss://tracker.webtorrent.dev:443/announce"
            , "wss://dev.btt.cf-identity-wallet.metadata.dev.cf-deployments.org"
            ]
        , infoHash = swarm
        , peerId = local
        , iceServers = []
        , offerBound = 5
        , offerLimit = 50000000
        , announceLimit = defaultAnnounceLimit
        , backoffInitial = 250000
        , backoffMaximum = 5000000
        }

-- | Events delivered to the run.
data Result
    = -- | First successful announce.
      TrackerAnswered
    | -- | Every endpoint failed before any answer.
      NoTrackerAnswered
    | {- | Winning peer and channel transferred to the caller.

      The channel is open. The caller owns both and closes the peer
      when done; until then the client keeps reading the peer's
      events, so the caller reads only the channel.
      -}
      ChannelOpen Peer Channel

-- | Handle for a running tracker client.
data Client = Client
    { clientConfig :: Config
    , clientRuntime :: Runtime
    , clientReport :: Result -> IO ()
    , clientRun :: TVar Run
    , clientReporting :: MVar ()
    , clientTasks :: TVar (Map Unique (Async ()))
    , clientTrackers :: [Tracker]
    }

-- | What the run has been told, and whether the client still runs.
data Run = Run
    { runStopped :: Bool
    , runAnswered :: Bool
    , runUnreachable :: Bool
    , runOpened :: Bool
    , runFailed :: IntSet
    -- ^ Trackers that have failed at least once.
    }

data Tracker = Tracker
    { trackerIndex :: Int
    , trackerUrl :: Text
    , trackerOffers :: TVar (Map Id20 Pending)
    , trackerAnswering :: TVar Int
    }

-- | One of our offers, waiting for its answer or its channel.
data Pending = Pending
    { pendingPeer :: TMVar Peer
    -- ^ Filled once the peer connection exists.
    , pendingAnswer :: TMVar Text
    }

{- | Start announcing inside the supplied runtime and stop on scope exit.

The result handler is called from the client's threads, one call at a
time. The runtime must outlive the scope, so that a channel handed over
by 'ChannelOpen' stays usable after the client stops.
-}
withClient
    :: Runtime -> Config -> (Result -> IO ()) -> (Client -> IO a) -> IO a
withClient runtime config report =
    bracket (startClient runtime config report) stopClient

startClient :: Runtime -> Config -> (Result -> IO ()) -> IO Client
startClient runtime config report = do
    run <- newTVarIO $ Run False False False False IntSet.empty
    reporting <- newMVar ()
    tasks <- newTVarIO Map.empty
    trackers <- forM (zip [0 ..] (trackerUrls config)) $ \(i, url) ->
        Tracker i url <$> newTVarIO Map.empty <*> newTVarIO 0
    let client =
            Client
                { clientConfig = config
                , clientRuntime = runtime
                , clientReport = report
                , clientRun = run
                , clientReporting = reporting
                , clientTasks = tasks
                , clientTrackers = trackers
                }
    -- An empty list has no tracker that could answer.
    void $ settle client (pure ()) (unreachable client)
    for_ trackers $ \t -> spawn client $ const $ trackerLoop client t
    pure client

{- | Close connections and pending peers, preserving the handed-over peer.

Returns once every tracker connection and every other peer connection
is closed. No result is reported afterwards. Repeated calls succeed.
-}
stopClient :: Client -> IO ()
stopClient client = do
    tasks <- atomically $ do
        modifyTVar' (clientRun client) $ \r -> r{runStopped = True}
        Map.elems <$> readTVar (clientTasks client)
    mapM_ cancel tasks

{- | Snapshot of outstanding offers on one tracker, paired with their
native peers: our offers whose channel has not opened yet. An address
that is not in the list has none.
-}
pendingOffers :: Client -> Text -> IO [(Id20, Peer)]
pendingOffers client url =
    case filter ((== url) . trackerUrl) (clientTrackers client) of
        t : _ -> atomically $ do
            offers <- Map.toList <$> readTVar (trackerOffers t)
            fmap catMaybes $ forM offers $ \(offer, p) ->
                fmap (offer,) <$> tryReadTMVar (pendingPeer p)
        [] -> pure []

-- Results

{- | Decide a result against the run and report it. Decisions and
reports happen in one order, one at a time. The extra transaction runs
only when there is a result to report.
-}
settle :: Client -> STM () -> (Run -> (Run, Maybe Result)) -> IO Bool
settle client also decide =
    withMVar (clientReporting client) $ \_ -> do
        decided <- atomically $ do
            (run, result) <- decide <$> readTVar (clientRun client)
            writeTVar (clientRun client) run
            traverse_ (const also) result
            pure result
        traverse_ (clientReport client) decided
        pure (isJust decided)

answered :: Run -> (Run, Maybe Result)
answered run
    | runStopped run || runAnswered run || runUnreachable run =
        (run, Nothing)
    | otherwise = (run{runAnswered = True}, Just TrackerAnswered)

unreachable :: Client -> Run -> (Run, Maybe Result)
unreachable client run
    | runStopped run || runAnswered run || runUnreachable run =
        (run, Nothing)
    | IntSet.size (runFailed run) < length (clientTrackers client) =
        (run, Nothing)
    | otherwise = (run{runUnreachable = True}, Just NoTrackerAnswered)

failed :: Client -> Tracker -> Run -> (Run, Maybe Result)
failed client t run =
    unreachable
        client
        run{runFailed = IntSet.insert (trackerIndex t) (runFailed run)}

opened :: Peer -> Channel -> Run -> (Run, Maybe Result)
opened pc ch run
    | runStopped run || runOpened run = (run, Nothing)
    | otherwise = (run{runOpened = True}, Just (ChannelOpen pc ch))

-- Tasks

{- | Run a task that 'stopClient' cancels. The task receives the
transaction that removes it from the cancelled set, for the task that
hands its peer over. Refused once the client is stopping.
-}
spawn :: Client -> (STM () -> IO ()) -> IO (Maybe (Async ()))
spawn client body = mask_ $ do
    key <- newUnique
    registered <- newEmptyTMVarIO
    let release = modifyTVar' (clientTasks client) (Map.delete key)
    task <- asyncWithUnmask $ \unmask ->
        unmask (atomically (readTMVar registered) >> body release)
            `finally` atomically release
    accepted <- atomically $ do
        stopped <- runStopped <$> readTVar (clientRun client)
        unless stopped $ do
            modifyTVar' (clientTasks client) (Map.insert key task)
            putTMVar registered ()
        pure (not stopped)
    if accepted then pure (Just task) else Nothing <$ cancel task

-- | Run an action, giving 'Nothing' on any synchronous exception.
attempt :: IO a -> IO (Maybe a)
attempt action =
    (Just <$> action) `catch` \e -> case fromException e of
        Just (async :: SomeAsyncException) -> throwIO async
        Nothing -> pure Nothing

-- Trackers

-- | Connect, announce and reconnect with backoff, until the run is over.
trackerLoop :: Client -> Tracker -> IO ()
trackerLoop client t = go (backoffInitial config)
  where
    config = clientConfig client
    go delay = do
        heard <- session client t
        void $ settle client (pure ()) (failed client t)
        over <- runUnreachable <$> readTVarIO (clientRun client)
        unless over $ do
            let wait = if heard then backoffInitial config else delay
            threadDelay wait
            go (min (backoffMaximum config) (2 * wait))

-- | Why a connection or a negotiation was given up.
newtype Abandoned = Abandoned Text deriving (Show)

instance Exception Abandoned

{- | One connection to a tracker, until it fails, closes or misses the
announce limit. Says whether the tracker answered on it.
-}
session :: Client -> Tracker -> IO Bool
session client t = do
    heard <- newTVarIO False
    -- The first deadline covers the connection as well as the announce.
    awaiting <- registerDelay (announceLimit config) >>= newTVarIO . Just
    _ <-
        attempt
            $ race_ (expire awaiting)
            $ connect (trackerUrl t) (converse client t heard awaiting)
    readTVarIO heard
  where
    config = clientConfig client
    expire awaiting =
        atomically $ readTVar awaiting >>= maybe retry (readTVar >=> check)

-- | Open a WebSocket to a @ws@ or @wss@ address.
connect :: Text -> WS.ClientApp a -> IO a
connect url app = case parseURI (T.unpack url) of
    Just uri@URI{uriAuthority = Just auth}
        | uriScheme uri == "ws:" ->
            WS.runClient (host auth) (port auth 80) (path uri) app
        | uriScheme uri == "wss:" ->
            Wuss.runSecureClient
                (host auth)
                (fromIntegral (port auth 443))
                (path uri)
                app
    _ -> throwIO $ Abandoned $ "not a WebSocket address: " <> url
  where
    host = filter (`notElem` ("[]" :: String)) . uriRegName
    port :: URIAuth -> Int -> Int
    port auth fallback = case uriPort auth of
        ':' : digits | [(p, "")] <- reads digits -> p
        _ -> fallback
    path uri =
        (if null (uriPath uri) then "/" else uriPath uri) ++ uriQuery uri

{- | Announce, then follow the tracker: responses, relayed offers and
answers, and reannounces at the interval it asks for.
-}
converse
    :: Client
    -> Tracker
    -> TVar Bool
    -> TVar (Maybe (TVar Bool))
    -> WS.Connection
    -> IO ()
converse client t heard awaiting conn = do
    interval <- newEmptyTMVarIO
    announce True
    race_ (receive interval) (reannounce interval)
  where
    config = clientConfig client
    announce started = do
        offers <- topUp client t
        deadline <- registerDelay (announceLimit config)
        atomically $
            readTVar awaiting >>= \case
                Nothing -> writeTVar awaiting (Just deadline)
                Just _ -> pure ()
        WS.sendTextData conn $
            encodeAnnouncement
                Announcement
                    { announcementSwarm = infoHash config
                    , announcementPeer = peerId config
                    , announcementStarted = started
                    , announcementOffers = offers
                    }
    reannounce interval = do
        seconds <- atomically $ takeTMVar interval
        threadDelay (seconds * 1000000)
        announce False
        reannounce interval
    receive interval = do
        frame <- WS.receiveData conn
        case decodeInbound frame of
            Just (TrackerFailure reason) -> throwIO (Abandoned reason)
            Just (AnnounceResponse swarm seconds)
                | swarm == infoHash config -> do
                    atomically $ do
                        writeTVar awaiting Nothing
                        writeTVar heard True
                    _ <- settle client (pure ()) answered
                    over <- runUnreachable <$> readTVarIO (clientRun client)
                    when over $ throwIO (Abandoned "no tracker answered")
                    -- Webtorrent's own default, two minutes.
                    atomically $ writeTMVar interval (fromMaybe 120 seconds)
            Just (RelayedAnswer swarm from offer sdp)
                | swarm == infoHash config && from /= peerId config ->
                    atomically $ do
                        offers <- readTVar (trackerOffers t)
                        for_ (Map.lookup offer offers) $ \p ->
                            tryPutTMVar (pendingAnswer p) sdp
            Just (RelayedOffer swarm from offer sdp)
                | swarm == infoHash config && from /= peerId config ->
                    answerOffer client t conn from offer sdp
            _ -> pure ()
        receive interval

-- Offers

{- | Bring the tracker's pool of our offers up to the bound and give
the new ones, each with its complete SDP. The bound is checked and the
new offers take their places in one transaction.
-}
topUp :: Client -> Tracker -> IO [(Id20, Text)]
topUp client t = do
    candidates <- replicateM (offerBound (clientConfig client)) freshId
    reserved <- atomically $ do
        offers <- readTVar (trackerOffers t)
        let wanted = offerBound (clientConfig client) - Map.size offers
        fresh <- forM (take wanted candidates) $ \offer ->
            (offer,) <$> (Pending <$> newEmptyTMVar <*> newEmptyTMVar)
        writeTVar (trackerOffers t) (Map.union offers (Map.fromList fresh))
        pure fresh
    started <- forM reserved $ \(offer, pending) -> do
        slot <- newEmptyTMVarIO
        task <- spawn client (ourOffer client t offer pending slot)
        when (isNothing task)
            $ atomically
            $ modifyTVar' (trackerOffers t) (Map.delete offer)
        pure (offer, slot, task)
    fmap catMaybes $ forM started $ \(offer, slot, task) -> case task of
        Nothing -> pure Nothing
        Just a ->
            atomically $
                (Just . (offer,) <$> readTMVar slot)
                    `orElse` (Nothing <$ waitCatchSTM a)

{- | One of our offers: gather it, hand its SDP to the announce and
wait for its answer, within the offer limit from creation. An answered
offer has one more offer limit for its channel to open. The peer is
closed before the offer leaves the pool.
-}
ourOffer
    :: Client
    -> Tracker
    -> Id20
    -> Pending
    -> TMVar Text
    -> STM ()
    -> IO ()
ourOffer client t offer pending slot release =
    flip finally (atomically leave) $
        withPeer (clientRuntime client) (iceServers config) $ \pc ->
            withChannel pc "cip45" $ \ch -> do
                atomically $ putTMVar (pendingPeer pending) pc
                reply <- timeout (offerLimit config) $ do
                    gathered pc Offer >>= atomically . putTMVar slot
                    atomically $ readTMVar (pendingAnswer pending)
                for_ reply $ \remote -> do
                    connected <- timeout (offerLimit config) $ do
                        setRemoteDescription pc $
                            Description Answer (T.unpack remote)
                        channelOpen ch
                    for_ connected $ \_ ->
                        win client (release >> leave) pc ch
  where
    config = clientConfig client
    leave = modifyTVar' (trackerOffers t) (Map.delete offer)

{- | Answer an offer relayed from another peer, through the tracker
connection it came on, with its original offer id.
-}
answerOffer
    :: Client -> Tracker -> WS.Connection -> Id20 -> Id20 -> Text -> IO ()
answerOffer client t conn from offer sdp = do
    admitted <- atomically $ stateTVar (trackerAnswering t) $ \n ->
        if n < offerBound config then (True, n + 1) else (False, n)
    when admitted $ do
        let done = atomically $ modifyTVar' (trackerAnswering t) (subtract 1)
        task <- spawn client $ \release -> flip finally done $
            withPeer (clientRuntime client) (iceServers config) $ \pc -> do
                negotiated <- timeout (offerLimit config) $ do
                    setRemoteDescription pc (Description Offer (T.unpack sdp))
                    local <- gathered pc Answer
                    WS.sendTextData conn $
                        encodeReply
                            Reply
                                { replySwarm = infoHash config
                                , replyPeer = peerId config
                                , replyTo = from
                                , replyOffer = offer
                                , replySdp = local
                                }
                    ch <- incoming pc
                    ch <$ channelOpen ch
                for_ negotiated $ \ch -> win client release pc ch
        when (isNothing task) done
  where
    config = clientConfig client

{- | Claim the run's channel. The winner leaves the cancelled set, is
reported, and keeps its peer open until the caller or the runtime
closes it. A later channel is closed with its peer.
-}
win :: Client -> STM () -> Peer -> Channel -> IO ()
win client release pc ch = do
    won <- settle client release (opened pc ch)
    when won drain
  where
    drain = nextPeerEvent pc >> drain

-- | Set the local description and give its SDP once gathering is complete.
gathered :: Peer -> DescriptionType -> IO Text
gathered pc role = do
    setLocalDescription pc role
    let complete =
            nextPeerEvent pc >>= \case
                GatheringState Complete -> pure ()
                _ -> complete
    complete
    Description _ sdp <- getLocalDescription pc
    pure (T.pack sdp)

-- | The first channel the remote peer opens.
incoming :: Peer -> IO Channel
incoming pc =
    nextPeerEvent pc >>= \case
        Incoming ch -> pure ch
        _ -> incoming pc

-- | Wait until the channel is open.
channelOpen :: Channel -> IO ()
channelOpen ch =
    nextChannelEvent ch >>= \case
        Opened -> pure ()
        ChannelError why -> throwIO (Abandoned (T.pack why))
        ChannelClosed -> throwIO (Abandoned "channel closed")
        _ -> channelOpen ch

freshId :: IO Id20
freshId =
    fromMaybe (error "freshId: twenty random bytes")
        . mkId20
        <$> uniformByteStringM 20 globalStdGen
