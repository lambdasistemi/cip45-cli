module Network.CIP45.Tracker.Wire (Id20, mkId20, idBytes, encodeId, decodeId) where

import Data.ByteString (ByteString)
import Data.ByteString qualified as BS
import Data.Text (Text)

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
encodeId = error "encodeId: not implemented"

-- | Read twenty code points in the inclusive range 0 to 255.
decodeId :: Text -> Maybe Id20
decodeId = error "decodeId: not implemented"
