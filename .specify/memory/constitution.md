# cip45-cli Constitution

cip45-cli opens a CIP-45 link from a terminal to a KERI wallet (Veridian today), shows the QR code the person scans, and prints what the wallet returned — an identifier with its OOBI address, or a signature over a text — as JSON for a calling program. The principles below gate every specification, plan and change in this repository.

## Core Principles

### The record outranks the implementation

Documentation, specifications, the design record and acceptance criteria outrank code, always. Code can be regenerated from a good record; the record cannot be regenerated from code.

- Acceptance is written in user-visible terms (what the person at the terminal and the calling program see) before any code is written, and is frozen when its ticket is filed. Widening it is a new ticket.
- Every pull request ships the documentation of the behaviour it changes in the same diff.
- When time or budget forces a cut, the cut lands on implementation scope, never on the record.

### The design belongs to its owner

Design decisions are made by the project owner, one question at a time, and recorded with the owner's exact words in the decisions record (`docs/design/decisions.md`), dated, with what each ruling means for the program and what it supersedes. A behaviour that no ruling licenses is a question for the owner, not a choice for whoever is writing the code or the model. A recommendation that the owner did not adopt is never recorded as a ruling.

### The formal model governs behaviour

The link's behaviour — its actors, states, messages, timeouts, refusals and outcomes — is stated as a Lean model before implementation starts. Once a revision of the model is accepted, it is the authority on behaviour and on vocabulary: the implementation conforms to it, its theorems become executable acceptance checks, and a disagreement between code and model is resolved by repairing the code, or by a new ruling that changes the model. This repository becomes model-governed when this section names the accepted model's root and revision; until then no implementation ticket is filed. Every ticket filed after that states where it sits relative to the model (inside it, below it, or outside it); work outside the model is a design question, not a code ticket.

#### The accepted model and the revision named for acceptance

Revision 1 of the model of one run of the link is accepted; this repository is model-governed from that revision on.

| Revision 1, accepted | |
|---|---|
| Root | `lean/Link`: the machine `lean/Link/Machine.lean` and its guarantees `lean/Link/Statements.lean` |
| Revision | `main` at commit `f8a646b` (`f8a646b5491d6793dd622b8804220f1c571cef73`) |
| sha256 of `lean/Link/Machine.lean` | `bd804b905053d837f1beee53dd8ec4c1ad0379b874b772516591d2dfa839ee03` |
| sha256 of `lean/Link/Statements.lean` | `e65122c1198c3a4a110a37e594bbaa2a186575b7b3d7f03a5f640a97e00d43bf` |
| State of the proofs | 43 guarantees, each naming the decision it states, every one proved; no placeholder proof; the only axioms are Lean's standard ones (`propext`, `Classical.choice`, `Quot.sound`) |

Revision 2 is the revision that pull request 40 names for acceptance. It follows the decisions "The wait for the trackers is bounded" and "A new address for every run is tested on the program", carries the data of the outcomes (issue 12) and gives the caller's name and the wallet's name different names (issue 17). The owner accepts it by merging that pull request into `main`: the merge makes revision 2 the accepted revision in place of revision 1, and from then on the rest of this section, which already follows revision 2, describes the accepted model. Until that merge, revision 1 governs.

| Revision 2, named for acceptance | |
|---|---|
| Root | `lean/Link`: the machine `lean/Link/Machine.lean` and its guarantees `lean/Link/Statements.lean` |
| Revision | commit `194aeb4` (`194aeb40875230684813019e9539df6fa14c04b7`) |
| sha256 of `lean/Link/Machine.lean` | `6b962a61f56f4fb52af215a8bcced345d9935483df3ffc05536d509b3ffeff04` |
| sha256 of `lean/Link/Statements.lean` | `4bd334a39f6d59c144708610cb160e0240082bb8414bc8e26d76c1d11be0e12a` |
| State of the proofs | 48 guarantees, each naming the decision it states, every one proved on a clean build; no placeholder proof; the only axioms are Lean's standard ones (`propext`, `Classical.choice`, `Quot.sound`) |
| Mutant record | the 102 small edits (98 of them of one line) of `lean/Link/Machine.lean` in `lean/LINK-MUTANTS.md`, each shown by Lean to make its named guarantee false with a concrete counterexample; `./tools/run-mutants.sh` checks every row again |

The behaviour of a run is the function `Link.step`: from the run's parameters, the four checks, a state and an event, it gives the next state and what the outside world sees, or refuses the event. The outcome's JSON name is `Link.Outcome.name` and its exit status group is `Link.Outcome.group`. The implementation (the library and the program on top of it) uses the model's names for states, events and outcomes, and conforms to it as follows:

- **The guarantees are acceptance checks.** Each guarantee in `lean/Link/Statements.lean` becomes an executable check against the implementation. Its expected results come from the model, never from the implementation or from a value typed into the test.
- **The model's own answers are the replay oracle.** `lean/LinkTraceDriver.lean` runs `Link.step` over a grid of states and events, seeded traces, and every branch of every story, and prints each step with its parameters, checks and result, refusals included. Its output is committed as `simulator/link-corpus.json`; the simulator gate regenerates it from the Lean on every change and fails when they differ. The implementation's tests replay these steps: for each one, what the implementation does, read back in the model's terms, equals the model's answer, and an event the model refuses changes nothing in the implementation and sends nothing. Scenarios are taken from this corpus, not written on the implementation side.
- **What the implementation does, in the model's terms.**

  | Model | In the implementation |
  |---|---|
  | `Event.start` | the program starts with its arguments, or the library is called with its request |
  | `Event.trackerAnswered`, `Event.noTrackerAnswered` | a tracker of the list answered the announcement; none of them did, with the tracker client's description of what failed |
  | `Event.walletConnects` | a wallet connects, with the address it connects from, the name it declares and the calls it offers |
  | `Event.proceed` | the program goes on with the connected wallet: it sends the request if the wallet offers the requested call |
  | `Event.tick` | one step of the clock while announcing on the trackers, while waiting for the scan or while waiting for the answer |
  | `Event.answerIdentifier`, `Event.answerSignature`, `Event.answerError` | the connected wallet's answer to the request: an identifier and OOBI address, a signature, or an error with its code and text |
  | `Event.linkBroken`, `Event.closed`, `Event.interrupt` | the link breaks, with the transport's description of what failed; the shutdown message and the leave packet have been sent; Ctrl-C |
  | `Observation.declared` | the caller's name ("cip45-cli" when none is passed) and the web address the program declares to the wallet |
  | `Observation.sent` | the one request sent to the wallet |
  | `Observation.walletRefused`, `Observation.alreadyConnected` | the refusal sent to a wallet from another address; the acknowledgement sent to a repeat from the held address |
  | `Observation.printed` | the one JSON object on standard output and the exit status, or the outcome the library returns, with the data the outcome carries |
  | `Checks` | the signature check and the identifier and address checks the decisions name; the model takes them as given functions |

  Not observable from outside, so established by the proofs alone: the elapsed counts of the three waits and the refusal value itself (only its effect, nothing, is observable).

Every ticket filed from the accepted revision on states its place relative to the model before it is filed:

- **Inside**: the work implements, or makes the code conform to, named declarations of the model at a named accepted revision.
- **Below**: the work has no consequence the model can observe (the transport, which the model's events stand for: tracker messages, WebRTC, the BitTorrent wire, meerkat packets and their cryptography, decision "The transport of the first milestone"; the drawing of the QR code; tooling, CI, documentation), and says which behaviour of the model it preserves, or that it touches none.
- **Outside**: the model is silent about the work, or the code would have to behave differently from it. This is a question for the owner, not a code ticket; the code waits for the ruling and the model revision that states it, and is then filed as inside.

When the accepted revision moves, this section names the new one, and every open inside ticket that names a changed declaration is checked again against it.

What revision 2 leaves outside the model. Every field of the run's parameters (`Link.Parameters`) and every function the model takes as given (`Link.Checks`) is listed here, with what the model decides about it and what it leaves to a ruling or to the implementation:

| Model input | What the model decides | What lies outside the model | Issue |
|---|---|---|---|
| `Parameters.request` | one request per run: an identifier, or a signature over a text; an empty text, or one that is not valid UTF-8, ends the run with "bad usage" | where the text comes from: standard input for the program, a value for the library (decision "The text to sign comes on standard input") | none |
| `Parameters.argumentsValid` | invalid arguments end the run with "bad usage" before anything touches the network | which arguments are valid: the list "What makes the arguments valid" in the decisions record, for example a missing identifier, an unknown option, or a limit that is not a positive number (the model's limits are positive by their type, so it cannot represent one) | issue 38; issue 41 (whether the tracker limit is an argument) |
| `Parameters.scanLimit`, `Parameters.answerLimit` | each wait ends when its count of clock steps reaches its limit | how long one step of the clock lasts: the model counts steps, and the decided defaults of the two limits, five minutes and one hour, are in minutes | issue 33 |
| `Parameters.trackerLimit` | the wait for the trackers ends with "tracker unreachable", carrying the limit, when its count of clock steps reaches the limit before any tracker answers | its value, which belongs to the library (decision "The wait for the trackers is bounded"), whether the tracker client's fifteen seconds is that value, which is open, how long one step of the clock lasts, and whether the command line sets it | issue 52; issue 33; issue 41 |
| `Parameters.expectedKey` | when a key is passed, the signature must verify with it; when none is passed, a well-formed signature is received | where the key comes from: the program never fetches one, so whether it is the identifier's current key is for the caller to ensure | none (settled with issue 15) |
| `Parameters.callerName` | the name declared to the wallet, "cip45-cli" when none is passed, beside the fixed web address | nothing | none |
| `Parameters.trackers` | nothing: `step` never reads it, and sees only whether some tracker answered, none did, or the tracker limit passed | the default list (both trackers of Veridian's list) and the parameter that replaces it (decision "The trackers the program announces on"), which the tracker client builds below the model | issue 7 (the tracker client) |
| `Parameters.seed` | nothing: `step` never reads it | a new address for every run: decided outside the model and tested on the program (decision "A new address for every run is tested on the program") | issue 39 |
| `Checks.wellFormedIdentifier` | nothing: given | what a well-formed KERI identifier in text form is (see "What makes the arguments valid" in the decisions record) | issue 38 |
| `Checks.isHttpUrl` | nothing: given | what counts as an http or https URL for the OOBI address (see "What makes the arguments valid" in the decisions record) | issue 38 |
| `Checks.wellFormedSignature` | nothing: given | what a well-formed Ed25519 signature in KERI text form is (see "What makes the arguments valid" in the decisions record) | issue 38 |
| `Checks.verifies` | nothing: given | Ed25519 verification of the signature over the exact UTF-8 bytes of the text | none |

Also outside the model:

- what the description carried by "tracker unreachable" and "link broken" says: the model takes it as a value the tracker client or the transport supplies with the event, and keeps it unchanged in the outcome;
- the JSON fields of each outcome and how the data of each outcome is written in them (issue 22), and the exit status number of each group (issue 16);
- what goes to standard error, apart from the one JSON object on standard output (decision "One JSON object for every outcome"): the progress messages, and when in the run the QR code is shown (issue 59);
- the library and the program on top of it: the model is one run, the same for both (decision "A library and a program on top of it");
- whether the command line sets the tracker limit (issue 41);
- a new address for every run: the address is the hash of a key generated for each run, and the model, which describes one run, cannot prove that two runs differ without restating that assumption; tests on the program check it, by running the program twice and comparing the two addresses, and by checking that no argument, setting or environment variable lets the caller supply or fix the key (decision "A new address for every run is tested on the program", issue 39).

Open work on the model's own evidence: a backward statement for every branch of `Link.step` (issue 13); two statements whose proofs do not use all their hypotheses (issue 45); the mutant record replayed by the simulator (issue 46), able to record an edit that keeps reachable behaviour (issue 47), with its edits generated over every branch of `Link.step` (issue 48), with rows for the no-tracker report and Ctrl-C at any clock while announcing (issue 50), and checking that the theorems it names are proved without a placeholder (issue 51).

### Interoperate with the wallet as it ships

The program speaks the protocol the wallet actually ships, pinned to an exact version of the reference library, and is accepted against the real wallet build, not against a re-implementation of it. Byte-level fixtures are recorded from the reference implementation and checked in CI; a public tracker or a real phone is a separate compatibility check, never the only evidence.

### A command line people can use

Every build reports its version and commit. Help fits one screen; every command and option is described; errors are short and say what to do next. The result a calling program reads and what the person needs to see are kept apart, so that a caller capturing the result never swallows the QR code.

## Engineering Constraints

- Nix first: a flake provides every tool; CI and local development run the same commands. Every check that runs on a pull request is a required status check.
- CI runs on the self-hosted NixOS runner.
- Documentation is a MkDocs site deployed to GitHub Pages; its presentation gate (stories first, a diagram for every structure, read-aloud companions current) and strict build run in CI.
- Plain language in everything committed or published: things are named by what they are, with no internal codes or abbreviations; widely known technical terms are fine.

## Development Workflow

- Every change goes through a pull request from its own branch; nothing is committed directly to `main`.
- Commits are signed and follow Conventional Commits. Pull requests merge with a merge commit, never by rebase.
- A pull request merges only when CI is green, and its description follows the template: what changed, why, how to verify, limits — every claim checkable by a reader who has only this repository.

## Governance

This constitution supersedes other practices in this repository. An amendment is a pull request that changes this file, cites the owner's ruling that licenses it, and bumps the version: a removed or redefined principle is a major bump, a new principle or section a minor bump, a clarification a patch.

**Version**: 1.2.0 | **Ratified**: 2026-12-10 | **Last Amended**: 2026-12-11
