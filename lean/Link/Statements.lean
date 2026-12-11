import Link.Machine

namespace Link

/-- Each entry records the state just before its event and the actual effect.
An out-of-state event produces no observation and leaves the run in place. -/
structure Entry where
  before : State
  event : Event
  observation : Observation
  deriving DecidableEq

inductive Trace (p : Parameters) (c : Checks) (initial : State) : List Entry → State → Prop where
  | empty : Trace p c initial [] initial
  | accepted : Trace p c initial h s → step p c s e = .ok (t, obs) →
      Trace p c initial (h ++ [⟨s, e, obs⟩]) t
  | refused : Trace p c initial h s → step p c s e = .error reason →
      Trace p c initial (h ++ [⟨s, e, .none⟩]) s

abbrev Run (p : Parameters) (c : Checks) := Trace p c .starting
def Reachable (p : Parameters) (c : Checks) (s : State) := ∃ h, Run p c h s

def driving : State → Event → Prop
  | .starting, .start | .announcing, .trackerAnswered | .announcing, .noTrackerAnswered
  | .waitingForScan _, .tick | .waitingForAnswer .., .tick | .connected .., .proceed
  | .closing .., .closed => True
  | _, _ => False

/-- After termination the driving schedule has no further obligations. -/
def drive (p : Parameters) (c : Checks) (choose : Nat → State → Event)
    (s : State) : Nat → State
  | 0 => s
  | n + 1 =>
    let current := drive p c choose s n
    match step p c current (choose n current) with
    | .ok (next, _) => next
    | .error _ => current

def printed (h : List Entry) := h.filterMap fun row =>
  match row.observation with
  | .printed o => some o
  | _ => none

def sent (h : List Entry) := h.filterMap fun row =>
  match row.observation with
  | .sent _ r => some r
  | _ => none

def holds (w : Wallet) : State → Prop
  | .connected a _ | .waitingForAnswer a _ | .closing a _ => a = w
  | _ => False

def answered (h : List Entry) (w : Wallet) (event : Event) :=
  ∃ elapsed, (⟨.waitingForAnswer w elapsed, event, .none⟩ : Entry) ∈ h

def acceptedWallet (h : List Entry) (w : Wallet) :=
  ∃ row ∈ h, ∃ name address, row.observation = .declared w name address

variable {p : Parameters} {c : Checks} {h : List Entry} {s : State} {o : Outcome}
  {w : Wallet} {calls : List Call} {n : Nat}

/-- One JSON object for every outcome. Given a run, when it reaches Ended,
then it has printed its sole outcome once and all later events leave it there silently. -/
theorem exactlyOneOutcome (run : Run p c h (.ended o)) :
    printed h = [o] ∧ ∀ e, step p c (.ended o) e = .ok (.ended o, .none) := by sorry

/-- Both waits are bounded by command-line parameters. Given a reachable live state,
when any driving schedule continues, then it ends within the two limits plus five events. -/
theorem everyRunEnds (reachable : Reachable p c s) (live : ∀ result, s ≠ .ended result)
    (choose : Nat → State → Event)
    (schedule : ∀ i st, drive p c choose s i = st → (∀ result, st ≠ .ended result) →
      driving st (choose i st)) :
    ∃ i ≤ p.scanLimit.val + p.answerLimit.val + 5, ∃ result, drive p c choose s i = .ended result := by sorry

/-- Both waits are bounded by command-line parameters. Given one scan tick left,
when tick arrives, then the run ends and prints scan timed out. -/
theorem scanLimitHonoured (lastTick : n + 1 = p.scanLimit.val) :
    step p c (.waitingForScan n) .tick =
      .ok (.ended (.scanTimedOut p.scanLimit.val), .printed (.scanTimedOut p.scanLimit.val)) := by sorry

/-- Both waits are bounded by command-line parameters. Given one answer tick left,
when tick then closed arrive, then the timeout is decided and printed. -/
theorem answerLimitHonoured (lastTick : n + 1 = p.answerLimit.val) :
    let result := Outcome.answerTimedOut p.answerLimit.val
    step p c (.waitingForAnswer w n) .tick = .ok (.closing w result, .none) ∧
    step p c (.closing w result) .closed = .ok (.ended result, .printed result) := by sorry

/-- One scan carries one request. Given any run, when its sends are counted,
then it sent nothing or exactly the request supplied in its parameters. -/
theorem oneRequestPerRun (run : Run p c h s) : sent h = [] ∨ sent h = [p.request] := by sorry

/-- The first wallet that connects is served. Given wallet A is held, when another
address B connects, then B observes refusal and the run keeps A unchanged. -/
theorem firstWalletServed (held : holds w s) (other : Wallet) (distinct : other.address ≠ w.address) :
    step p c s (.walletConnects other calls) = .ok (s, .walletRefused other) := by sorry

/-- One JSON object for every outcome. Given a connected wallet missing the call,
when the program proceeds, then it sends nothing and closes with wrong wallet. -/
theorem missingCall (missing : p.request.call ∉ calls) :
    let result := Outcome.wrongWallet w.name
    step p c (.connected w calls) .proceed = .ok (.closing w result, .none) ∧
    step p c (.closing w result) .closed = .ok (.ended result, .printed result) := by sorry

/-- One JSON object for every outcome. Given an ended run, when its group is success,
then the accepted wallet answered the matching request with the returned data. -/
theorem successOnlyWithResult (run : Run p c h (.ended o)) (success : o.group = .success) :
    ∃ wallet, acceptedWallet h wallet ∧
      ((∃ i url, p.request = .identifier ∧ o = .identifierReceived i url ∧
          c.wellFormedIdentifier i = true ∧ c.isHttpUrl url = true ∧ answered h wallet (.answerIdentifier i url)) ∨
       (∃ i text sig, p.request = .signature i text ∧ o = .signatureReceived sig ∧
          answered h wallet (.answerSignature sig))) := by sorry

/-- What is checked before a signature is printed; Exit status groups for the failures of a signature request.
Given a signature result, when its history is examined, then its shape passed
and every supplied expected key verified over the exact request bytes. -/
theorem signatureChecked {sig} (run : Run p c h (.ended (.signatureReceived sig))) :
    ∃ i text wallet, p.request = .signature i text ∧ answered h wallet (.answerSignature sig) ∧
      c.wellFormedSignature sig = true ∧ ∀ k, p.expectedKey = some k → c.verifies k text sig = true := by sorry

/-- What is checked before a signature is printed; Exit status groups for the failures of a signature request.
Given a signature request, when a malformed signature arrives, then it closes as unusable. -/
theorem malformedSignature {i text sig} (request : p.request = .signature i text)
    (malformed : c.wellFormedSignature sig = false) :
    step p c (.waitingForAnswer w n) (.answerSignature sig) = .ok (.closing w (.malformedSignature sig), .none) ∧
    (Outcome.malformedSignature sig).group = .unusableSignature := by sorry

/-- What is checked before a signature is printed; Exit status groups for the failures of a signature request.
Given a request with an expected key, when a well-formed signature fails verification,
then it closes with signature does not verify in the unusable signature group. -/
theorem signatureDoesNotVerify {i text sig k} (request : p.request = .signature i text)
    (key : p.expectedKey = some k) (shape : c.wellFormedSignature sig = true)
    (fails : c.verifies k text sig = false) :
    step p c (.waitingForAnswer w n) (.answerSignature sig) = .ok (.closing w (.signatureDoesNotVerify k), .none) ∧
    (Outcome.signatureDoesNotVerify k).group = .unusableSignature := by sorry

/-- One scan carries one request. Given an identifier or signature request, when it ends,
then its outcome cannot be a result (or signature check failure) of the other request. -/
theorem outcomesMatchRequest (run : Run p c h (.ended o)) :
    (p.request = .identifier → ∀ value, o ≠ .signatureReceived value ∧
      o ≠ .malformedSignature value ∧ o ≠ .signatureDoesNotVerify value) ∧
    (∀ i text, p.request = .signature i text → ∀ value url, o ≠ .identifierReceived value url) := by sorry

/-- One JSON object for every outcome; Exit status groups for the failures of a signature request.
Given a pending request, when error 2, 3 or 1 arrives, then its specific outcome and group follow. -/
theorem walletErrorsToldApart (text : String) :
    let reports := fun code result group =>
      step p c (.waitingForAnswer w n) (.answerError (some code) text) = .ok (.closing w result, .none) ∧
      result.group = group
    reports 2 (.declined text) .refusedOrDeclined ∧ reports 3 (.walletTimedOut text) .timedOut ∧
      reports 1 (.walletCouldNotSign text) .refusedOrDeclined := by sorry

/-- The text to sign comes on standard input. Given empty or invalid UTF-8 bytes,
when start is processed, then it ends with bad usage, and no continuation visits the network. -/
theorem badTextNeverReachesNetwork {i text} (request : p.request = .signature i text)
    (bad : text.isEmpty = true ∨ String.fromUTF8? text = none) :
    let result := Outcome.badUsage (!p.argumentsValid) true
    step p c .starting .start = .ok (.ended result, .printed result) ∧
    ∀ history t, Trace p c (.ended result) history t →
      t = .ended result ∧ ∀ row ∈ history, row.before = .ended result := by sorry

/-- An answer the program cannot read. Given an identifier request, when the
identifier or OOBI fails its check, then only unexpected answer, grouped wrong wallet, is decided. -/
theorem unreadableIdentifier {i url} (request : p.request = .identifier)
    (bad : c.wellFormedIdentifier i = false ∨ c.isHttpUrl url = false) :
    let result := Outcome.unexpectedAnswer (.identifier i url)
    step p c (.waitingForAnswer w n) (.answerIdentifier i url) = .ok (.closing w result, .none) ∧
    result.group = .wrongWallet := by sorry

/-- An answer the program cannot read. Given a pending request, when the error has no code
or an unrecognised code, then unexpected answer is decided, in the wrong wallet group. -/
theorem unreadableError {code text} (unknown : code ≠ some 1 ∧ code ≠ some 2 ∧ code ≠ some 3) :
    let result := Outcome.unexpectedAnswer (.error code text)
    step p c (.waitingForAnswer w n) (.answerError code text) = .ok (.closing w result, .none) ∧
    result.group = .wrongWallet := by sorry

def beforeDecision : State → Option BeforeDecision
  | .starting => some .starting
  | .announcing => some .announcing
  | .waitingForScan _ => some .waitingForScan
  | .connected .. => some .connected
  | .waitingForAnswer .. => some .waitingForAnswer
  | _ => none

/-- Both waits are bounded by command-line parameters. Given a reachable undecided state,
when interrupted, then an open link closes first, and every case ends interrupted. -/
theorem interruptEndsRun {phase} (reachable : Reachable p c s) (live : beforeDecision s = some phase) :
    let result := Outcome.interrupted phase
    let final : Result := Except.ok (.ended result, .printed result)
    match s with
    | .connected w _ | .waitingForAnswer w _ =>
      step p c s .interrupt = .ok (.closing w result, .none) ∧ step p c (.closing w result) .closed = final
    | _ => step p c s .interrupt = final := by sorry

/-- Once the result is in, it is kept. Given a decided outcome, when Ctrl-C arrives
or the link breaks during closing, then the run ends and prints that same outcome. -/
theorem decidedOutcomeKept {e} (early : e = Event.interrupt ∨ e = .linkBroken) :
    step p c (.closing w o) e = .ok (.ended o, .printed o) := by sorry

/-- One scan carries one request. Given a trace that reached Connected, when it first
enters Ended except for link broken, then the preceding state was Closing with the same wallet
and the outcome to print. -/
theorem openLinkClosedBeforeResult {e obs} (run : Run p c h s)
    (connected : ∃ calls, s = .connected w calls ∨ ∃ row ∈ h, row.before = .connected w calls)
    (firstEnd : ∀ result, s ≠ .ended result) (ends : step p c s e = .ok (.ended o, obs))
    (intact : o ≠ .linkBroken) : s = .closing w o := by sorry

/-- The name shown on the approval screen. Given any declared name or none,
when a wallet connects at scan time, then it receives the chosen name and the fixed address. -/
theorem approvalScreenDeclaration :
    step p c (.waitingForScan n) (.walletConnects w calls) =
      .ok (.connected w calls, .declared w (p.declaredName.getD "cip45-cli")
        "https://github.com/lambdasistemi/cip45-cli") := by sorry

/-- The trackers the program announces on. Given a run, when it first ends with tracker unreachable,
then no tracker answered in Announcing and no wallet was ever connected. -/
theorem trackerUnreachableOnlyIfNoneAnswered {e obs} (run : Run p c h s)
    (firstEnd : ∀ result, s ≠ .ended result)
    (ends : step p c s e = .ok (.ended .trackerUnreachable, obs)) :
    s = .announcing ∧ e = .noTrackerAnswered ∧ ∀ wallet, ¬ acceptedWallet h wallet := by sorry

/-- One JSON object for every outcome; Exit status groups for the failures of a signature request.
Given the outcome mapping, when all outcomes are classified, then
only the two results succeed, and all eight distinct groups occur. -/
theorem exitGroupsDistinctAndComplete :
    (∀ result : Outcome, result.group = .success ↔
      (∃ i url, result = .identifierReceived i url) ∨ ∃ sig, result = .signatureReceived sig) ∧
    let groups : List Group := [.success, .refusedOrDeclined, .timedOut, .linkOrNetworkFailure,
      .wrongWallet, .unusableSignature, .interrupted, .badUsage]
    groups.Nodup ∧ ∀ g, g ∈ groups ∧ ∃ result : Outcome, result.group = g := by sorry

/-- Identifier requests need no text. Signature requests need valid UTF-8 bytes. -/
def requestTextValid : Request → Bool
  | .identifier => true
  | .signature _ text => validText text

/-- The text to sign comes on standard input. Given valid arguments and request text, when the
run starts, then it announces. -/
theorem validStartAnnounces (args : p.argumentsValid = true)
    (text : requestTextValid p.request = true) :
    step p c .starting .start = .ok (.announcing, .none) := by sorry

/-- The text to sign comes on standard input. Given invalid arguments, when the run starts, then
it prints bad usage and records whether the text was invalid. -/
theorem invalidArgumentsEndRun (args : p.argumentsValid = false) :
    let result := Outcome.badUsage true (!requestTextValid p.request)
    step p c .starting .start = .ok (.ended result, .printed result) := by sorry

/-- The trackers the program announces on. Given an announcement, when a tracker answers, then
the scan wait starts at zero. -/
theorem trackerAnswerStartsScan :
    step p c .announcing .trackerAnswered = .ok (.waitingForScan 0, .none) := by sorry

/-- The trackers the program announces on. Given an announcement, when no tracker answers, then
the run ends and prints tracker unreachable. -/
theorem noTrackerEndsRun :
    step p c .announcing .noTrackerAnswered =
      .ok (.ended .trackerUnreachable, .printed .trackerUnreachable) := by sorry

/-- Both waits are bounded by command-line parameters. Given a scan wait, when the next tick is
below the scan limit, then the scan clock advances by one. -/
theorem scanTickBelowLimit (below : n + 1 < p.scanLimit.val) :
    step p c (.waitingForScan n) .tick = .ok (.waitingForScan (n + 1), .none) := by sorry

/-- One scan carries one request. Given a wallet offering the requested call, when the run
proceeds, then it sends that request and starts the answer clock at zero. -/
theorem offeredCallSendsRequest (offered : p.request.call ∈ calls) :
    step p c (.connected w calls) .proceed =
      .ok (.waitingForAnswer w 0, .sent w p.request) := by sorry

/-- Both waits are bounded by command-line parameters. Given an answer wait, when the next tick
is below the answer limit, then the same wallet waits one tick longer. -/
theorem answerTickBelowLimit (below : n + 1 < p.answerLimit.val) :
    step p c (.waitingForAnswer w n) .tick =
      .ok (.waitingForAnswer w (n + 1), .none) := by sorry

/-- An answer the program cannot read. Given an identifier request, when the identifier and OOBI
pass their checks, then closing keeps both as the result. -/
theorem identifierAccepted {i url} (request : p.request = .identifier)
    (identifier : c.wellFormedIdentifier i = true) (oobi : c.isHttpUrl url = true) :
    step p c (.waitingForAnswer w n) (.answerIdentifier i url) =
      .ok (.closing w (.identifierReceived i url), .none) := by sorry

/-- What is checked before a signature is printed. Given a signature request, when the signature
is well formed and verifies with any supplied key, then closing keeps it as the result. -/
theorem signatureAccepted {i text sig} (request : p.request = .signature i text)
    (shape : c.wellFormedSignature sig = true)
    (verified : ∀ k, p.expectedKey = some k → c.verifies k text sig = true) :
    step p c (.waitingForAnswer w n) (.answerSignature sig) =
      .ok (.closing w (.signatureReceived sig), .none) := by sorry

/-- One JSON object for every outcome. Given a connected wallet, when the link breaks before a
decision, then the run ends and prints link broken. -/
theorem brokenLinkEndsRun :
    let final : Result := .ok (.ended .linkBroken, .printed .linkBroken)
    step p c (.connected w calls) .linkBroken = final ∧
    step p c (.waitingForAnswer w n) .linkBroken = final := by sorry

/-- Once the result is in, it is kept. Given a decided outcome, when the link finishes closing,
then the run ends and prints that outcome. -/
theorem closedPrintsOutcome :
    step p c (.closing w o) .closed = .ok (.ended o, .printed o) := by sorry

/-- The transition table specifies a reason for each refused input. A connect
while a wallet is held is handled by the link, regardless of the address. -/
def refusalFor (state : State) (event : Event) : Option Refusal :=
  match state, event with
  | .ended _, _
  | .starting, .start | .announcing, .trackerAnswered | .announcing, .noTrackerAnswered
  | .waitingForScan _, .tick | .waitingForScan _, .walletConnects ..
  | .connected .., .proceed | .connected .., .walletConnects .. | .connected .., .linkBroken
  | .waitingForAnswer .., .tick | .waitingForAnswer .., .walletConnects ..
  | .waitingForAnswer .., .linkBroken | .waitingForAnswer .., .answerError ..
  | .closing .., .closed | .closing .., .linkBroken | .closing .., .walletConnects ..
  | _, .interrupt
  | .waitingForAnswer .., .answerIdentifier ..
  | .waitingForAnswer .., .answerSignature .. => none
  | _, _ => some (.eventOutsideState state event)

/-- One scan carries one request. Given a state and event, when the transition table lists a
refusal, then the step returns exactly that refusal, and conversely. -/
theorem refusedPairs (e : Event) (reason : Refusal) :
    step p c s e = .error reason ↔ refusalFor s e = some reason := by sorry

/-- Exit status groups for the failures of a signature request. Given an outcome, when selecting
its exit status group, then its kind determines the group in the lifecycle table. -/
theorem outcomeGroupTable (result : Outcome) :
    result.group = match result with
      | .identifierReceived .. | .signatureReceived _ => .success
      | .declined _ | .walletCouldNotSign _ => .refusedOrDeclined
      | .walletTimedOut _ | .scanTimedOut _ | .answerTimedOut _ => .timedOut
      | .trackerUnreachable | .linkBroken => .linkOrNetworkFailure
      | .wrongWallet _ | .unexpectedAnswer _ => .wrongWallet
      | .malformedSignature _ | .signatureDoesNotVerify _ => .unusableSignature
      | .interrupted _ => .interrupted
      | .badUsage .. => .badUsage := by sorry

/-- One JSON object for every outcome. Given an outcome, when printing its JSON name, then its
kind determines the exact name in the lifecycle table. -/
theorem outcomeNameTable (result : Outcome) :
    result.name = match result with
      | .identifierReceived .. => "identifier received"
      | .signatureReceived _ => "signature received"
      | .declined _ => "declined"
      | .walletCouldNotSign _ => "wallet could not sign"
      | .walletTimedOut _ => "wallet timed out"
      | .scanTimedOut _ => "scan timed out"
      | .answerTimedOut _ => "answer timed out"
      | .trackerUnreachable => "tracker unreachable"
      | .linkBroken => "link broken"
      | .wrongWallet _ => "wrong wallet"
      | .unexpectedAnswer _ => "unexpected answer"
      | .malformedSignature _ => "malformed signature"
      | .signatureDoesNotVerify _ => "signature does not verify"
      | .interrupted _ => "interrupted"
      | .badUsage .. => "bad usage" := by sorry

/-- One JSON object for every outcome. Given two outcomes, when comparing their JSON names, then
the names agree exactly when the outcome kinds agree. -/
theorem outcomeNamesDistinguishCases (a b : Outcome) :
    a.name = b.name ↔ a.ctorIdx = b.ctorIdx := by sorry

/-- A repeat connection from the held address is the same wallet. Given a held wallet, when its
address connects again, then the peer sees an acknowledgement and the state stays the same. -/
theorem repeatConnectionAcknowledged (held : holds w s) (peer : Wallet)
    (same : peer.address = w.address) :
    step p c s (.walletConnects peer calls) = .ok (s, .alreadyConnected peer) := by sorry

/-- An answer of the wrong kind ends the wait. Given a pending request, when the wallet replies
with the other kind of result, then the wait ends immediately and closing keeps the reply as an
unexpected answer. -/
theorem wrongKindAnswerCloses {i text value url sig} :
    (p.request = .signature i text →
      step p c (.waitingForAnswer w n) (.answerIdentifier value url) =
        .ok (.closing w (.unexpectedAnswer (.identifier value url)), .none)) ∧
    (p.request = .identifier →
      step p c (.waitingForAnswer w n) (.answerSignature sig) =
        .ok (.closing w (.unexpectedAnswer (.signature sig)), .none)) := by sorry

/-- The text to sign comes on standard input. Given the input bytes, when checking signature
text, then it is valid exactly when it is nonempty and decodes as UTF-8. -/
theorem validTextIff (text : ByteArray) :
    validText text = true ↔ text.isEmpty = false ∧ String.fromUTF8? text ≠ none := by sorry

/-- One scan carries one request. Given either kind of request, when checking the wallet's
offered calls, then the required call is the one named by that request. -/
theorem requestCallMatchesKind (i : Identifier) (text : ByteArray) :
    Request.identifier.call = .identifier ∧ (Request.signature i text).call = .signature := by sorry

/-- The first wallet that connects is served. Given a reachable state holding a wallet,
when the run continues, then it still holds that wallet unless the run has ended. -/
theorem heldWalletPreserved {initial : State} (reachable : Reachable p c initial)
    (held : holds w initial) (later : Trace p c initial h s) :
    holds w s ∨ ∃ result, s = .ended result := by sorry

/-- Both waits are bounded by command-line parameters. Given a reachable state, when the run
is waiting for a scan or an answer, then its elapsed time is below the corresponding limit. -/
theorem elapsedBelowLimits (reachable : Reachable p c s) :
    match s with
    | .waitingForScan elapsed => elapsed < p.scanLimit.val
    | .waitingForAnswer _ elapsed => elapsed < p.answerLimit.val
    | _ => True := by sorry

end Link
