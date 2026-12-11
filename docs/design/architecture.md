# How the parts fit

**Status: plan.** This page describes the parts the implementation will have. Of them, only "one run" is governed by the model, revision 2 of the model, [`lean/Link/Machine.lean`](https://github.com/lambdasistemi/cip45-cli/blob/194aeb40875230684813019e9539df6fa14c04b7/lean/Link/Machine.lean) at commit `194aeb4`; the others carry the events it reacts to. Revision 1 (`f8a646b`) is the accepted model; [pull request 40](https://github.com/lambdasistemi/cip45-cli/pull/40) names revision 2 for acceptance, and its merge makes revision 2 the accepted model. Known difference: the implementation language is not decided ([issue 36](https://github.com/lambdasistemi/cip45-cli/issues/36)). Nothing ships yet: no program or library is released.

## Who this page is for

You are going to build cip45-cli, write the formal model, or link the library from your own program, and you need to know which part does what. The page fixes only what the [decisions](decisions.md) fix; the implementation language is still open ([issue 36](https://github.com/lambdasistemi/cip45-cli/issues/36)).

## The parts

<!-- diagram: architecture -->
<div class="diagram"><a href="../diagrams/architecture.png?v=1a71700f3908ce32"><img src="../diagrams/architecture.png?v=1a71700f3908ce32" alt="The calling program runs the program or links the library; the program turns arguments into one request and the outcome into one JSON object and exit status; inside the library one run drives the wallet calls over meerkat, the BitTorrent wire and the WebRTC channel, which meets its peer through the tracker client, and hands a returned signature to the signature check." width="784" loading="lazy"></a></div>
<p class="diagram-links"><a href="../diagrams/architecture.png?v=1a71700f3908ce32">Open full size</a> · <a href="../diagrams/architecture.mmd?v=07cc3d12c19618cd">Mermaid source</a></p>

cip45-cli is a library and a program on top of it (see [a library and a program on top of it](decisions.md#a-library-and-a-program-on-top-of-it)). A calling program either runs the program and reads its JSON, or links the library and receives the outcome as a value. Both see the same set of outcomes, listed in [one run, from start to result](lifecycle.md#every-outcome).

The library, from the top:

- **One run** holds the states of a run and its three waiting limits (the scan and answer limits are parameters, see [both waits are bounded](decisions.md#both-waits-are-bounded-by-command-line-parameters); the tracker limit belongs to the library, see [the wait for the trackers is bounded](decisions.md#the-wait-for-the-trackers-is-bounded)), and decides the one outcome. It carries exactly one request (see [one scan carries one request](decisions.md#one-scan-carries-one-request)) and accepts the first wallet that connects (see [the first wallet that connects is served](decisions.md#the-first-wallet-that-connects-is-served)). This is the part the formal model describes.
- **Signature check** checks that a returned signature is a well-formed Ed25519 signature in KERI text form and, when a key is given, that it verifies over the exact UTF-8 bytes of the text. It fetches nothing.
- **Wallet calls** are the request and answer messages of the 1.2.18 library: connecting, offering the interface, the identifier request and the signature request, their answers and errors, the shutdown message.
- **Meerkat** owns the seed and the address shown in the QR code, signs and encrypts every packet, and sends the leave packet.
- **BitTorrent wire** carries the handshake and the extension protocol meerkat rides on.
- **WebRTC data channel** is the direct channel between the two peers.
- **Tracker client** joins the swarm and exchanges WebRTC offers and answers through the public trackers (see [how the program finds the wallet](tracker.md)).

The four lower parts reproduce what cardano-peer-connect 1.2.18 does, the version Veridian ships (see [the transport of the first milestone](decisions.md#the-transport-of-the-first-milestone)); they are described in [the link, as the program sees it](protocol.md).

The program adds only what a terminal needs: reading the arguments, drawing the QR code and progress on standard error, printing the one JSON object on standard output and setting the exit status (see [one JSON object for every outcome](decisions.md#one-json-object-for-every-outcome)).
