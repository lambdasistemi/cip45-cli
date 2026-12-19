# How the program finds the wallet

**Status: implemented, not released.** This page describes the tracker client in the library. It lies below revision 2 of the model, [`lean/Link/Machine.lean`](https://github.com/lambdasistemi/cip45-cli/blob/194aeb40875230684813019e9539df6fa14c04b7/lean/Link/Machine.lean) at commit `194aeb4`, which sees the trackers only as a list of addresses, two events (a tracker answered, or no tracker answered) and a limit on the wait for them. Revision 1 (`f8a646b`) is the accepted model; [pull request 40](https://github.com/lambdasistemi/cip45-cli/pull/40) names revision 2 for acceptance, and its merge makes revision 2 the accepted model. Known differences: whether the announce limit of fifteen seconds is the model's tracker limit, and so which of the two "tracker unreachable" endings it gives, is not decided ([issue 52](https://github.com/lambdasistemi/cip45-cli/issues/52)); and the pages do not agree yet on when the QR code appears ([issue 59](https://github.com/lambdasistemi/cip45-cli/issues/59)). No program or library is released.

## Who this page is for

You run cip45-cli and want to know what happens between the QR code appearing and Veridian connecting, and what "tracker unreachable" or "scan timed out" means when you see it. Or you build on the library and need to know what its tracker client promises.

## What the person sees

The program shows a QR code. The person scans it with Veridian. A moment later the two are connected and the request goes to the phone. The person never sees the trackers: they are public servers where the program and the phone find each other, after which the two talk directly.

When it does not work, the run ends with one of two outcomes, and they mean different things:

- **"tracker unreachable"**: no tracker could be reached, so the QR code could never have led anywhere (when the QR code appears is not decided yet, [issue 59](https://github.com/lambdasistemi/cip45-cli/issues/59)). Check the network, or the tracker list.
- **"scan timed out"**: at least one tracker answered, so the phone could have found the program, but no wallet connected before the scan limit. Scan sooner, or give a longer scan limit.

## The two trackers

<!-- diagram: tracker-trackers -->
<div class="diagram"><a href="../diagrams/tracker-trackers.png?v=ae001ed107b9696c"><img src="../diagrams/tracker-trackers.png?v=ae001ed107b9696c" alt="The tracker client holds a WebSocket to each of Veridian&#x27;s two trackers and announces the same swarm with its own offers on each; Veridian announces the swarm from the QR code on either tracker; once an offer is answered, the program and Veridian talk over a direct WebRTC data channel." width="784" loading="lazy"></a></div>
<p class="diagram-links"><a href="../diagrams/tracker-trackers.png?v=ae001ed107b9696c">Open full size</a> · <a href="../diagrams/tracker-trackers.mmd?v=bbdc88da923eef94">Mermaid source</a></p>

The program announces on both of Veridian's trackers at once, `wss://tracker.webtorrent.dev:443/announce` and `wss://dev.btt.cf-identity-wallet.metadata.dev.cf-deployments.org` (see [the trackers the program announces on](decisions.md#the-trackers-the-program-announces-on)). The library accepts another list in place of this one. Each tracker gets its own WebSocket connection and its own offers, and each is independent of the other: one tracker that is down, that does not resolve, or that never answers does not stop the other one from connecting the wallet. On the day this was written, one of Veridian's two trackers did not resolve.

The swarm the program announces is named after the address in the QR code, which is new for every run (see [a new address for every run](decisions.md#a-new-address-for-every-run)), so a run only meets the phone that scanned its own code.

## Offers and answers

<!-- diagram: tracker-offers -->
<div class="diagram"><a href="../diagrams/tracker-offers.png?v=f7e6ae47ee9a59c2"><img src="../diagrams/tracker-offers.png?v=f7e6ae47ee9a59c2" alt="The program announces the swarm with up to five offers and the tracker answers with its interval, which reports that a tracker answered; then either the wallet answers one of our offers, relayed by the tracker and applied to the offer it names, or the wallet sends its own offer, which the program answers through the tracker with the same offer id; the data channel then opens and is handed to the run." width="784" loading="lazy"></a></div>
<p class="diagram-links"><a href="../diagrams/tracker-offers.png?v=f7e6ae47ee9a59c2">Open full size</a> · <a href="../diagrams/tracker-offers.mmd?v=3cd1032b9a524886">Mermaid source</a></p>

A tracker does not carry the conversation; it only introduces peers. The program announces the swarm together with WebRTC offers: each offer is a complete description of one prepared connection, with all its network addresses included, and carries a fresh twenty-byte offer id. The tracker's response says how often to announce again. The first response from any tracker is reported to the run as "a tracker answered", and that starts the scan wait.

The tracker passes our offers to peers of the same swarm. When Veridian answers one, the answer comes back through the tracker naming the offer id, and the program applies it to that offer and no other. An answer naming an id the program does not have, or an offer already withdrawn, opens nothing.

It also works the other way round. When Veridian sends its own offer, the tracker relays it to the program, which answers through the same tracker with the original offer id, addressed to Veridian's peer id. Messages the tracker echoes back from the program itself are ignored.

Whichever data channel opens first, in either direction, is handed to the run as "channel open". The run then owns that connection; everything else the tracker client opened is closed when it stops.

## How long an offer lives

<!-- diagram: tracker-offer-life -->
<div class="diagram"><a href="../diagrams/tracker-offer-life.png?v=8d218db89f9993df"><img src="../diagrams/tracker-offer-life.png?v=8d218db89f9993df" alt="An offer is gathered when the pool is below the bound, announced, then either answered or withdrawn after the offer limit; an answered offer opens its channel within another offer limit or is withdrawn; the first open channel is handed over, a later one is withdrawn; a withdrawn offer closes its peer connection before it leaves the pool." width="690" loading="lazy"></a></div>
<p class="diagram-links"><a href="../diagrams/tracker-offer-life.png?v=8d218db89f9993df">Open full size</a> · <a href="../diagrams/tracker-offer-life.mmd?v=9b5c82f817d7c893">Mermaid source</a></p>

Every offer holds a prepared peer connection, so offers are kept to a bounded pool on each tracker: at most five live offers by default. At each announce the program makes only as many new offers as the pool has room for. An offer nobody answers within the offer limit, fifty seconds by default and counted from its creation, is withdrawn: its peer connection is closed, and only then does it leave the pool. An answered offer gets one more offer limit for its channel to open. Each announce at the tracker's interval brings fresh offers to replace the withdrawn ones, so the wallet always finds live offers to answer.

Offers that Veridian sends are answered under the same bound and the same limit, so a stream of offers from other peers cannot open an unbounded number of connections.

## When a tracker fails

<!-- diagram: tracker-connection -->
<div class="diagram"><a href="../diagrams/tracker-connection.png?v=9ee81e0d2468b065"><img src="../diagrams/tracker-connection.png?v=9ee81e0d2468b065" alt="Each tracker connection goes from connecting, to announced, to following the tracker; a name that does not resolve, a refusal, a drop, or a missing response within the announce limit makes it fail; a failed tracker waits a growing backoff delay and reconnects while the others carry on; when every tracker has failed and none ever answered, no tracker answered is reported once." width="784" loading="lazy"></a></div>
<p class="diagram-links"><a href="../diagrams/tracker-connection.png?v=9ee81e0d2468b065">Open full size</a> · <a href="../diagrams/tracker-connection.mmd?v=9dc1d69d52d81e08">Mermaid source</a></p>

A tracker fails when its name does not resolve, when it refuses or drops the connection, or when it does not answer an announce within the announce limit of fifteen seconds; for the first announce the limit counts from the start of the connection. A failed tracker is reconnected after a delay that starts at a quarter of a second and doubles at each further failure, up to five seconds; a tracker that had answered before it dropped is reconnected after the shortest delay. After reconnecting, the program announces the swarm again, so a wallet that arrives later still finds it. The other trackers carry on meanwhile.

"No tracker answered" is reported only when every tracker of the list has failed at least once and none of them has ever answered. It is reported once, the run ends with "tracker unreachable", and the tracker client stops reconnecting.

Once any tracker has answered, losing every connection is no longer a result. The tracker client keeps reconnecting, and only the scan limit, a connecting wallet or Ctrl-C end the wait; when the scan limit passes first, the run ends with "scan timed out". This is the tracker client's side of the formal model's rules for announcing and for waiting for the scan (see [the theorems of the link](../theorems.md)).

| Result | When the tracker client reports it | How often |
|---|---|---|
| a tracker answered | the first announce response from any tracker | at most once |
| no tracker answered | every tracker has failed, and none ever answered | at most once, never after "a tracker answered" |
| channel open | the first data channel that opens, in either direction | at most once |

## The timing values

| Value | Default | What it bounds |
|---|---|---|
| offers per tracker | 5 | live offers on one tracker, and offers from other peers being answered on it |
| offer limit | 50 seconds | the wait for an answer to an offer, and then for its channel to open |
| announce limit | 15 seconds | the wait for a tracker to answer an announce |
| reconnect delay | 0.25 to 5 seconds | the pause before reconnecting a failed tracker |
| announce interval | chosen by the tracker | the time between announces on one connection |

The values are arguments of the library, so tests can shorten them; the program uses the defaults and they are not command-line parameters. Revision 2 of the formal model has a limit on the wait for the trackers, whose value belongs to the library; whether the announce limit is that limit is not decided ([issue 52](https://github.com/lambdasistemi/cip45-cli/issues/52)). None of the other values is visible in the formal model.

## How it is tested

Every behaviour on this page has an example in the test suite, run in CI against a WebTorrent tracker the tests start on the same machine and against a reference peer built from the libraries Veridian's own connector uses, with no internet access. The examples cover an offer answered and a channel echoing bytes both ways, an answer applied only to the offer it names, an offer from the wallet answered, unanswered offers withdrawn within the bound, reannouncing at the tracker's interval, reconnecting after a drop, one tracker that does not resolve beside one that works, every tracker failing, the only tracker lost after it answered, and the byte encoding of the ids.

## Limits

- The tracker client does not cover a phone behind a network that needs a relay server (TURN); the WebRTC configuration accepts ICE servers, but no relay is configured or tested.
- A check against the public tracker exists but runs only on demand, outside the required checks, because it needs the internet.
