# Threat model

**Status: design, revision 2.** This page describes what the owner's decisions defend and what they accept, and names the outcome that revision 2 of the model, [`lean/Link/Machine.lean`](https://github.com/lambdasistemi/cip45-cli/blob/194aeb40875230684813019e9539df6fa14c04b7/lean/Link/Machine.lean) at commit `194aeb4`, gives for each delay or drop of the network. Revision 1 (`f8a646b`) is the accepted model; [pull request 40](https://github.com/lambdasistemi/cip45-cli/pull/40) names revision 2 for acceptance, and its merge makes revision 2 the accepted model. Known differences: that every run has a new address lies outside the model and is tested on the program ([issue 39](https://github.com/lambdasistemi/cip45-cli/issues/39)); the model counts the three waits in steps of a clock whose length is not recorded ([issue 33](https://github.com/lambdasistemi/cip45-cli/issues/33)); whether the tracker client's fifteen seconds is the value of the tracker limit is not decided ([issue 52](https://github.com/lambdasistemi/cip45-cli/issues/52)); and no limit bounds closing, and whether closing needs one is not decided ([issue 58](https://github.com/lambdasistemi/cip45-cli/issues/58)). Nothing ships yet: no program or library is released.

## Who this page is for

You want to know what cip45-cli protects, against whom, and what it deliberately leaves to others. The page first lists every party that can see or touch a run, from the protocol as it ships (see [the link, as the program sees it](protocol.md)); then it states what the design defends and what it accepts, each tied to a decision.

## Who can see or touch a run

<!-- diagram: trust-boundaries -->
<div class="diagram"><a href="../diagrams/trust-boundaries.png?v=246debf0a1293a1e"><img src="../diagrams/trust-boundaries.png?v=246debf0a1293a1e" alt="The calling program and cip45-cli run on the person&#x27;s computer, Veridian with the keys on the phone; the tracker and STUN servers are public and untrusted; the two peers exchange signed and encrypted packets; anyone who sees the QR code can race to scan it." width="784" loading="lazy"></a></div>
<p class="diagram-links"><a href="../diagrams/trust-boundaries.png?v=246debf0a1293a1e">Open full size</a> · <a href="../diagrams/trust-boundaries.mmd?v=f6afdbe335a78b9e">Mermaid source</a></p>

| Party | What it sees | What it can do |
|---|---|---|
| The calling program | everything it passes in and everything printed | chooses the request and the text; it is the program's user |
| Anyone who sees the QR code (over a shoulder, a shared screen, a terminal recording) | the program's meerkat address | scan it with their own wallet and try to connect before the intended phone does |
| The WebTorrent tracker | the swarm name, both peers' network addresses, and their WebRTC offers and answers | refuse to introduce the peers, or introduce a peer of its choosing to the swarm |
| The STUN servers (`stun.l.google.com`, `global.stun.twilio.com`, defaults of the WebRTC library) | each peer's public network address | nothing on the channel; no relay (TURN) server is configured, so two peers that cannot reach each other directly do not connect at all |
| The network between the peers | encrypted packets, their sizes and timing | drop the link |
| The wallet that connects | the request, including the whole text to sign | answer anything: a signature, a refusal, an identifier of its choosing, or nothing |
| The person with the phone | the approval screen: the name and web address the program declared, the identifier (shortened), the text | approve or decline |

Every meerkat packet after the handshake is signed by its sender and encrypted to its receiver, so the tracker and the network can delay or drop the conversation but cannot read or change it. The meerkat signature identifies the transport peer only; it says nothing about which KERI identifier answers.

## What the design defends

- **No wrong signature is handed over as a signature.** The shape is always checked, and the signature is verified when the caller passes the key ([what is checked before a signature is printed](decisions.md#what-is-checked-before-a-signature-is-printed)); a failure ends in its own group, "unusable signature" ([exit status groups for the failures of a signature request](decisions.md#exit-status-groups-for-the-failures-of-a-signature-request)).
- **No answer the program cannot read is handed over as a result** ([an answer the program cannot read](decisions.md#an-answer-the-program-cannot-read)).
- **An old QR code is useless.** Every run has a new address and no secret is written to disk ([a new address for every run](decisions.md#a-new-address-for-every-run)).
- **The text stays off the process list.** It comes on standard input, byte for byte, and is checked before anything touches the network ([the text to sign comes on standard input](decisions.md#the-text-to-sign-comes-on-standard-input)).
- **A link never outlives its run.** One request per scan, and the link is closed before the result is printed ([one scan carries one request](decisions.md#one-scan-carries-one-request)); the waits for the scan and the answer are bounded ([both waits are bounded](decisions.md#both-waits-are-bounded-by-command-line-parameters)), and so is the wait for the trackers ([the wait for the trackers is bounded](decisions.md#the-wait-for-the-trackers-is-bounded)).
- **The tracker and the network cannot read or change the conversation**; they can only delay or drop it, and every delay or drop ends the run with a named outcome (see [what a delay or a drop ends with](#what-a-delay-or-a-drop-ends-with)).


## What a delay or a drop ends with

The tracker and the network can delay or drop the conversation; they cannot read or change it. Each delay or drop ends the run with one outcome, which depends on where the run is when it happens. The model states each of these; the [lifecycle](lifecycle.md) shows the states.

- **Announcing on the trackers, no tracker answers.** When the tracker client reports that no tracker of the list answered (their names do not resolve, or they refuse or drop the connection), the run ends with "tracker unreachable", carrying the client's description of what failed.
- **Announcing on the trackers, the tracker limit passes.** When no tracker answers before the tracker limit passes, the run ends with "tracker unreachable", carrying the tracker limit ([the wait for the trackers is bounded](decisions.md#the-wait-for-the-trackers-is-bounded)).
- **Waiting for the scan.** A tracker answered, but no wallet reaches the program: the tracker does not introduce it, the network drops it, or nobody scans. The run ends with "scan timed out" once the scan limit passes.
- **Connected, or waiting for the answer, the link breaks.** The run ends with "link broken", carrying the transport's description of what failed.
- **Waiting for the answer, the answer is delayed.** When the answer is delayed, or never comes, while the link stays up, the run ends with "answer timed out" once the answer limit passes.
- **Closing, the link breaks.** When the link breaks while the program sends its shutdown message and leaves, the run ends with the outcome already decided ([once the result is in, it is kept](decisions.md#once-the-result-is-in-it-is-kept)).

So every wait the network can stretch is bounded by one of the three limits, except closing: no limit counts the time spent sending the shutdown message and leaving, and whether closing needs one is not decided yet ([issue 58](https://github.com/lambdasistemi/cip45-cli/issues/58)). A delay never turns into a result the wallet did not send. What the descriptions of what failed say is left to the tracker client and the transport. The tracker client also counts a tracker that connects and never answers as failed after fifteen seconds; which of the two "tracker unreachable" endings above that wait gives, and so what the outcome carries when it passes, is not decided yet ([issue 52](https://github.com/lambdasistemi/cip45-cli/issues/52)).

## What the design accepts

**A stranger who scans first is served.** The program accepts the first wallet that connects, with no confirmation step (see [the first wallet that connects is served](decisions.md#the-first-wallet-that-connects-is-served)). What that wallet obtains depends on the request:

- A signature request: the stranger reads the whole text and can return a signature made with their own keys. It fails the caller's key check when the caller passes the key (see [what is checked before a signature is printed](decisions.md#what-is-checked-before-a-signature-is-printed)) and fails on chain. The text is disclosed.
- An identifier request: the stranger answers with an identifier and OOBI address of their choosing, and the calling program receives it as if it were the person's. A tool such as `ckeri` could then register that identifier, paying the deposit from the person's funds. This consequence is accepted by the decision.

The person's own phone, scanning second, is refused by the program, so a lost race is visible on the phone even while the first link is closing. A repeat from the held address is acknowledged and keeps the decided outcome.

**Every run adds an entry to Veridian's connection history.** Every run has a new address (see [a new address for every run](decisions.md#a-new-address-for-every-run)), so Veridian remembers each run as a separate connection. In exchange, a photo, screenshot or recording of an old QR code is useless, and no secret is ever written to disk.

**The name on the approval screen is a hint, not a proof.** The calling program chooses the name Veridian shows; the web address is fixed to the project's page (see [the name shown on the approval screen](decisions.md#the-name-shown-on-the-approval-screen)). Any other program speaking the same protocol can declare the same name and address; the person decides by the text they are asked to sign.
