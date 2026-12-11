module Main (main) where

import System.Process (callProcess)
import Test.Hspec

main :: IO ()
main =
    hspec
        $ it "the reference peer announces on the local tracker"
        $ callProcess "tracker-harness" ["control"]
