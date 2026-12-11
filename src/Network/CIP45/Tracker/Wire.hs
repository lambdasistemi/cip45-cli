{-# LANGUAGE OverloadedStrings #-}

{- |
Module      : Network.CIP45.Tracker.Wire
Description : WebTorrent tracker messages and their byte encoding
Copyright   : (c) Lambda Sistemi
License     : Apache-2.0

The messages a WebTorrent tracker exchanges over a WebSocket, as JSON
text frames.

Three fields are twenty raw bytes: the swarm's info hash, a peer id and
an offer id. They travel as JSON strings in which each byte is one code
point from 0 to 255, the way the JavaScript client builds them with
@String.fromCharCode@. They are not hexadecimal, not Base64 and not the
UTF-8 decoding of the bytes.
-}
module Network.CIP45.Tracker.Wire
    ( -- * Twenty-byte identifiers
      Id20
    , mkId20
    , idBytes
    , encodeId
    , decodeId

      -- * Messages sent to the tracker
    , Announcement (..)
    , Reply (..)
    , encodeAnnouncement
    , encodeReply

      -- * Messages received from the tracker
    , Inbound (..)
    , decodeInbound
    ) where

import Control.Applicative ((<|>))
import Control.Monad ((>=>))
import Data.Aeson
    ( Object
    , Value
    , object
    , withObject
    , (.:)
    , (.:?)
    , (.=)
    )
import Data.Aeson qualified as Aeson
import Data.Aeson.Types (Parser, parseMaybe)
import Data.ByteString (ByteString)
import Data.ByteString qualified as BS
import Data.ByteString.Lazy qualified as BL
import Data.Char (chr, ord)
import Data.Text (Text)
import Data.Text qualified as T

-- | Twenty octets identifying a swarm, peer or offer.
newtype Id20 = Id20 ByteString deriving (Eq, Ord, Show)

-- | Check the byte length at the caller boundary.
mkId20 :: ByteString -> Maybe Id20
mkId20 bs
    | BS.length bs == 20 = Just (Id20 bs)
    | otherwise = Nothing

-- | Return the original twenty bytes.
idBytes :: Id20 -> ByteString
idBytes (Id20 bs) = bs

-- | Represent each octet by the code point of the same value.
encodeId :: Id20 -> Text
encodeId = T.pack . map (chr . fromIntegral) . BS.unpack . idBytes

{- | Read twenty code points in the inclusive range 0 to 255.

Any other length, or a code point above 255, is refused.
-}
decodeId :: Text -> Maybe Id20
decodeId text
    | T.all ((< 256) . ord) text =
        mkId20 $ BS.pack $ map (fromIntegral . ord) $ T.unpack text
    | otherwise = Nothing

{- | An announce on one swarm, carrying complete offers.

Each offer is a fresh offer id and the SDP of its peer connection, with
every gathered candidate included (no trickle).
-}
data Announcement = Announcement
    { announcementSwarm :: Id20
    -- ^ Info hash of the swarm.
    , announcementPeer :: Id20
    -- ^ Our peer id.
    , announcementStarted :: Bool
    -- ^ First announce on this connection.
    , announcementOffers :: [(Id20, Text)]
    -- ^ Offer ids with their SDP.
    }
    deriving (Eq, Show)

-- | An answer to an offer another peer relayed through the tracker.
data Reply = Reply
    { replySwarm :: Id20
    -- ^ Info hash of the swarm.
    , replyPeer :: Id20
    -- ^ Our peer id.
    , replyTo :: Id20
    -- ^ Peer id of the peer that made the offer.
    , replyOffer :: Id20
    -- ^ The offer id, unchanged.
    , replySdp :: Text
    -- ^ SDP of our answer, with every gathered candidate.
    }
    deriving (Eq, Show)

-- | JSON text of an announce.
encodeAnnouncement :: Announcement -> BL.ByteString
encodeAnnouncement a =
    Aeson.encode
        $ object
        $ [ "action" .= ("announce" :: Text)
          , "info_hash" .= encodeId (announcementSwarm a)
          , "peer_id" .= encodeId (announcementPeer a)
          , "numwant" .= length (announcementOffers a)
          , "uploaded" .= (0 :: Int)
          , "downloaded" .= (0 :: Int)
          , "offers" .= map offer (announcementOffers a)
          ]
            ++ ["event" .= ("started" :: Text) | announcementStarted a]
  where
    offer (oid, sdp) =
        object
            [ "offer_id" .= encodeId oid
            , "offer" .= description "offer" sdp
            ]

-- | JSON text of an answer.
encodeReply :: Reply -> BL.ByteString
encodeReply r =
    Aeson.encode $
        object
            [ "action" .= ("announce" :: Text)
            , "info_hash" .= encodeId (replySwarm r)
            , "peer_id" .= encodeId (replyPeer r)
            , "to_peer_id" .= encodeId (replyTo r)
            , "offer_id" .= encodeId (replyOffer r)
            , "answer" .= description "answer" (replySdp r)
            ]

description :: Text -> Text -> Value
description kind sdp = object ["type" .= kind, "sdp" .= sdp]

-- | A tracker message the client acts on.
data Inbound
    = -- | The tracker answered an announce on the swarm.
      AnnounceResponse
        Id20
        -- ^ Info hash.
        (Maybe Int)
        -- ^ Seconds until the next announce, when the tracker says.
    | -- | Another peer's offer, relayed to us.
      RelayedOffer
        Id20
        -- ^ Info hash.
        Id20
        -- ^ Peer id of the offering peer.
        Id20
        -- ^ Offer id.
        Text
        -- ^ SDP of the offer.
    | -- | Another peer's answer to one of our offers.
      RelayedAnswer
        Id20
        -- ^ Info hash.
        Id20
        -- ^ Peer id of the answering peer.
        Id20
        -- ^ Offer id the answer names.
        Text
        -- ^ SDP of the answer.
    | -- | The tracker refused a request.
      TrackerFailure Text
    deriving (Eq, Show)

{- | Read one tracker frame. A frame that is not one of the 'Inbound'
messages, or carries a malformed id, gives 'Nothing'.
-}
decodeInbound :: BL.ByteString -> Maybe Inbound
decodeInbound = Aeson.decode >=> parseMaybe inbound
  where
    inbound = withObject "tracker message" $ \o -> do
        failure <- o .:? "failure reason"
        case failure of
            Just reason -> pure (TrackerFailure reason)
            Nothing -> do
                swarm <- identifier o "info_hash"
                offer <- o .:? "offer"
                answer <- o .:? "answer"
                case (offer, answer) of
                    (Just d, _) -> relayed RelayedOffer swarm o d
                    (_, Just d) -> relayed RelayedAnswer swarm o d
                    _ -> do
                        interval <- o .:? "interval"
                        minimal <- o .:? "min interval"
                        pure $ AnnounceResponse swarm (interval <|> minimal)
    relayed make swarm o d =
        make swarm
            <$> identifier o "peer_id"
            <*> identifier o "offer_id"
            <*> (d .: "sdp")

identifier :: Object -> Aeson.Key -> Parser Id20
identifier o key =
    o .: key >>= maybe (fail "not a twenty-byte id") pure . decodeId
