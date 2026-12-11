# cip45-cli

**Status: accepted design, with its next revision proposed.** This site describes the design of cip45-cli and the plan for building it: revision 1 of the model is accepted, and revision 2 is proposed in pull request 40 (see [where the design stands](#where-the-design-stands)); the implementation is in progress. Not decided yet: the exit status number of each group ([issue 16](https://github.com/lambdasistemi/cip45-cli/issues/16)), the fields of each JSON object ([issue 22](https://github.com/lambdasistemi/cip45-cli/issues/22)), how long one step of the model's clock lasts ([issue 33](https://github.com/lambdasistemi/cip45-cli/issues/33)), whether the command line sets the tracker limit ([issue 41](https://github.com/lambdasistemi/cip45-cli/issues/41)) and the implementation language ([issue 36](https://github.com/lambdasistemi/cip45-cli/issues/36)). Nothing ships yet: no program or library is released.

## Who this is for and the stories it serves

You hold a KERI identity in the Veridian wallet on your phone, and you work with Cardano tools from a terminal. Today, to hand your identity to a terminal program you copy its OOBI address by hand, and nothing in a terminal can ask Veridian for a signature.

cip45-cli is a library, and a command-line program on top of it, that opens a CIP-45 link to your wallet. It shows a QR code in the terminal; you scan it with Veridian; the program then obtains what the calling program asked for and prints it as JSON:

- **Hand over your identity.** The program receives your identifier and its OOBI address, so a tool such as `ckeri` can register or rotate the identity on Cardano without anything typed by hand.
- **Sign a text.** The program sends a text to Veridian, Veridian shows it to you on its approval screen, and after you approve the program receives the signature Veridian made with your identifier's current key. cip45-cli always checks that the signature is well formed and verifies it when the calling program passes the expected key; otherwise the chain checks it against the identifier's current key (see [what is checked before a signature is printed](design/decisions.md#what-is-checked-before-a-signature-is-printed)). The Veridian-bound wallet uses this to pay from an address that only your identity can unlock.
- **Say no.** If you refuse on the phone, or nobody answers in time, the program reports that and prints no signature.

<!-- diagram: context -->
<div class="diagram"><a href="diagrams/context.png?v=49bcf2af5982c704"><img src="diagrams/context.png?v=49bcf2af5982c704" alt="A calling program runs cip45-cli, which shows a QR code; the person scans it with Veridian; both peers meet through a public tracker and then talk over a direct encrypted channel." width="784" loading="lazy"></a></div>
<p class="diagram-links"><a href="diagrams/context.png?v=49bcf2af5982c704">Open full size</a> · <a href="diagrams/context.mmd?v=999529b46cd62147">Mermaid source</a></p>

The calling program runs cip45-cli and reads its result. You only scan and approve. The phone and the terminal find each other through a public tracker, then talk over a direct encrypted channel.

## Where the design stands

- **Revision 1 of the model is accepted.** One run of the link is stated as a Lean model, and its 43 guarantees, each tied to a decision of the owner, are proved: see [its guarantees at `f8a646b`](https://github.com/lambdasistemi/cip45-cli/blob/f8a646b5491d6793dd622b8804220f1c571cef73/lean/Link/Statements.lean).
- **Revision 2 is proposed in [pull request 40](https://github.com/lambdasistemi/cip45-cli/pull/40).** It bounds the wait for the trackers, carries the data of each outcome, and gives the caller's name and the wallet's name different names. Its 48 guarantees are proved (see [the theorems of the link](theorems.md)); each of the 102 small edits of its machine (98 of them of one line) in the mutant record is shown by Lean to make a guarantee false; and the simulator plays it. Merging the pull request makes revision 2 the accepted model.
- **The simulator is published.** [Play the link](simulator/index.md) plays every user story step by step with the model's own steps, and checks the model's guarantees on each step.
- **The implementation is in progress.** It must conform to the model; nothing is released yet.

Not decided yet: [the exit status number of each group](https://github.com/lambdasistemi/cip45-cli/issues/16), [the fields of each JSON object](https://github.com/lambdasistemi/cip45-cli/issues/22), [how long one step of the model's clock lasts](https://github.com/lambdasistemi/cip45-cli/issues/33), [whether the command line sets the tracker limit](https://github.com/lambdasistemi/cip45-cli/issues/41) and [the implementation language](https://github.com/lambdasistemi/cip45-cli/issues/36).

Where to read next:

- [User stories](stories/index.md): what a person and a calling program see, run by run.
- [Decisions](design/decisions.md): every decision, with the question, the owner's words and what it means.
- [One run, from start to result](design/lifecycle.md): the states of a run and every outcome it can end with.
- [How the parts fit](design/architecture.md), [the link, as the program sees it](design/protocol.md) and [who can do what](design/threat-model.md).
