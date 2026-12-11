# Functions

Final signatures, as shipped by the pull request.

## Tracker client (`Network.CIP45.Tracker`)

- `withClient :: Runtime -> Config -> (Result -> IO ()) -> (Client -> IO a) -> IO a` starts the client inside the
  supplied runtime and stops it when the scope exits. The result handler is called one result at a time.
- `stopClient :: Client -> IO ()` closes every tracker connection and every peer connection except the one handed
  over by `ChannelOpen`; it returns once they are closed, and no result is reported afterwards. Repeated calls succeed.
- `pendingOffers :: Client -> Text -> IO [(Id20, Peer)]` is a snapshot of our offers on one tracker whose channel has
  not opened yet, with their peer connections.
- `defaultConfig :: Id20 -> Id20 -> Config` takes the info hash and our peer id; `defaultAnnounceLimit :: Int` is
  fifteen seconds.
- `data Result = TrackerAnswered | NoTrackerAnswered | ChannelOpen Peer Channel`.
- `Config` fields: `trackerUrls`, `infoHash`, `peerId`, `iceServers`, `offerBound`, `offerLimit`, `announceLimit`,
  `backoffInitial`, `backoffMaximum`. Durations are microseconds.

The supplied runtime outlives the client so the winning peer and channel remain usable after `stopClient`. The client
keeps reading the winning peer's events until the caller or the runtime closes it.

## Wire encoding (`Network.CIP45.Tracker.Wire`)

- `mkId20 :: ByteString -> Maybe Id20`, `idBytes :: Id20 -> ByteString`.
- `encodeId :: Id20 -> Text` and `decodeId :: Text -> Maybe Id20`: one code point per byte.
- `encodeAnnouncement :: Announcement -> ByteString` and `encodeReply :: Reply -> ByteString` build the JSON text of
  an announce with offers and of an answer to a relayed offer.
- `decodeInbound :: ByteString -> Maybe Inbound` reads an announce response, a relayed offer, a relayed answer or a
  tracker failure.
