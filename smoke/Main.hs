module Main (main) where

import Control.Concurrent.MVar
import Data.ByteString qualified as BS
import Network.CIP45.Tracker
import Network.CIP45.Tracker.Wire
import Network.WebRTC.DataChannel (LogLevel (Silent), withRuntime)
import System.IO
import System.Timeout

main :: IO ()
main = withBinaryFile "/dev/urandom" ReadMode $ \h -> do
    let fresh = BS.hGet h 20 >>= maybe (fail "short random read") pure . mkId20
    swarm <- fresh
    local <- fresh
    result <- newEmptyMVar
    let defaults = defaultConfig swarm local
        config = defaults{trackerUrls = take 1 (trackerUrls defaults)}
        report TrackerAnswered = putMVar result True
        report NoTrackerAnswered = putMVar result False
        report (ChannelOpen _ _) = pure ()
    withRuntime Silent $ \runtime ->
        withClient runtime config report $ \_ -> do
            answered <- timeout (2 * announceLimit config) (takeMVar result)
            if answered == Just True
                then putStrLn "Public tracker answered"
                else fail "Public tracker did not answer"
