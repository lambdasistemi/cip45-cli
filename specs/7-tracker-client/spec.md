# Tracker client

Issue: https://github.com/lambdasistemi/cip45-cli/issues/7 (the contract; this file adds nothing to it).

## User story

The person runs the program, which shows a QR code. Veridian scans it. The program and Veridian find each other through
one of Veridian's two WebTorrent trackers and open a direct WebRTC data channel. If one tracker is down, the other is
enough. If neither answers, the run ends with "tracker unreachable". If a tracker answered but no wallet came before the
scan limit, the run ends with "scan timed out".

## Requirements

- Announce on every tracker of the list; Veridian's list by default; a replacement list is accepted.
- Keep a bounded pool of offers per tracker; withdraw offers not answered within the offer limit.
- Match answers to offers by offer id; answer offers relayed from other peers.
- Reannounce at the tracker's interval; reconnect a dropped tracker with bounded backoff.
- Report "a tracker answered" once, at the first announce response from any tracker.
- Report "no tracker answered" once, only when every tracker has failed before any answered.
- After a tracker answered, never report "no tracker answered".
- Hand the first open data channel to the caller; close everything else on stop.

## Acceptance

Lines 1 to 10 of the issue, plus the on-demand public-tracker smoke.
