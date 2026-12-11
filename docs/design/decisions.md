# Decisions

**Status: accepted design.** This page records the owner's decisions as they were made. Revision 2 of the model, [`lean/Link`](https://github.com/lambdasistemi/cip45-cli/tree/194aeb40875230684813019e9539df6fa14c04b7/lean/Link) at commit `194aeb4`, states what each decision means for one run, except where this list says otherwise, and [the theorems of the link](../theorems.md) name the decision each guarantee comes from. Revision 1 (`f8a646b`) is the accepted model and does not state the decisions of 2026-12-11 on the trackers and the address; [pull request 40](https://github.com/lambdasistemi/cip45-cli/pull/40) names revision 2 for acceptance, and its merge makes revision 2 the accepted model. Open questions: the fields of each JSON object ([issue 22](https://github.com/lambdasistemi/cip45-cli/issues/22)) and the exit status number of each group ([issue 16](https://github.com/lambdasistemi/cip45-cli/issues/16)); how long one step of the clock lasts ([issue 33](https://github.com/lambdasistemi/cip45-cli/issues/33)); whether the command line sets the tracker limit ([issue 41](https://github.com/lambdasistemi/cip45-cli/issues/41)); whether the tracker client's fifteen seconds is the value of the tracker limit, and so which "tracker unreachable" ending it gives ([issue 52](https://github.com/lambdasistemi/cip45-cli/issues/52)); what is still open about the arguments of a run ([issue 38](https://github.com/lambdasistemi/cip45-cli/issues/38)); and that every run has a new address lies outside the model and is tested on the program ([issue 39](https://github.com/lambdasistemi/cip45-cli/issues/39)). Nothing ships yet: no program or library is released.

Where the model differs from a decision's recorded words, or does not state all of it:

- [A new address for every run](#a-new-address-for-every-run) lies outside the model, as [a new address for every run is tested on the program](#a-new-address-for-every-run-is-tested-on-the-program) records: the model never reads the run's seed, and tests on the program check that every run shows a new address ([issue 39](https://github.com/lambdasistemi/cip45-cli/issues/39)).
- [One JSON object for every outcome](#one-json-object-for-every-outcome): the model gives each outcome the data the decision names: Veridian's error code and text for "declined", "wallet could not sign" and "wallet timed out", and what failed for "tracker unreachable" and "link broken". It names each outcome and its group; the fields of the object ([issue 22](https://github.com/lambdasistemi/cip45-cli/issues/22)), the number of each group's exit status ([issue 16](https://github.com/lambdasistemi/cip45-cli/issues/16)), what each description of what failed says, and what goes to standard error are outside it.
- [Both waits are bounded by command-line parameters](#both-waits-are-bounded-by-command-line-parameters) and [the wait for the trackers is bounded](#the-wait-for-the-trackers-is-bounded): the model counts each limit in steps of its clock, and the defaults are in minutes; how long a step lasts is [issue 33](https://github.com/lambdasistemi/cip45-cli/issues/33). The model states that a positive tracker limit exists and is honoured; its value belongs to the library, and whether the command line sets it is [issue 41](https://github.com/lambdasistemi/cip45-cli/issues/41).
- [The text to sign comes on standard input](#the-text-to-sign-comes-on-standard-input): the model refuses an empty text, or one that is not valid UTF-8, before anything touches the network, but takes the text as given; standard input is outside it.
- [The trackers the program announces on](#the-trackers-the-program-announces-on): the model states that the run ends with "tracker unreachable" only when no tracker answers, or when the tracker limit passes first. It never reads the tracker list; the default list, and the parameter that replaces it, are built by the tracker client ([issue 7](https://github.com/lambdasistemi/cip45-cli/issues/7)).
- [What is checked before a signature is printed](#what-is-checked-before-a-signature-is-printed) and [An answer the program cannot read](#an-answer-the-program-cannot-read): the model states when each check is made and what follows from it, and takes the checks themselves (a well-formed identifier, an http or https address, a well-formed signature, a signature that verifies) as given. [What makes the arguments valid](#what-makes-the-arguments-valid) lists the formats they check.
- [The transport of the first milestone](#the-transport-of-the-first-milestone) and [A library and a program on top of it](#a-library-and-a-program-on-top-of-it) lie outside a single run, as [the theorems of the link](../theorems.md#decisions-outside-a-single-run) say.
## Who this page is for

You want to know why cip45-cli behaves the way it does. Every behaviour of the program traces to a decision the project owner made, recorded here with the owner's exact words, the date, the question that was put, and what the decision means for the program. A recommendation that was put to the owner but not adopted is not a decision, and it is marked as such where it matters.

<!-- diagram: decisions -->
<div class="diagram"><a href="../diagrams/decisions.png?v=21b2a81dcf8fc53f"><img src="../diagrams/decisions.png?v=21b2a81dcf8fc53f" alt="Evidence informs one question; the owner rules; the ruling is recorded, stated in the formal model, and the model governs the implementation." width="784" loading="lazy"></a></div>
<p class="diagram-links"><a href="../diagrams/decisions.png?v=21b2a81dcf8fc53f">Open full size</a> · <a href="../diagrams/decisions.mmd?v=5ebb5c3db8234317">Mermaid source</a></p>

The design is settled one question at a time. Each answer below is the owner's; the meaning that follows it is how the design record reads it, and the formal model of the link is built from these meanings.

## The transport of the first milestone

Decided on 2026-12-10.

The question: does cip45-cli speak only the way of connecting that Veridian ships today (cardano-peer-connect 1.2.18: WebTorrent trackers and meerkat), or also the upstream PeerJS transport (cardano-peer-connect 1.2.21)?

The owner: "milestone 1 is 1.2.18"

Meaning: the first milestone speaks cardano-peer-connect 1.2.18, peers introduced by WebTorrent trackers and talking meerkat over a WebRTC channel. The PeerJS transport is outside the first milestone. Nothing was decided about how, or whether, PeerJS is accommodated later; the recommendation to design a second transport in from the start was not adopted.

## One scan carries one request

Decided on 2026-12-10.

The question: does one scan carry exactly one request, or several, and if several, what ends the link?

The owner: "one"

Meaning: one scan carries exactly one request: one identifier request or one signature request. The link ends when that request is answered, refused, or times out. A flow that needs the identifier and then a signature takes two runs and two scans. The recommendation to let one run carry several requests named on the command line was not adopted.

## Both waits are bounded by command-line parameters

Decided on 2026-12-10.

The question: how long does the program wait for the scan, how long for the answer, and can the person running it change those limits? The recommendation shown: a scan limit of five minutes, an answer limit of one hour like Veridian's own, both changeable from the command line, and Ctrl-C ending the run cleanly at any point.

The owner: "yes, it's parameters of the cli"

Meaning: both waits are bounded and both bounds are command-line parameters. The recommended defaults stand: five minutes for the scan, one hour for the answer, so that the terminal does not give up before Veridian does. Ctrl-C ends the run cleanly at any point. The formal model treats both limits as parameters, not constants.

## One JSON object for every outcome

Decided on 2026-12-10.

The question: what does the calling program receive for each outcome, on standard output and as exit status? The recommendation was shown in full.

The owner: "accept the reccomendation"

Meaning: standard output carries exactly one JSON object for every outcome, success or not. Its `outcome` field names the case, and the object carries the case's data: the identifier and OOBI address, or the signature, or Veridian's error code and text. The QR code and progress messages go to the terminal on standard error. The exit status is 0 only when an identifier or a signature was received; every other outcome ends with a non-zero status that names its group: refused or declined, timed out, link or network failure, wrong wallet, interrupted, bad usage.

## What is checked before a signature is printed

Decided on 2026-12-10.

The question: before printing a signature, does cip45-cli check it, and if so, against which key, obtained from where? The owner first asked back "Recommend? Let the chain catch it?"; the recommendation was restated as letting the chain catch a wrong signature, with two cheap guards in the program: always check the shape, verify only when the caller passes a key, never fetch keys inside cip45-cli.

The owner: "Go"

Meaning:

- The program always checks that what the wallet returned is a well-formed Ed25519 signature in KERI text form. Anything else is reported as its own outcome and is never printed as a signature.
- When the caller passes the expected public key on the command line, the program verifies the signature over the exact UTF-8 bytes of the text. A signature that fails is reported as its own outcome and is not printed as a signature.
- The program never fetches a key event log or an OOBI to find a key. The caller holds the authoritative key; for the Veridian-bound wallet the Cardano script is the authoritative check, and a transaction builder that evaluates the script before submitting catches a bad signature without losing collateral.

## The first wallet that connects is served

Decided on 2026-12-10.

The question: anyone who sees the QR code can scan it, and the library accepts the first wallet that connects. When a wallet connects, does the program accept it as it comes, or does something have to confirm it is the right one before the request is sent, and what? The recommendation shown: accept the first wallet, print on the terminal the name it declared and, after an identifier request, the identifier received, and let the caller pass the identifier it expects so that a different answer is refused.

The owner: "So I don't see a problem. I mean, everything is sealed from the security perspective in each wallet. So we are just delivering a service that we didn't expect. If there is no problem, I would leave it like this."

Meaning: the program accepts the first wallet that connects, as it comes, with no confirmation step before the request is sent. A wallet that wins the race is served. For a signature request it can only sign with its own keys, which the caller's key check and the chain refuse. For an identifier request it answers with an identifier of its choosing, which the calling program then uses as if it were the person's; this consequence is accepted (see [the threat model](threat-model.md)). The recommendation's extra guards, printing the wallet's name and the received identifier on the terminal and an expected-identifier argument, were not adopted.

## A library and a program on top of it

Decided on 2026-12-10.

The question: is cip45-cli a program that `ckeri` and the wallet run, a library they link, or both? The facts shown: the outcome decision is a contract on standard output and exit status; an implementation could also be linked directly as a library returning the identifier or the signature; a helper written in JavaScript can only be a separate process.

The owner: "both IMO,"

Meaning: cip45-cli is a library that callers can link, and a command-line program on top of it. The library runs one link and returns one of the outcomes; the program turns that outcome into the JSON object and exit status of [one JSON object for every outcome](#one-json-object-for-every-outcome). The set of outcomes is the same in both. A consequence noted, not decided: a library that `ckeri` and the wallet can link is a Haskell library, which a JavaScript helper cannot provide; the implementation language is still open.

## A new address for every run

Decided on 2026-12-10.

The question: does every run create a new address, and so a new QR code, or does the program keep its seed on disk and show the same QR code every time? The facts shown: the seed is the program's own Ed25519 key for the link, not the person's identity key and not a Cardano key; its public key gives the address in the QR code and it signs every packet. A new key for every run makes an old picture of the QR code useless and stores no secret, and adds one entry per run to Veridian's connection history (seen in the test with the web build: two runs, two entries). A kept key gives one stable entry and possibly reconnection without a scan (never tried), and leaves a QR code that stays valid forever and a secret seed file.

The owner: "fresh"

Meaning: every run creates a new seed, held in memory only and never written to disk; every run shows a new QR code. The formal model does not state this; tests on the program check it, as [a new address for every run is tested on the program](#a-new-address-for-every-run-is-tested-on-the-program) records. Veridian's connection history gains one entry per run; this cost is accepted.

## The text to sign comes on standard input

Decided on 2026-12-10.

The question: how does the program receive the text to sign, which texts does it accept, and does the result repeat the text? The facts shown: Veridian signs the UTF-8 encoding of the text it receives as a string; a command-line argument is visible to every user of the machine in the process list and is altered easily by shell quoting; standard input delivers the bytes exactly and keeps them out of the process list. The recommendation shown: read the text from standard input byte for byte, refuse an empty text or one that is not valid UTF-8 before anything touches the network, and do not repeat the text in the result.

The owner: "well, stdin seems appropriate, or the lib interface"

Asked next whether the rest of the recommendation was accepted too, the owner: "ok on all 3"

Meaning:

- The program reads the text to sign from standard input; a program that links the library hands the text as a value.
- The text is taken byte for byte: nothing is added or removed, not even a final newline.
- An empty text, or one that is not valid UTF-8, is refused as "bad usage" by the library and the program, before anything touches the network.
- The result does not repeat the text: the calling program already has it.

## Exit status groups for the failures of a signature request

Decided on 2026-12-10.

The question: three outcomes of a signature request were named after the exit status groups were decided and have none: "wallet could not sign" (Veridian approved but could not sign, its error code 1), "malformed signature" and "signature does not verify". Which group does each end with: one of the six already decided, or a new one? The recommendation shown: "wallet could not sign" joins "refused or declined", since the wallet answered with no signature; the two others form a new group, "unusable signature", so that a caller can tell them from a refusal without reading the JSON.

The owner: "accepted"

Meaning: "wallet could not sign" ends in the group "refused or declined". "Malformed signature" and "signature does not verify" end in a seventh group, "unusable signature". This adds to [one JSON object for every outcome](#one-json-object-for-every-outcome); nothing there is replaced.

## The name shown on the approval screen

Decided on 2026-12-10.

The question: when it connects, the program declares a name and a web address for itself; Veridian shows both on the approval screen of every signature request and in its connection history. Both are self-declared and checked by nobody. What name and web address does the program declare, and can the calling program change them? The recommendation shown: the calling program passes the name on the command line, "cip45-cli" when it passes none; the web address is always the project's page and cannot be changed, so that the approval screen never shows an address the caller invented.

The owner: "accepted"

Meaning: the calling program may pass the name the approval screen shows (for example "ckeri"); without one, the name is "cip45-cli". The web address is always https://github.com/lambdasistemi/cip45-cli. The name is a hint to the person, not a proof of who is asking.

## The trackers the program announces on

Decided on 2026-12-10.

The question: the program and Veridian find each other only through a WebTorrent tracker they both announce on, and Veridian's list is fixed in its build (`wss://tracker.webtorrent.dev:443/announce`, which answered on 2026-12-10, and a second one that does not resolve). The library's own default list for the program side shares no tracker with Veridian's. Which trackers does the program announce on, and can the calling program or the person change the list? The recommendation shown: Veridian's own list by default, a parameter that replaces it, and a default that changes only with a release of cip45-cli following Veridian's.

The owner: "accepted"

Meaning: by default the program announces on both trackers of Veridian's list, and a run ends with "tracker unreachable" only when none of them answers. A command-line parameter, and an argument of the library, replace the list, for a future Veridian release or a tracker run for testing. The default list changes only with a release of cip45-cli that follows a Veridian release.

## An answer the program cannot read

Decided on 2026-12-10.

The question: the first wallet to connect is served, and it may not be Veridian, so it can answer anything. An error with a code other than 1, 2 or 3 has no outcome, and an identifier answer is not checked at all. When the answer is neither a result the program can read nor a known Veridian error, what does the run end with? The recommendation shown: one new outcome, "unexpected answer", in the group "wrong wallet".

The owner: "accepted"

Meaning: the run ends with "unexpected answer", in the group "wrong wallet", carrying what was received, when the wallet answers with an error whose code is not 1, 2 or 3 or has no code, or answers an identifier request with an identifier that is not a well-formed KERI identifier in text form or an OOBI address that is not an http or https URL. Nothing from such an answer is printed as an identifier or a signature.

## Once the result is in, it is kept

Decided on 2026-12-10.

The question: after the wallet answers, the program decides the outcome and closes the link before printing it. When Ctrl-C arrives, or the link breaks, while the link is being closed, does the run end with the result already received, or with "interrupted" or "link broken"? The facts shown: "interrupted" would throw away a signature the person has already approved, and the phone leaving first is normal once it has answered.

The owner: "keep the result"

Meaning: the outcome decided when the answer arrived is final. Ctrl-C or a broken link while the link is closing only ends the closing early; the run prints the outcome already decided, for example "signature received" with the signature, and its exit status.

## A repeat connection from the held address is the same wallet

Decided on 2026-12-11.

The question put to the owner: the model acknowledges a connection from the address it already holds instead of refusing it, because version 1.2.18 does that, so a wallet presenting the held address with a different declared name would be acknowledged, an edge no earlier decision covered. Is a wallet connecting again from the held address, possibly with a different declared name, the same wallet, to be acknowledged, or another wallet, to be refused?

The owner answered “ok”; the reply named the question by its internal label, which is left off this page.

The program identifies the connected wallet by its address. If that address connects again, even with a different name or offered calls, the program acknowledges the peer and keeps the held wallet, calls or elapsed time exactly as they were. The acknowledgement sends no request and decides no outcome. A different address receives a refusal.

## An answer of the wrong kind ends the wait

Decided on 2026-12-11.

The question put to the owner was "a wrong-kind answer (a signature to an identifier request, or the reverse) — end now with 'unexpected answer', or keep waiting until the answer limit (one hour by default)?"

The owner answered “End now”.

A signature in reply to an identifier request, or an identifier and OOBI in reply to a signature request, immediately decides “unexpected answer” in the “wrong wallet” group. The program keeps the received data in that outcome and closes the link. Neither kind of reply is printed as a successful result.

## A connection during closing gets a visible response

Decided on 2026-12-11.

The question put to the owner was "a wallet connecting while the link is closing — refuse it visibly (so a phone that lost the race sees it), or ignore it?"

The owner answered “Visible”.

While closing, the program visibly refuses a peer with a different address and acknowledges a repeat from the held address. Both responses preserve the held wallet and the decided outcome. Closing then continues.

## The wait for the trackers is bounded

Decided on 2026-12-11.

The question: does the wait for the trackers have a time limit, and is it the model's or only the library's? The facts shown: the tracker client counts a tracker that connects and never answers as not answered after 15 seconds, an argument of the library; the formal model counted no time while announcing, so a run left announcing only when the tracker client reported that a tracker answered or that none did. The proposal shown: "Put the bound in the design, leave its value to the library. The model gets a clock while announcing with an abstract limit, and a theorem that announcing ends by that limit with either 'tracker answered' or 'tracker unreachable'. The 15 seconds stays a library argument; the model only states that such a limit exists and is honoured."

The owner: "ok"

Meaning: the wait for the trackers is bounded, like the wait for the scan and the wait for the answer. While announcing, the run counts the steps of its clock; when the limit passes before any tracker answers, the run ends with "tracker unreachable", which then carries the limit as what failed. The value of the limit belongs to the library; whether the 15 seconds of the tracker client is that value is open (see below). The design states only that a positive limit exists and is honoured. Ctrl-C still ends the run at any point.

Still open: whether the 15 seconds of the tracker client is this limit or only the limit for one tracker to answer one announce, and so which "tracker unreachable" ending it gives ([issue 52](https://github.com/lambdasistemi/cip45-cli/issues/52)).

## A new address for every run is tested on the program

Decided on 2026-12-11.

The question: is a new address for every run a property the formal model states, with a statement over two runs, or does it lie outside the model? The proposal shown: "Leave it out of the model and test it on the program. The address is a hash of a freshly generated key; a model cannot prove a hash gives different outputs, it would only restate the assumption. The real risk is the program reusing a key (a fixed seed, a cached key, a bad randomness source), which lives in the code. What catches it: a test that runs the program twice and checks the two QR codes carry different addresses, and a check that no setting lets the caller supply the key."

The owner: "leave it out"

Meaning: the formal model describes one run and takes the run's seed as given; it states nothing about two runs, and nothing about the address being new. [A new address for every run](#a-new-address-for-every-run) is enforced on the program by two tests ([issue 39](https://github.com/lambdasistemi/cip45-cli/issues/39)): one runs the program twice and checks that the two QR codes carry different addresses; the other checks that no argument, setting or environment variable lets the caller supply or fix the key.

## What makes the arguments valid

This section decides nothing. It collects in one list what the decisions above fix about the arguments of a run, and the formats of what the program checks, and it names what is still open ([issue 38](https://github.com/lambdasistemi/cip45-cli/issues/38)). The model takes the result as given: [`Parameters.argumentsValid`](https://github.com/lambdasistemi/cip45-cli/blob/194aeb40875230684813019e9539df6fa14c04b7/lean/Link/Machine.lean#L31) says whether the arguments are valid, and the four functions of [`Checks`](https://github.com/lambdasistemi/cip45-cli/blob/194aeb40875230684813019e9539df6fa14c04b7/lean/Link/Machine.lean#L40) are the format checks at the end of this list. Invalid arguments end the run with "bad usage" before anything touches the network.

The arguments of a run:

- **The request.** Exactly one: an identifier request or a signature request ([one scan carries one request](#one-scan-carries-one-request)).
- **The identifier to sign with.** Required for a signature request. Its form, and whether the program checks it before the run starts, are not decided.
- **The text to sign.** For a signature request, read from standard input byte for byte, or handed as a value to the library. It must not be empty and must be valid UTF-8 ([the text to sign comes on standard input](#the-text-to-sign-comes-on-standard-input)). The model checks the text itself, apart from the other arguments, and reports which of the two was wrong.
- **The scan limit and the answer limit.** Optional, with defaults of five minutes and one hour; each must be a positive number ([both waits are bounded by command-line parameters](#both-waits-are-bounded-by-command-line-parameters)). How long one step of the model's clock lasts is not recorded yet ([issue 33](https://github.com/lambdasistemi/cip45-cli/issues/33)).
- **The tracker limit.** Positive; its value belongs to the library ([the wait for the trackers is bounded](#the-wait-for-the-trackers-is-bounded)). Whether the command line sets it is not decided ([issue 41](https://github.com/lambdasistemi/cip45-cli/issues/41)).
- **The expected public key.** Optional. When it is passed, the signature must verify with it ([what is checked before a signature is printed](#what-is-checked-before-a-signature-is-printed)); since the signature is Ed25519, so is the key. How the key is written on the command line is not decided.
- **The caller's name.** Optional, "cip45-cli" when none is passed ([the name shown on the approval screen](#the-name-shown-on-the-approval-screen)). No rule on the name is decided.
- **The list of trackers.** Optional; it replaces the default list, which is Veridian's own ([the trackers the program announces on](#the-trackers-the-program-announces-on)). No rule on its entries, or on an empty list, is decided.
- **Anything else.** Which other arguments, such as an unknown option, make the arguments invalid is not decided.

The formats the program checks, which the model takes as the four functions of `Checks`:

- **A well-formed identifier**: a KERI identifier in text form ([an answer the program cannot read](#an-answer-the-program-cannot-read)).
- **An OOBI address**: an http or https URL ([an answer the program cannot read](#an-answer-the-program-cannot-read)).
- **A well-formed signature**: an Ed25519 signature in KERI text form ([what is checked before a signature is printed](#what-is-checked-before-a-signature-is-printed)).
- **A signature that verifies**: Ed25519 verification of the signature, with the expected public key, over the exact UTF-8 bytes of the text ([what is checked before a signature is printed](#what-is-checked-before-a-signature-is-printed)).
