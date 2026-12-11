# Plan

## Strategy

A Haskell library in this repository on the WebRTC binding (haskell-libdatachannel 82fae3b, libjuice), built with
haskell.nix and GHC 9.12.3. The tracker client is one module with a small configuration record and an event-reporting
interface; one connection worker per tracker; one peer connection per offer.

Tests run against a WebTorrent tracker started by the test harness on loopback and against a Node reference peer built
from the libraries cardano-peer-connect 1.2.18 uses, both pinned through Nix. No test reaches the internet; the
public-tracker smoke runs only on demand.

## Model position

Below the Lean model at PR #6 head 79d0919 (not yet accepted). Boundary statements preserved:
`trackerUnreachableOnlyIfNoneAnswered`, `noTrackerEndsRun`, `trackerAnswerStartsScan`, `scanTickBelowLimit`,
`scanLimitHonoured`. Merge waits for an accepted revision with those statements unchanged.

## Slices

1. Package, flake checks, CI jobs, public interface as stubs, test harness, failing tests (one writer).
2. Implementation until the suite passes three runs in a row, with documentation (a second writer).

## Announce limit

Decided on 2026-12-11: a tracker counts as not answered when its connection fails, closes, or it has not answered the
announce within 15 seconds; for the first announce the limit counts from the start of the connection. The limit is a
library argument (`announceLimit`, default `defaultAnnounceLimit`) so tests can shorten it; it is not a command-line
parameter. "No tracker answered" is reported only when every tracker of the list is in that state and none ever
answered.
