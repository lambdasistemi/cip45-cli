# cip45-cli

## Who this is for and the stories it serves

You hold a KERI identity in the Veridian wallet on your phone, and you work with Cardano tools from a terminal. Today, to hand your identity to a terminal program you copy its OOBI address by hand, and nothing in a terminal can ask Veridian for a signature.

cip45-cli is a library, and a command-line program on top of it, that opens a CIP-45 link to your wallet. It shows a QR code in the terminal; you scan it with Veridian; the program then obtains what the calling program asked for and prints it as JSON:

- **Hand over your identity.** The program receives your identifier and its OOBI address, so a tool such as `ckeri` can register or rotate the identity on Cardano without anything typed by hand.
- **Sign a text.** The program sends a text to Veridian, Veridian shows it to you on its approval screen, and after you approve the program receives the signature made with your identifier's current key. The Veridian-bound wallet uses this to pay from an address that only your identity can unlock.
- **Say no.** If you refuse on the phone, or nobody answers in time, the program reports that and prints no signature.

<!-- diagram: context -->
<div class="diagram"><a href="diagrams/context.png?v=49bcf2af5982c704"><img src="diagrams/context.png?v=49bcf2af5982c704" alt="A calling program runs cip45-cli, which shows a QR code; the person scans it with Veridian; both peers meet through a public tracker and then talk over a direct encrypted channel." width="784" loading="lazy"></a></div>
<p class="diagram-links"><a href="diagrams/context.png?v=49bcf2af5982c704">Open full size</a> · <a href="diagrams/context.mmd?v=999529b46cd62147">Mermaid source</a></p>

The calling program runs cip45-cli and reads its result. You only scan and approve. The phone and the terminal find each other through a public tracker, then talk over a direct encrypted channel.

## Status

This repository is in its design phase. Nothing ships yet. The design is settled one decision at a time, recorded with the owner's words, and then stated as a formal model before any implementation starts.

Where to read next:

- [User stories](stories/index.md): what a person and a calling program see, run by run.
- [Decisions](design/decisions.md): every decision, with the question, the owner's words and what it means.
- [One run, from start to result](design/lifecycle.md): the states of a run and every outcome it can end with.
- [How the parts fit](design/architecture.md), [the link, as the program sees it](design/protocol.md) and [who can do what](design/threat-model.md).

Still open: the implementation language, the exit status numbers and the JSON field names.
