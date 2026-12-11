{-# LANGUAGE LambdaCase #-}
{-# LANGUAGE OverloadedStrings #-}

module TrackerSpec (spec) where

import Control.Concurrent (threadDelay)
import Control.Concurrent.STM
import Control.Monad (forM_, replicateM)
import Data.Aeson ((.=))
import Data.ByteString qualified as BS
import Data.List (nub, transpose)
import Data.Maybe (fromMaybe)
import Data.Text qualified as T
import Data.Word (Word64)
import GHC.Clock (getMonotonicTimeNSec)
import Harness
import Network.CIP45.Tracker
import Network.CIP45.Tracker.Wire
import Network.WebRTC.DataChannel
import Numeric (showHex)
import System.Timeout (timeout)
import Test.Hspec
import Test.QuickCheck
    ( Gen
    , forAllShow
    , ioProperty
    , shuffle
    , withMaxSuccess
    )

identifier :: BS.ByteString -> Id20
identifier = fromMaybe (error "fixture id must be twenty bytes") . mkId20

settings :: Harness -> Config
settings h =
    ( defaultConfig
        (identifier $ BS.replicate 20 83)
        (identifier $ BS.replicate 20 72)
    )
        { trackerUrls = [url h]
        , offerBound = 3
        , offerLimit = 8000000
        , announceLimit = 4000000
        , backoffInitial = 50000
        , backoffMaximum = 200000
        }

type Events = TVar [(Word64, Result)]

start :: Config -> (Client -> Events -> IO ()) -> IO ()
start config action = within (5 * announceLimit config + offerLimit config) $ withRuntime Silent $ \runtime -> do
    events <- newTVarIO []
    let report result = do
            timestamp <- getMonotonicTimeNSec
            atomically (modifyTVar' events ((timestamp, result) :))
    withClient
        runtime
        config
        report
        (`action` events)

within :: Int -> IO a -> IO a
within micros action =
    timeout micros action
        >>= maybe (fail "tracker behaviour deadline") pure

await :: Config -> IO a -> (a -> Bool) -> IO a
await config sample ready = within (2 * announceLimit config) loop
  where
    loop = do
        value <- sample
        if ready value then pure value else threadDelay 10000 >> loop

channel :: Config -> Events -> IO Channel
channel config events = within (2 * announceLimit config) $ atomically $ do
    results <- readTVar events
    case [ch | (_, ChannelOpen _ ch) <- results] of
        ch : _ -> pure ch
        [] -> retry

counts :: Events -> IO (Int, Int, Int)
counts events = do
    results <- map snd <$> readTVarIO events
    pure
        ( length [() | TrackerAnswered <- results]
        , length [() | NoTrackerAnswered <- results]
        , length [() | ChannelOpen _ _ <- results]
        )

echo :: Channel -> IO ()
echo ch = do
    let bytes = BS.pack [0, 255, 1, 128, 0]
        readMessage =
            nextChannelEvent ch >>= \case
                Message bs -> pure bs
                ChannelError why -> fail why
                ChannelClosed -> fail "channel closed during echo"
                _ -> readMessage
    sendMessage ch bytes
    readMessage >>= (`shouldBe` bytes)

peer :: Harness -> Int -> IO ()
peer h offers = command h "peer" ["offers" .= offers]

withTracker :: (Harness -> Config -> IO ()) -> IO ()
withTracker action = withHarness "normal" 30 $ \h -> action h (settings h)

spec :: Spec
spec = do
    -- Ruling: The transport of the first milestone.
    it
        "opens our announced offer and echoes binary bytes in both directions"
        $ withTracker
        $ \h config -> do
            peer h 0
            start config $ \client events -> do
                ch <- channel config events
                stopClient client
                echo ch
                counts events >>= (`shouldBe` (1, 0, 1))

    -- Ruling: The transport of the first milestone (offer id routing).
    it
        "opens the offer named by the answer and ignores an unknown offer id"
        $ withTracker
        $ \h config -> do
            command h "hold" []
            peer h 0
            start config $ \_ events -> do
                snapshot <- await config (stats h) held
                let batches = map ids (announces snapshot)
                batches
                    `shouldSatisfy` any (\xs -> length (nub xs) >= 2 && T.replicate 20 "!" `notElem` xs)
                threadDelay (announceLimit config `div` 2)
                counts events >>= (`shouldBe` (1, 0, 0))
                command h "release" []
                channel config events >>= echo

    -- Ruling: The transport of the first milestone (wallet originates the offer).
    it "answers an incoming offer and opens its channel" $ withTracker $ \h config ->
        start config $ \_ events -> do
            _ <- await config (counts events) (== (1, 0, 0))
            peer h 1
            channel config events >>= echo

    -- Ruling: The transport of the first milestone (bounded outstanding offers).
    it
        "withdraws unanswered offers, closes their peers and respects the live bound"
        $ withHarness "normal" 1
        $ \h -> do
            let config = (settings h){offerLimit = 2400000, offerBound = 2}
            start config $ \client _ -> do
                let sample = pendingOffers client (url h)
                _ <- await config (stats h) (not . all (null . ids) . announces)
                initial <- sample
                length initial `shouldSatisfy` (\n -> n > 0 && n <= offerBound config)
                let initialIds = map fst initial
                    bounded = do
                        active <- sample
                        length active `shouldSatisfy` (<= offerBound config)
                        pure active
                -- A second announce falls inside the first pool's lifetime.
                _ <- await config (bounded >> stats h) ((>= 2) . length . announces)
                active <- bounded
                map fst active `shouldSatisfy` (\live -> all (`elem` live) initialIds)
                _ <-
                    within (offerLimit config - 1000000 + backoffMaximum config) $
                        await config bounded (all ((`notElem` initialIds) . fst))
                forM_ initial $ \(_, pc) ->
                    getLocalDescription pc `shouldThrow` \case
                        HandleClosed _ -> True
                        NativeError _ _ -> False

    -- Ruling: The trackers the program announces on (tracker-selected interval).
    it "reannounces at the returned interval with fresh offers" $ forM_ [1, 2] $ \seconds ->
        withHarness "normal" seconds $ \h -> do
            let config = (settings h){offerLimit = 400000}
            start config $ \_ events -> do
                snapshot <- await config (stats h) ((>= 2) . length . announces)
                case announces snapshot of
                    first : second : _ -> do
                        let elapsed = time second - time first
                            expected = fromIntegral seconds * 1000
                        elapsed
                            `shouldSatisfy` (\ms -> ms >= expected - 100 && ms <= expected + 500)
                        ids first `shouldSatisfy` (not . null)
                        ids second
                            `shouldSatisfy` (\xs -> not (null xs) && all (`notElem` ids first) xs)
                    _ -> expectationFailure "missing second announce"
                counts events >>= (`shouldBe` (1, 0, 0))

    -- scanTickBelowLimit, scanLimitHonoured.
    it
        "reconnects, reannounces and connects a peer arriving after the drop"
        $ withTracker
        $ \h config ->
            start config $ \_ events -> do
                _ <- await config (counts events) (== (1, 0, 0))
                command h "drop" ["silent" .= False]
                _ <-
                    await
                        config
                        (stats h)
                        (\s -> connections s >= 2 && length (announces s) >= 2)
                peer h 1
                channel config events >>= echo
                counts events >>= (`shouldBe` (1, 0, 1))

    -- trackerUnreachableOnlyIfNoneAnswered, trackerAnswerStartsScan.
    it
        "opens a channel when one tracker cannot resolve and the other answers"
        $ forM_ [id, reverse]
        $ \order -> withTracker $ \h config -> do
            peer h 0
            start config{trackerUrls = order [unresolved, url h]} $ \_ events -> do
                channel config events >>= echo
                counts events >>= (`shouldBe` (1, 0, 1))

    -- trackerUnreachableOnlyIfNoneAnswered, noTrackerEndsRun.
    it
        "reports no tracker answered once after every tracker fails, including a silent one"
        $ withHarness "silent" 1
        $ \h -> do
            let config =
                    (settings h)
                        { trackerUrls = [unresolved, url h]
                        , announceLimit = 600000
                        }
            startedAt <- getMonotonicTimeNSec
            start config $ \_ events -> do
                _ <- await config (stats h) (not . null . announces)
                _ <- await config (counts events) (/= (0, 0, 0))
                results <- readTVarIO events
                reportedAt <- case [at | (at, NoTrackerAnswered) <- results] of
                    [at] -> pure at
                    _ -> fail "expected one final tracker failure"
                (reportedAt - startedAt)
                    `shouldSatisfy` (>= fromIntegral (announceLimit config) * 1000)
                threadDelay (2 * announceLimit config)
                counts events >>= (`shouldBe` (0, 1, 0))

    -- trackerAnswerStartsScan, scanTickBelowLimit, scanLimitHonoured.
    it "keeps reconnecting after the only answering tracker is lost" $ withTracker $ \h defaults -> do
        let config = defaults{announceLimit = 700000}
        start config $ \_ events -> do
            _ <- await config (counts events) (== (1, 0, 0))
            command h "drop" ["silent" .= True]
            _ <-
                await
                    config
                    (stats h)
                    (\s -> connections s >= 2 && length (announces s) >= 2)
            command h "drop" ["silent" .= True]
            _ <-
                await
                    config
                    (stats h)
                    (\s -> connections s >= 3 && length (announces s) >= 3)
            threadDelay (2 * announceLimit config)
            counts events >>= (`shouldBe` (1, 0, 0))

    -- Ruling: The transport of the first milestone (WebTorrent binary strings).
    it
        "round-trips all 256 octets in each tracker id using the reference encoding"
        $ withMaxSuccess 5
        $ forAllShow
            genIdTriples
            (const "three columns covering all 256 octets")
        $ \triples -> ioProperty $ withHarness "normal" 1 $ \h -> do
            forM_ triples $ \family -> do
                let raw = map identifier family
                    hex bs =
                        concatMap
                            (\b -> if b < 16 then '0' : showHex b "" else showHex b "")
                            (BS.unpack bs)
                replies <-
                    rpc h "roundtrip" ["ids" .= map encodeId raw, "hex" .= map hex family]
                map decodeId replies `shouldBe` map Just raw
            pure True
  where
    unresolved = "ws://tracker.invalid:80/announce"

-- Each column independently covers every octet, in arbitrary order, on every trial.
genIdTriples :: Gen [[BS.ByteString]]
genIdTriples = do
    columns <- replicateM 3 $ do
        bytes <- shuffle [0 .. 255]
        let padded = BS.pack (bytes ++ take 4 bytes)
        pure [BS.take 20 (BS.drop offset padded) | offset <- [0, 20 .. 240]]
    pure (transpose columns)
