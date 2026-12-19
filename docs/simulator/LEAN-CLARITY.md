# What the Lean left open

**Status: design, revision 2.** Revision 1 (`f8a646b`) is the accepted model; [pull request 40](https://github.com/lambdasistemi/cip45-cli/pull/40) names revision 2 for acceptance, and its merge makes revision 2 the accepted model. This page is about revision 2 of the link model ([issue 42](https://github.com/lambdasistemi/cip45-cli/issues/42)), `lean/Link` at commit `194aeb4`: a clock and a limit while announcing on the trackers, data carried by five outcomes, and two renamed fields. Open questions: whether the tracker client's 15 seconds is the value of the tracker limit ([issue 52](https://github.com/lambdasistemi/cip45-cli/issues/52)), and when the QR code appears, on which the pages do not agree yet ([issue 59](https://github.com/lambdasistemi/cip45-cli/issues/59)). Nothing ships yet: no program or library is released.

The simulator was built from four inputs: the model `lean/Link/Machine.lean`, its theorems `lean/Link/Statements.lean`, the user stories, and a table of small edits of the model with the theorem each edit must falsify (published as `lean/LINK-MUTANTS.md`), from which the page's own seeded faults were written. This page records what those inputs did not decide, what the simulator chose instead and from which source, every place where a story and the model disagree, and every story clause that turned out to say more than the model does.

## Who this page is for

You maintain the model, the stories or the simulator, and you want to know which parts of the page are the Lean's and which are choices made around it. Each entry names the Lean declaration it is about.

## How faithful the transcription is

The page transcribes `step` arm by arm, in the Lean's order: twenty-one arms, the last of which is the model's only refusal, `eventOutsideState`. The gate compares the page with the Lean's own output on every run. On the current corpus of 5981 steps, 3055 applied and 2926 refused, the page agrees on 5978, refusal for refusal. The three others tick a counter already at 2^53 − 1, one for each clock: the Lean computes the successor, the page refuses that step by name, because a browser number is exact only up to 2^53 − 1. Those three are counted separately and checked to be exactly the steps at that bound.

The revision 2 transcription agreed with the Lean on the first comparison. The previous transcription, run over the new corpus, disagrees on every cell, starting with parameters it does not know.

The model and its theorems these entries were written against:

| File | sha256 |
|---|---|
| `lean/Link/Machine.lean` | `6b962a61f56f4fb52af215a8bcced345d9935483df3ffc05536d509b3ffeff04` at `194aeb4`, the same as at `a4b1ef4`, where the page was transcribed, and at `8b6de85` |
| `lean/Link/Statements.lean` | `fd740d63c7a273711322a407b889a67396a101d1c1a97e9a5e8102a0f6d7b15d` at `8b6de85`, where the statements were frozen; `4bd334a39f6d59c144708610cb160e0240082bb8414bc8e26d76c1d11be0e12a` at `194aeb4`, where the proofs were added: the 48 guarantees, docstrings included, are textually the same |
| `docs/stories/index.md` | `8bc369492ba2521d35d8b3bcd725032054a521c22e0326f4bc6624703be45b58` at `1c6ce72` |

A change to the model or the stories can invalidate the page; the gate regenerates the Lean's output and fails until the page agrees again. A new or changed theorem statement fails the gate until it has its own check.

## Choices the Lean does not make

**The four checks.** `Checks` holds four functions: whether a string is a well-formed identifier, whether an OOBI address is an HTTP URL, whether a signature is well formed, and whether it verifies with a key over some bytes. The page makes each one a table: a value passes exactly when the table lists it. The tables of each story are in the parameters drawer of the page. The Lean's output is computed over the same tables, and over empty ones.

**Time.** The model counts ticks and gives them no length and the limits no default. The stories say five minutes for the scan and one hour for the answer, so the page plays one tick as one minute, with limits of 5 and 60. The story about timeouts passes an answer limit of 2 on the command line, as the story allows.

**The tracker limit.** `Parameters.trackerLimit` is a positive number of ticks, with no default. The design leaves its value to the library; whether the tracker client's 15 seconds is that value is open ([issue 52](https://github.com/lambdasistemi/cip45-cli/issues/52)). Any value shorter than the page's tick of one minute, as 15 seconds would be, is less than one tick, and the model's limit is a whole number of ticks, so every story passes a tracker limit of one tick: the limit has passed at the first tick. Two branches of the story "The link or the network fails" pass three ticks instead, as a caller of the library may, so that the clock can be seen counting while announcing. If the value were 15 seconds, a page with a tick of one second would play 15, but its scan and answer limits would then be 300 and 3600 ticks.

**The trace corpus's limits.** The Lean program that produces the corpus crosses every state with every event under limits of 3 for the trackers, 4 for the scan and 5 for the answer, all different, so that a transcription that confuses one limit with another disagrees with the Lean. It also runs every limit at 1 and every limit at 2^53 − 1.

**Values.** Identifiers, OOBI addresses, keys, signatures, wallet addresses and the reports of what failed are made-up strings. Nothing in the model inspects them except through the four checks; a report is carried into the outcome as it arrives.

**Who sends each event.** The model's events carry no sender. The page assigns them from the stories: the calling program starts the run, the trackers answer or the tracker client reports that none did, the phone connects and answers, cip45-cli itself proceeds and finishes closing, the clock ticks, the network breaks the link and reports what failed, you press Ctrl-C. The model's docstring on `step` says that answers arrive on the accepted wallet's link; the page tags those events that way, and that tag is the only part of the cast read off the Lean.

**Parameters the step never reads.** `Parameters.seed` is a function and `Parameters.trackers` a list; `step` reads neither. The page carries the trackers and leaves the seed out; the Lean program that produces the corpus fixes the seed to zeros.

**When a step shows a theorem.** A theorem is proved for every step; nothing in the Lean says which step illustrates it. The page lights a theorem on a step when the theorem's hypotheses hold there and its event is the step's own event. The theorems about whole runs light only on runs that started from Starting: `trackerWaitBounded` lights on every step of a run that has announced, and `announcingEndsWithinLimit` on every event accepted while announcing. `refusedPairs` is about every pair, so it is checked on every step. Every story step pins the exact list it shows, and every theorem is shown by at least one story step.

**Statements over every event or every outcome.** Where a theorem says "for every event" or "for every outcome", the page checks one event or outcome of each constructor, plus the step's own. Where it says "whatever failure the event reports", the page checks the step's own report.

**Every schedule of driving events.** `everyRunEnds` quantifies over every schedule. Revision 2 lets a tick drive Announcing, so a driving schedule chooses there between a tick, a tracker answering and none answering. The page follows all three from every reachable state and checks the bound, the tracker, scan and answer limits plus five events. "None answering" carries a report; the page follows it with one report, because `step` takes the same arm whatever the report says. It does so when the bound is at most 20000 events; past that the theorem is not shown on that step.

**How the lamps are grouped.** Each theorem's docstring starts by naming the guarantee it belongs to, sometimes two. The page groups the theorems by the first one named, which gives fourteen lamps; revision 2 adds "The wait for the trackers is bounded". The gate reads the docstrings and fails when a theorem sits under another lamp. It counts as guarantees exactly the theorems whose docstring names a decision of the design page first, and fails on any other theorem outside the proof helpers section.

**Parameters fixed for the run.** The docstring on `step` says parameters and checks are fixed for the entire run. A story branch that needs other parameters, for example another text to sign, no expected key, or a longer tracker limit, is therefore a new run from Starting, drawn as a branch from the first node.

## What revision 2 settled

**The error code is kept.** The stories say the outcomes "declined" and "wallet timed out" come with Veridian's error code and text. The first model kept only the text. Revision 2 gives `Outcome.declined`, `Outcome.walletCouldNotSign` and `Outcome.walletTimedOut` a code and a text, and `walletErrorDataKept` states that both are exactly what the accepted wallet answered. The story clauses are tied to that theorem.

**Verification without a key is the chain's.** The signing story used to say the signature verifies with the identifier's current key, while the model verifies only with the key the calling program passes. The story now says what the model does: cip45-cli checks the shape always, verifies only with a passed key, and leaves the check against the current key to the chain when none is passed. The page plays the signing story's run with no key passed as a branch of that story, ending in "signature received".

**Two names, two fields.** The first model called both the calling program's name and the name of the wallet in "wrong wallet" `declaredName`. Revision 2 names them `Parameters.callerName` and `Outcome.wrongWallet`'s `walletName`. The page calls the first "the calling program's name" and shows the second in the outcome.

**Time spent announcing counts.** The first model refused a tick while announcing, so the wait for the trackers was bounded only by the trackers answering or failing. Revision 2 counts ticks there, and reaching `Parameters.trackerLimit` ends the run with "tracker unreachable", carrying that limit.

## Where a story and the Lean disagree

**"No signature field".** The wrong-signature story says the outcome "malformed signature" has no signature field. The model's `Outcome.malformedSignature` keeps what was received, in a field named `received`. Field names belong to the JSON encoding, which the model does not specify, so the promise is the encoding's.

**Exit statuses.** The stories give exit status 0 for success and non-zero for the rest. The model has the eight groups of `Outcome.group` and no numbers.

**"At any point, Ctrl-C ends the run" with the outcome "interrupted".** True before an outcome is decided. While the link is closing, Ctrl-C ends the run with the outcome already decided, as the second bullet of the same story says. Once the run has ended, Ctrl-C is accepted and changes nothing.

## Clauses with no counterpart in the Lean

These story clauses are recorded as omissions, each with the source that decides it instead:

- the QR code, its appearance, its removal at the scan limit, and a new one for every run: the model has no display, and the seed that would make each run's code new is never read;
- Veridian's history of connections;
- that no tap precedes the request: `proceed` has no sender in the model;
- that the identifier and the text arrive on the command line and on standard input: the model receives the request already built;
- that a well-formed signature means Ed25519 in KERI text form: the check is abstract;
- that Veridian signs with the identifier's current key: the signing happens on the phone, and the model knows no key state; it guarantees only that the request it sends carries the exact bytes of the text;
- that verification with the passed key is real verification: `Checks.verifies` is abstract, decided on the page by each branch's own table;
- that the chain checks a signature printed without verification, that the Cardano script of the Veridian-bound wallet refuses one that does not verify, and that a transaction builder catches it without losing collateral: the chain is outside the model, which prints any signature its shape check accepts as "signature received" when no key is passed;
- that cip45-cli never fetches a key itself, and contacts no OOBI address and no agent to find one: the model has no event that could, so the clause holds without being stated;
- opening Veridian's connect screen and choosing the identifier there: `Event.walletConnects` carries a wallet and the calls it offers, and the model has no identifier choice; only the scan is tied to the connect arm;
- the value of the tracker limit: the design gives it to the library, see "The tracker limit" above;
- what a report of failure says: `Event.noTrackerAnswered` and `Event.linkBroken` carry a string, and the docstrings of `noTrackerEndsRun` and `brokenLinkEndsRun` leave its wording to the tracker client and to the transport.

Two clauses invite a tie the model does not support, and are recorded as omissions for that reason: "the QR code appears" looks like the scan wait starting (the pages do not agree on when the QR code appears, [issue 59](https://github.com/lambdasistemi/cip45-cli/issues/59)), and "without any further tap" looks like the arm that sends the request. Tying them would attribute to the model what only the stories say.

Two clauses of revision 2 say a little more than the model, and are tied only to what it does state:

- "each says what failed": when the tracker limit passes, what the outcome carries is the limit, a number of ticks, not which tracker failed; when no tracker answers or the link breaks, it is the report the event carried, whatever that report says;
- "When none of the trackers answers within the tracker limit": the model ends the run at the tick that reaches the limit, and also, at any earlier point, when the tracker client reports that none answered. The page plays both, and ties the clause to `trackerLimitHonoured`, `announcingEndsWithinLimit`, `trackerWaitBounded` and `noTrackerEndsRun`.

## Behaviour the Lean allows that a reader may not expect

The page plays each of these exactly as the model allows them.

- An ended run accepts every event and observes nothing. A phone that scans a finished run's code sees no refusal; in practice the program is gone.
- The tracker limit is one limit on the whole time spent announcing. The design describes the tracker client's 15 seconds as the time after which a tracker that connected and never answered counts as not answered; the model does not say whether its limit is that per-tracker wait or the wait for all of them ([issue 52](https://github.com/lambdasistemi/cip45-cli/issues/52)), and the page plays it as the model states it, a limit on Announcing.
- A report that no tracker answered ends the run at once, whatever the tracker clock shows; the page plays it before any tick.
- A tracker answering late, after some ticks while announcing, starts the scan wait at zero: the time spent on the trackers does not count against the scan limit. The page plays this as a branch of the story "The link or the network fails".
- Any string is a report of what failed, an empty one included.
- The link breaking while it is closing ends the run with the decided outcome, not "link broken". The page plays this as a branch of the story "Stop it myself".
- A phone reconnecting from the held address is acknowledged even under another name. The model's comment cites the connect handler of cardano-peer-connect 1.2.18 for this.
- A link-broken signal before any wallet has connected is refused, and the scan wait goes on.

## Questions asked

None. Every point above was decidable from the model, the stories or an explicit outside source, and every choice can be undone without changing the model.
