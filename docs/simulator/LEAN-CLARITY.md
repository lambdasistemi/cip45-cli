# What the Lean left open

**Status: accepted design.** This page is about the accepted model, `lean/Link` at commit `f8a646b`: its two files there are those of commit 19e9b3e in the table below, unchanged since. Nothing ships yet: no program or library is released.

The simulator was built from four inputs: the model `lean/Link/Machine.lean`, its theorems `lean/Link/Statements.lean`, the user stories, and a table of one-line edits of the model with the theorem each edit must falsify (the kind of table now published as `lean/LINK-MUTANTS.md`), from which the page's own seeded faults were written. This page records what those inputs did not decide, what the simulator chose instead and from which source, every place where a story and the model disagree, and every story clause that turned out to say more than the model does.

## Who this page is for

You maintain the model, the stories or the simulator, and you want to know which parts of the page are the Lean's and which are choices made around it. Each entry names the Lean declaration it is about.

## How faithful the transcription is

The page transcribes `step` arm by arm, in the Lean's order: twenty arms, the last of which is the model's only refusal, `eventOutsideState`. The gate compares the page with the Lean's own output on every run. On the current corpus of 5642 steps, 2925 applied and 2717 refused, the page agrees on 5640, refusal for refusal. The two others tick a counter already at 2^53 − 1: the Lean computes the successor, the page refuses that step by name, because a browser number is exact only up to 2^53 − 1. Those two are counted separately and checked to be exactly the steps at that bound.

The model and its theorems these entries were written against, at commit b116b16, and checked again at 19e9b3e, where the proofs of every theorem were added with the statements unchanged:

| File | sha256 |
|---|---|
| `lean/Link/Machine.lean` | `bd804b905053d837f1beee53dd8ec4c1ad0379b874b772516591d2dfa839ee03` |
| `lean/Link/Statements.lean` | `d59b0b6b31ca2b8e358c75f76adca19103d900eea38992f255ad9f085bfff227` at b116b16, `e65122c1198c3a4a110a37e594bbaa2a186575b7b3d7f03a5f640a97e00d43bf` at 19e9b3e |
| `docs/stories/index.md` | `923057db8d7ae4d9bf39fb5f581b0db988a11b4007549236277fc18bc4b4cf80` at b116b16, 19e9b3e and f8a646b; `cbbe598c287f5c6ed261ee6a49610f3b498c60dc3ab86d6dabd260a9bba99eff` after the simulator was built, when a status paragraph was added at the top of the page: no story, step or acceptance line changed, so what the simulator plays is the same |

A change to any of the three can invalidate the page; the gate regenerates the Lean's output and fails until the page agrees again.

## Choices the Lean does not make

**The four checks.** `Checks` holds four functions: whether a string is a well-formed identifier, whether an OOBI address is an HTTP URL, whether a signature is well formed, and whether it verifies with a key over some bytes. The page makes each one a table: a value passes exactly when the table lists it. The tables of each story are in the parameters drawer of the page. The Lean's output is computed over the same tables, and over empty ones.

**Time.** The model counts ticks and gives them no length and the limits no default. The stories say five minutes for the scan and one hour for the answer, so the page plays one tick as one minute, with limits of 5 and 60. The story about timeouts passes an answer limit of 2 on the command line, as the story allows.

**Values.** Identifiers, OOBI addresses, keys, signatures and wallet addresses are made-up strings. Nothing in the model inspects them except through the four checks.

**Who sends each event.** The model's events carry no sender. The page assigns them from the stories: the calling program starts the run, the trackers answer, the phone connects and answers, cip45-cli itself proceeds and finishes closing, the clock ticks, the network breaks the link, you press Ctrl-C. The model's docstring on `step` says that answers arrive on the accepted wallet's link; the page tags those events that way, and that tag is the only part of the cast read off the Lean.

**Parameters the step never reads.** `Parameters.seed` is a function and `Parameters.trackers` a list; `step` reads neither. The page carries the trackers and leaves the seed out; the Lean program that produces the corpus fixes the seed to zeros.

**When a step shows a theorem.** A theorem is proved for every step; nothing in the Lean says which step illustrates it. The page lights a theorem on a step when the theorem's hypotheses hold there and its event is the step's own event. The theorems about whole runs light only on runs that started from Starting. `refusedPairs` is about every pair, so it is checked on every step. Every story step pins the exact list it shows, and every theorem is shown by at least one story step.

**Statements over every event or every outcome.** Where a theorem says "for every event" or "for every outcome", the page checks one event or outcome of each constructor, plus the step's own.

**Every schedule of driving events.** `everyRunEnds` quantifies over every schedule. The only choice a driving schedule has is at Announcing, between a tracker answering and none answering, so the page follows both from every reachable state and checks the bound. It does so when the bound is at most 20000 events; past that the theorem is not shown on that step.

**How the lamps are grouped.** Each theorem's docstring starts by naming the guarantee it belongs to, sometimes two. The page groups the theorems by the first one named, which gives thirteen lamps. The gate reads the docstrings and fails when a theorem sits under another lamp; it caught one such mistake while the page was being built. Since the proofs were added, `Statements.lean` also holds helper lemmas; the gate counts as guarantees exactly the theorems whose docstring names a decision of the design page first, and fails on any other theorem outside the proof helpers section.

**Parameters fixed for the run.** The docstring on `step` says parameters and checks are fixed for the entire run. A story branch that needs other parameters, for example another text to sign, is therefore a new run from Starting, drawn as a branch from the first node.

## Where a story and the Lean disagree

**The error code is not kept.** The stories say the outcome "declined" and the outcome "wallet timed out" come with Veridian's error code and text. In the model, `Outcome.declined` and `Outcome.walletTimedOut` carry only the text; the code chooses the outcome and is then dropped. Either the model should keep the code or the stories promise too much.

**Verification uses the key the caller passes.** The signing story says the signature verifies with the identifier's current key. The model verifies only with `Parameters.expectedKey`, the key the calling program passes, and only when one is passed. Without it, any signature the check calls well formed is printed as "signature received". The page plays this as a branch of the wrong-signature story, with a signature made by another key. The wrong-signature story itself conditions verification on the key being passed, so the two stories read together agree with the model; the signing story alone does not.

**"No signature field".** The wrong-signature story says the outcome "malformed signature" has no signature field. The model's `Outcome.malformedSignature` keeps what was received, in a field named `received`. Field names belong to the JSON encoding, which the model does not specify, so the promise is the encoding's.

**Exit statuses.** The stories give exit status 0 for success and non-zero for the rest. The model has the eight groups of `Outcome.group` and no numbers.

**"At any point, Ctrl-C ends the run" with the outcome "interrupted".** True before an outcome is decided. While the link is closing, Ctrl-C ends the run with the outcome already decided, as the second bullet of the same story says. Once the run has ended, Ctrl-C is accepted and changes nothing.

**A field named after the wrong name.** `Outcome.wrongWallet` has a field called `declaredName`, and `step` fills it with the connected wallet's name. `Parameters.declaredName` is the calling program's name, shown on the phone. The two share a field name and mean different things.

## Clauses with no counterpart in the Lean

These story clauses are recorded as omissions, each with the source that decides it instead:

- the QR code, its appearance, its removal at the scan limit, and a new one for every run: the model has no display, and the seed that would make each run's code new is never read;
- Veridian's history of connections;
- that no tap precedes the request: `proceed` has no sender in the model;
- that the identifier and the text arrive on the command line and on standard input: the model receives the request already built;
- that a well-formed signature means Ed25519 in KERI text form: the check is abstract;
- that the same signature fails over a text with one changed character: `Checks.verifies` is abstract, so that failure is a property of Ed25519 verification, decided on the page by the branch's own table; the model guarantees only that verification runs over the exact request bytes and that a failure is reported;
- opening Veridian's connect screen and choosing the identifier there: `Event.walletConnects` carries a wallet and the calls it offers, and the model has no identifier choice; only the scan is tied to the connect arm;
- that the program contacts no OOBI address and no agent to find a key: the model has no event that could, so the clause holds without being stated.

Two clauses invite a tie the model does not support, and are recorded as omissions for that reason: "the QR code appears" looks like the scan wait starting, and "without any further tap" looks like the arm that sends the request. Tying them would attribute to the model what only the stories say.

## Behaviour the Lean allows that a reader may not expect

The page plays each of these exactly as the model allows them.

- An ended run accepts every event and observes nothing. A phone that scans a finished run's code sees no refusal; in practice the program is gone.
- Time spent announcing on the trackers is not counted: a tick while announcing is refused. The bound of `everyRunEnds` relies on the trackers answering or failing; it counts that as one event.
- The link breaking while it is closing ends the run with the decided outcome, not "link broken". The page plays this as a branch of the story "Stop it myself".
- A phone reconnecting from the held address is acknowledged even under another name. The model's comment cites the connect handler of cardano-peer-connect 1.2.18 for this.
- A link-broken signal before any wallet has connected is refused, and the scan wait goes on.

## Questions asked

None. Every point above was decidable from the model, the stories or an explicit outside source, and every choice can be undone without changing the model.
