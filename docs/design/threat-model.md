# Threat model

**Status: accepted design.** This page describes what the owner's decisions defend and what they accept. Two of its claims rest on points the accepted model does not state yet: that every run has a new address ([issue 24](https://github.com/lambdasistemi/cip45-cli/issues/24)), and that a tracker which delays the run ends it with "tracker unreachable", which needs a limit on the wait for the trackers ([issue 23](https://github.com/lambdasistemi/cip45-cli/issues/23)). Nothing ships yet: no program or library is released.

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
- **A link never outlives its run.** One request per scan, and the link is closed before the result is printed ([one scan carries one request](decisions.md#one-scan-carries-one-request)); both waits are bounded ([both waits are bounded](decisions.md#both-waits-are-bounded-by-command-line-parameters)).
- **The tracker and the network cannot read or change the conversation**; they can only delay or drop it, which ends the run with "tracker unreachable" or "link broken".

## What the design accepts

**A stranger who scans first is served.** The program accepts the first wallet that connects, with no confirmation step (see [the first wallet that connects is served](decisions.md#the-first-wallet-that-connects-is-served)). What that wallet obtains depends on the request:

- A signature request: the stranger reads the whole text and can return a signature made with their own keys. It fails the caller's key check when the caller passes the key (see [what is checked before a signature is printed](decisions.md#what-is-checked-before-a-signature-is-printed)) and fails on chain. The text is disclosed.
- An identifier request: the stranger answers with an identifier and OOBI address of their choosing, and the calling program receives it as if it were the person's. A tool such as `ckeri` could then register that identifier, paying the deposit from the person's funds. This consequence is accepted by the decision.

The person's own phone, scanning second, is refused by the program, so a lost race is visible on the phone even while the first link is closing. A repeat from the held address is acknowledged and keeps the decided outcome.

**Every run adds an entry to Veridian's connection history.** Every run has a new address (see [a new address for every run](decisions.md#a-new-address-for-every-run)), so Veridian remembers each run as a separate connection. In exchange, a photo, screenshot or recording of an old QR code is useless, and no secret is ever written to disk.

**The name on the approval screen is a hint, not a proof.** The calling program chooses the name Veridian shows; the web address is fixed to the project's page (see [the name shown on the approval screen](decisions.md#the-name-shown-on-the-approval-screen)). Any other program speaking the same protocol can declare the same name and address; the person decides by the text they are asked to sign.
