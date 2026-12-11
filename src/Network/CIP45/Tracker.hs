{-# LANGUAGE OverloadedStrings #-}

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

import Data.Text (Text)
import Network.CIP45.Tracker.Wire (Id20)
import Network.WebRTC.DataChannel (Channel, Peer, Runtime)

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
    -- ^ Maximum outstanding offers per tracker.
    , offerLimit :: Int
    -- ^ Lifetime of an unanswered offer.
    , announceLimit :: Int
    -- ^ Deadline for a first tracker response.
    , backoffInitial :: Int
    -- ^ First reconnect delay.
    , backoffMaximum :: Int
    -- ^ Maximum reconnect delay.
    }
    deriving (Eq, Show)

-- | Default per-tracker announce deadline of fifteen seconds.
defaultAnnounceLimit :: Int
defaultAnnounceLimit = 15000000

-- | Veridian's tracker list, five offers, and a fifty-second offer lifetime.
defaultConfig :: Id20 -> Id20 -> Config
defaultConfig swarm local =
    Config
        [ "wss://tracker.webtorrent.dev:443/announce"
        , "wss://dev.btt.cf-identity-wallet.metadata.dev.cf-deployments.org"
        ]
        swarm
        local
        []
        5
        50000000
        defaultAnnounceLimit
        250000
        5000000

-- | Events delivered to the run.
data Result
    = -- | First successful announce.
      TrackerAnswered
    | -- | Every endpoint failed before any answer.
      NoTrackerAnswered
    | -- | Winning peer and channel transferred to the caller.
      ChannelOpen Peer Channel

-- | Handle for a running tracker client.
data Client

-- | Start announcing inside the supplied runtime and stop on scope exit.
withClient
    :: Runtime -> Config -> (Result -> IO ()) -> (Client -> IO a) -> IO a
withClient = error "withClient: not implemented"

-- | Close connections and pending peers, preserving the handed-over peer.
stopClient :: Client -> IO ()
stopClient = error "stopClient: not implemented"

-- | Snapshot of outstanding offers on one tracker, paired with their native peers.
pendingOffers :: Client -> Text -> IO [(Id20, Peer)]
pendingOffers = error "pendingOffers: not implemented"
