import Std

namespace Link

structure Wallet where
  address : String
  name : String
  deriving DecidableEq
abbrev Identifier := String
abbrev Signature := String
abbrev Key := String

inductive Call where
  | identifier | signature
  deriving DecidableEq

inductive Request where
  | identifier
  | signature (identifier : Identifier) (text : ByteArray)
  deriving DecidableEq

def Request.call : Request → Call
  | .identifier => .identifier
  | .signature .. => .signature

def validText (text : ByteArray) : Bool :=
  !text.isEmpty && (String.fromUTF8? text).isSome

structure Parameters where
  request : Request
  argumentsValid : Bool
  scanLimit : { n : Nat // 0 < n }
  answerLimit : { n : Nat // 0 < n }
  trackerLimit : { n : Nat // 0 < n }
  expectedKey : Option Key
  callerName : Option String
  trackers : List String
  seed : Fin 32 → UInt8

structure Checks where
  wellFormedIdentifier : Identifier → Bool
  isHttpUrl : String → Bool
  wellFormedSignature : Signature → Bool
  verifies : Key → ByteArray → Signature → Bool

inductive BeforeDecision where
  | starting | announcing | waitingForScan | connected | waitingForAnswer
  deriving DecidableEq

inductive UnexpectedAnswer where
  | identifier (value oobi : String)
  | signature (value : Signature)
  | error (code : Option Int) (text : String)
  deriving DecidableEq

inductive TrackerFailure where
  | failed (description : String)
  | limitReached (limit : Nat)
  deriving DecidableEq

inductive Outcome where
  | identifierReceived (identifier oobi : String)
  | signatureReceived (signature : Signature)
  | declined (code : Int) (text : String)
  | walletCouldNotSign (code : Int) (text : String)
  | walletTimedOut (code : Int) (text : String)
  | scanTimedOut (limit : Nat)
  | answerTimedOut (limit : Nat)
  | trackerUnreachable (failure : TrackerFailure)
  | linkBroken (failure : String)
  | wrongWallet (walletName : String)
  | unexpectedAnswer (answer : UnexpectedAnswer)
  | malformedSignature (received : String)
  | signatureDoesNotVerify (key : Key)
  | interrupted (during : BeforeDecision)
  | badUsage (invalidArguments invalidText : Bool)
  deriving DecidableEq

inductive Group where
  | success | refusedOrDeclined | timedOut | linkOrNetworkFailure
  | wrongWallet | unusableSignature | interrupted | badUsage
  deriving DecidableEq

def Outcome.group : Outcome → Group
  | .identifierReceived .. | .signatureReceived _ => .success
  | .declined .. | .walletCouldNotSign .. => .refusedOrDeclined
  | .scanTimedOut _ | .answerTimedOut _ | .walletTimedOut .. => .timedOut
  | .trackerUnreachable _ | .linkBroken _ => .linkOrNetworkFailure
  | .wrongWallet _ | .unexpectedAnswer _ => .wrongWallet
  | .malformedSignature _ | .signatureDoesNotVerify _ => .unusableSignature
  | .interrupted _ => .interrupted
  | .badUsage .. => .badUsage

def Outcome.name : Outcome → String
  | .identifierReceived .. => "identifier received"
  | .signatureReceived _ => "signature received"
  | .declined .. => "declined"
  | .walletCouldNotSign .. => "wallet could not sign"
  | .walletTimedOut .. => "wallet timed out"
  | .scanTimedOut _ => "scan timed out"
  | .answerTimedOut _ => "answer timed out"
  | .trackerUnreachable _ => "tracker unreachable"
  | .linkBroken _ => "link broken"
  | .wrongWallet _ => "wrong wallet"
  | .unexpectedAnswer _ => "unexpected answer"
  | .malformedSignature _ => "malformed signature"
  | .signatureDoesNotVerify _ => "signature does not verify"
  | .interrupted _ => "interrupted"
  | .badUsage .. => "bad usage"

inductive State where
  | starting
  | announcing (elapsed : Nat)
  | waitingForScan (elapsed : Nat)
  | connected (wallet : Wallet) (offeredCalls : List Call)
  | waitingForAnswer (wallet : Wallet) (elapsed : Nat)
  | closing (wallet : Wallet) (outcome : Outcome)
  | ended (outcome : Outcome)
  deriving DecidableEq

inductive Event where
  | start | trackerAnswered | noTrackerAnswered (failure : String)
  | walletConnects (wallet : Wallet) (offeredCalls : List Call)
  | proceed | tick
  | answerIdentifier (identifier oobi : String)
  | answerSignature (signature : Signature)
  | answerError (code : Option Int) (text : String)
  | linkBroken (failure : String) | closed | interrupt
  deriving DecidableEq

inductive Observation where
  | none
  | declared (wallet : Wallet) (callerName address : String)
  | sent (wallet : Wallet) (request : Request)
  | walletRefused (wallet : Wallet)
  | alreadyConnected (wallet : Wallet)
  | printed (outcome : Outcome)
  deriving DecidableEq

inductive Refusal where
  | eventOutsideState (state : State) (event : Event)
  deriving DecidableEq

abbrev Result := Except Refusal (State × Observation)

private def move (state : State) (observation := Observation.none) : Result :=
  .ok (state, observation)

private def finish (outcome : Outcome) : Result :=
  move (.ended outcome) (.printed outcome)

def checkSignature (checks : Checks) (expected : Option Key) (text : ByteArray)
    (signature : Signature) : Outcome :=
  if !checks.wellFormedSignature signature then .malformedSignature signature
  else match expected with
    | some key => if checks.verifies key text signature then .signatureReceived signature
                  else .signatureDoesNotVerify key
    | none => .signatureReceived signature

def walletError (code : Option Int) (text : String) : Outcome :=
  match code with
  | some 1 => .walletCouldNotSign 1 text
  | some 2 => .declined 2 text
  | some 3 => .walletTimedOut 3 text
  | other => .unexpectedAnswer (.error other text)

/-- Parameters and checks are fixed for the entire run. Answer events arrive
on the accepted wallet's link. A wallet refusal is visible to that peer. What
failed, when no tracker answers or the link breaks, is the description the
event carries; when the tracker limit passes, it is that limit. -/
def step (p : Parameters) (c : Checks) (state : State) (event : Event) : Result :=
  match state, event with
  | .ended o, _ => move (.ended o)
  | .starting, .start =>
    let invalidText := match p.request with
      | .identifier => false
      | .signature _ text => !validText text
    if !p.argumentsValid || invalidText then finish (.badUsage (!p.argumentsValid) invalidText)
    else move (.announcing 0)
  | .announcing _, .noTrackerAnswered failure => finish (.trackerUnreachable (.failed failure))
  | .announcing _, .trackerAnswered => move (.waitingForScan 0)
  | .announcing n, .tick =>
    if n + 1 ≥ p.trackerLimit.val then finish (.trackerUnreachable (.limitReached p.trackerLimit.val))
    else move (.announcing (n + 1))
  | .waitingForScan n, .tick =>
    if n + 1 ≥ p.scanLimit.val then finish (.scanTimedOut p.scanLimit.val)
    else move (.waitingForScan (n + 1))
  | .waitingForScan _, .walletConnects w calls =>
    move (.connected w calls)
      (.declared w (p.callerName.getD "cip45-cli") "https://github.com/lambdasistemi/cip45-cli")
  | .connected w calls, .proceed =>
    if p.request.call ∈ calls then move (.waitingForAnswer w 0) (.sent w p.request)
    else move (.closing w (.wrongWallet w.name))
  -- The first wallet that connects is served. The connect handler in
  -- cardano-peer-connect 1.2.18 (src/DAppPeerConnect.ts) acknowledges
  -- a repeat from the same address, even when its declared name changes.
  | .connected held _, .walletConnects w _ | .waitingForAnswer held _, .walletConnects w _
  | .closing held _, .walletConnects w _ =>
    if held.address = w.address then move state (.alreadyConnected w)
    else move state (.walletRefused w)
  | .connected .., .linkBroken failure | .waitingForAnswer .., .linkBroken failure =>
    finish (.linkBroken failure)
  | .waitingForAnswer w n, .tick =>
    if n + 1 ≥ p.answerLimit.val then move (.closing w (.answerTimedOut p.answerLimit.val))
    else move (.waitingForAnswer w (n + 1))
  | .waitingForAnswer w _, .answerIdentifier i o =>
    match p.request with
    | .identifier =>
      if c.wellFormedIdentifier i && c.isHttpUrl o then move (.closing w (.identifierReceived i o))
      else move (.closing w (.unexpectedAnswer (.identifier i o)))
    | .signature .. => move (.closing w (.unexpectedAnswer (.identifier i o)))
  | .waitingForAnswer w _, .answerSignature s =>
    match p.request with
    | .signature _ text => move (.closing w (checkSignature c p.expectedKey text s))
    | .identifier => move (.closing w (.unexpectedAnswer (.signature s)))
  | .waitingForAnswer w _, .answerError code text => move (.closing w (walletError code text))
  | .closing _ o, .closed | .closing _ o, .interrupt | .closing _ o, .linkBroken _ => finish o
  | .starting, .interrupt => finish (.interrupted .starting)
  | .announcing _, .interrupt => finish (.interrupted .announcing)
  | .waitingForScan _, .interrupt => finish (.interrupted .waitingForScan)
  | .connected w _, .interrupt => move (.closing w (.interrupted .connected))
  | .waitingForAnswer w _, .interrupt => move (.closing w (.interrupted .waitingForAnswer))
  | _, _ => .error (.eventOutsideState state event)

end Link
