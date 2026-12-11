# The link, as the program sees it

**Status: plan.** This page describes the protocol the implementation will speak, as Veridian ships it. It lies below the accepted model, which sees it only as events: a tracker answered, a wallet connected, an answer arrived, the link broke. Nothing ships yet: no program or library is released.

## Who this page is for

You are reviewing or implementing cip45-cli, or a program that calls it, and you need to know what happens between the moment the QR code appears and the moment the result is printed. This page describes the protocol the first milestone speaks: cardano-peer-connect 1.2.18, the version Veridian ships (see [the transport of the first milestone](decisions.md#the-transport-of-the-first-milestone)). It describes what the library does today, read in its source and seen in two runs with Veridian; it is evidence, not a decision.

## How the two peers meet

The program and the wallet do not know each other's network address. They meet through a public WebTorrent tracker, a WebSocket server that introduces peers interested in the same swarm, and then open a direct WebRTC data channel.

<!-- diagram: protocol-meeting -->
<div class="diagram"><a href="../diagrams/protocol-meeting.png?v=bd8c5ffd1acf2eaf"><img src="../diagrams/protocol-meeting.png?v=bd8c5ffd1acf2eaf" alt="The program shows its meerkat address as a QR code, both peers announce the swarm to the tracker, the tracker relays the WebRTC answer, and the peers exchange the BitTorrent and meerkat handshakes over the direct channel." width="784" loading="lazy"></a></div>
<p class="diagram-links"><a href="../diagrams/protocol-meeting.png?v=bd8c5ffd1acf2eaf">Open full size</a> · <a href="../diagrams/protocol-meeting.mmd?v=c723e8939f67cb82">Mermaid source</a></p>

The program owns a meerkat identity: a 32-byte seed from which it derives an Ed25519 signing key and an address, a short text that is the content of the QR code. The swarm name is computed from that address the way BitTorrent names a one-file torrent, so the wallet, having read the address from the QR code, joins the same swarm. The tracker relays WebRTC offers and answers between the two; after that the tracker sees nothing of the conversation. On the data channel the two peers speak the BitTorrent wire handshake with the extension protocol, and over a meerkat extension they exchange signing and encryption public keys. Every later packet is signed by its sender and encrypted to its receiver.

Veridian's list has two trackers; on 2026-12-10 only `wss://tracker.webtorrent.dev:443/announce` answered, and the other one did not resolve.

## How one request travels

Once the channel is open, the wallet drives the first two steps and the program drives the rest.

<!-- diagram: protocol-request -->
<div class="diagram"><a href="../diagrams/protocol-request.png?v=5d44b214aa5c8ade"><img src="../diagrams/protocol-request.png?v=5d44b214aa5c8ade" alt="The wallet connects and offers its interface; the program sends either the identifier request, answered at once, or the signature request, answered after the person approves or declines; then the program announces its shutdown and leaves." width="784" loading="lazy"></a></div>
<p class="diagram-links"><a href="../diagrams/protocol-request.png?v=5d44b214aa5c8ade">Open full size</a> · <a href="../diagrams/protocol-request.mmd?v=47cd9733d185637c">Mermaid source</a></p>

The wallet asks to connect, giving its name and version. The program decides whether to accept; the library accepts exactly one wallet per program and answers any other wallet that "another wallet has already been connected". The wallet then offers its interface: the standard wallet calls, and a list of experimental calls. Veridian offers two experimental calls and nothing else that works: every standard wallet call answers "Method not implemented".

- The identifier request, `getKeriIdentifier`, is answered at once, without an approval screen. The answer is the identifier the person selected when opening the link in Veridian, with its OOBI address.
- The signature request, `signKeri`, carries an identifier and a text. Veridian shows the approval screen: the name and web address the program declared about itself, the identifier (shortened), and the text, field by field when it parses as JSON. If the person approves, Veridian signs the UTF-8 bytes of the text with that identifier's current key and returns the signature, an 88-character Ed25519 signature in KERI text form. If the person declines, Veridian answers with its error code 2; if nobody answers within one hour, with its error code 3. Its source also declares error code 1, for an approved request it could not sign.

A request carries no deadline on the wire: if the wallet never answers, the library waits forever. The program's own limits end that wait (see [both waits are bounded](decisions.md#both-waits-are-bounded-by-command-line-parameters)).

To end the link, the program tells the connected wallet that it is shutting down ("server is closing connections") and then sends a signed leave packet to every peer on the channel; the wallet sees the program leave.

## What was observed

| Run | Scan after the QR appeared | Approval after the request | Result checked |
|---|---|---|---|
| Veridian web build, local agent | 42 seconds | 28 seconds | the signature verified against the key the identifier's Cardano checkpoint held; against an older key, and over a text with one changed character, it failed |
| Veridian on an Android phone | 63 minutes (the phone was being set up meanwhile) | 10 seconds | the signature verified against the key read through the identifier's public OOBI; over a text with one changed character it failed |

In both runs the program was a Node program using the 1.2.18 library with WebRTC from `node-datachannel`, and the QR code held the plain meerkat address.
