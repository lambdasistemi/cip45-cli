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
  expectedKey : Option Key
  declaredName : Option String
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

inductive Outcome where
  | identifierReceived (identifier oobi : String)
  | signatureReceived (signature : Signature)
  | declined (text : String)
  | walletCouldNotSign (text : String)
  | walletTimedOut (text : String)
  | scanTimedOut (limit : Nat)
  | answerTimedOut (limit : Nat)
  | trackerUnreachable
  | linkBroken
  | wrongWallet (declaredName : String)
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
  | .declined _ | .walletCouldNotSign _ => .refusedOrDeclined
  | .scanTimedOut _ | .answerTimedOut _ | .walletTimedOut _ => .timedOut
  | .trackerUnreachable | .linkBroken => .linkOrNetworkFailure
  | .wrongWallet _ | .unexpectedAnswer _ => .wrongWallet
  | .malformedSignature _ | .signatureDoesNotVerify _ => .unusableSignature
  | .interrupted _ => .interrupted
  | .badUsage .. => .badUsage

def Outcome.name : Outcome → String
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
  | .badUsage .. => "bad usage"

inductive State where
  | starting | announcing
  | waitingForScan (elapsed : Nat)
  | connected (wallet : Wallet) (offeredCalls : List Call)
  | waitingForAnswer (wallet : Wallet) (elapsed : Nat)
  | closing (wallet : Wallet) (outcome : Outcome)
  | ended (outcome : Outcome)
  deriving DecidableEq

inductive Event where
  | start | trackerAnswered | noTrackerAnswered
  | walletConnects (wallet : Wallet) (offeredCalls : List Call)
  | proceed | tick
  | answerIdentifier (identifier oobi : String)
  | answerSignature (signature : Signature)
  | answerError (code : Option Int) (text : String)
  | linkBroken | closed | interrupt
  deriving DecidableEq

inductive Observation where
  | none
  | declared (wallet : Wallet) (name address : String)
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
  | some 1 => .walletCouldNotSign text
  | some 2 => .declined text
  | some 3 => .walletTimedOut text
  | other => .unexpectedAnswer (.error other text)

/-- Parameters and checks are fixed for the entire run. Answer events arrive
on the accepted wallet's link. A wallet refusal is visible to that peer. -/
def step (p : Parameters) (c : Checks) (state : State) (event : Event) : Result :=
  match state, event with
  | .ended o, _ => move (.ended o)
  | .starting, .start =>
    let invalidText := match p.request with
      | .identifier => false
      | .signature _ text => !validText text
    if !p.argumentsValid || invalidText then finish (.badUsage (!p.argumentsValid) invalidText)
    else move .announcing
  | .announcing, .noTrackerAnswered => finish .trackerUnreachable
  | .announcing, .trackerAnswered => move (.waitingForScan 0)
  | .waitingForScan n, .tick =>
    if n + 1 ≥ p.scanLimit.val then finish (.scanTimedOut p.scanLimit.val)
    else move (.waitingForScan (n + 1))
  | .waitingForScan _, .walletConnects w calls =>
    move (.connected w calls)
      (.declared w (p.declaredName.getD "cip45-cli") "https://github.com/lambdasistemi/cip45-cli")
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
  | .connected .., .linkBroken | .waitingForAnswer .., .linkBroken => finish .linkBroken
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
  | .closing _ o, .closed | .closing _ o, .interrupt | .closing _ o, .linkBroken => finish o
  | .starting, .interrupt => finish (.interrupted .starting)
  | .announcing, .interrupt => finish (.interrupted .announcing)
  | .waitingForScan _, .interrupt => finish (.interrupted .waitingForScan)
  | .connected w _, .interrupt => move (.closing w (.interrupted .connected))
  | .waitingForAnswer w _, .interrupt => move (.closing w (.interrupted .waitingForAnswer))
  | _, _ => .error (.eventOutsideState state event)

end Link
