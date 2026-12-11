module Main (main) where

import System.Process (callProcess)
import Test.Hspec
import TrackerSpec qualified

main :: IO ()
main = hspec $ do
    it "the reference peer announces on the local tracker" $
        callProcess "tracker-harness" ["control"]
    TrackerSpec.spec
