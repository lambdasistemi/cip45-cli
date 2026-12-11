{-# LANGUAGE OverloadedStrings #-}

module Harness
    ( Harness
    , url
    , withHarness
    , rpc
    , command
    , stats
    , Stats (..)
    , Announce (..)
    ) where

import Data.Aeson
import Data.Aeson.Types (Pair)
import Data.ByteString.Char8 qualified as BS
import Data.ByteString.Lazy qualified as BL
import Data.Text (Text)
import GHC.Generics (Generic)
import System.IO
import System.Process
import System.Timeout

data Harness = Harness Handle Handle Text

url :: Harness -> Text
url (Harness _ _ endpoint) = endpoint

readReply :: (FromJSON a) => Handle -> IO a
readReply h = do
    reply <- timeout 10000000 (BS.hGetLine h)
    bytes <- maybe (fail "tracker harness response deadline") pure reply
    either fail pure (eitherDecodeStrict bytes)

withHarness :: String -> Int -> (Harness -> IO a) -> IO a
withHarness mode interval action =
    withCreateProcess
        (proc "tracker-harness" [mode, show interval])
            { std_in = CreatePipe
            , std_out = CreatePipe
            }
        $ \input output _ _ ->
            case (input, output) of
                (Just i, Just o) -> do
                    endpoint <- readReply o
                    action (Harness i o endpoint)
                _ -> fail "missing harness pipes"

rpc :: (FromJSON a) => Harness -> Text -> [Pair] -> IO a
rpc (Harness i o _) op args = do
    BS.hPutStrLn i (BL.toStrict (encode (object (("op" .= op) : args))))
    hFlush i
    readReply o

command :: Harness -> Text -> [Pair] -> IO ()
command h op args = do
    success <- rpc h op args
    if success then pure () else fail "fixture command failed"

data Announce = Announce {time :: Double, ids :: [Text]}
    deriving (Generic, Show)
instance FromJSON Announce

data Stats = Stats {announces :: [Announce], connections :: Int, held :: Bool}
    deriving (Generic, Show)
instance FromJSON Stats

stats :: Harness -> IO Stats
stats h = rpc h "stats" []
