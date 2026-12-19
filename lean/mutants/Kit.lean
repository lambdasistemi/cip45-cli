
namespace Link

theorem Trace.go {p : Parameters} {c : Checks} {initial s t : State} {h : List Entry} {obs : Observation}
    (e : Event) (trace : Trace p c initial h s) (accepted : step p c s e = .ok (t, obs)) :
    Trace p c initial (h ++ [⟨s, e, obs⟩]) t :=
  .accepted trace accepted

namespace Witness

def limit (n : Nat) (positive : 0 < n := by decide) : { n : Nat // 0 < n } := ⟨n, positive⟩

def params : Parameters where
  request := .identifier
  argumentsValid := true
  scanLimit := limit 1
  answerLimit := limit 1
  trackerLimit := limit 1
  expectedKey := none
  callerName := none
  trackers := []
  seed := fun _ => 0

def text : ByteArray := "a".toUTF8

def signing : Request := .signature "identifier" text

def checks : Checks where
  wellFormedIdentifier := fun _ => true
  isHttpUrl := fun _ => true
  wellFormedSignature := fun _ => true
  verifies := fun _ _ _ => true

def wallet : Wallet := ⟨"address", "wallet"⟩

def other : Wallet := ⟨"other address", "other wallet"⟩

def outcomeOf : Result → Option (State × Observation)
  | .ok v => some v
  | .error _ => none

theorem differ {a b : Result} (same : a = b) (apart : outcomeOf a ≠ outcomeOf b) : False :=
  apart (congrArg outcomeOf same)

def isEnded : State → Bool
  | .ended _ => true
  | _ => false

def drivingChoice (_ : Nat) : State → Event
  | .starting => .start
  | .announcing _ => .tick
  | .waitingForScan _ => .tick
  | .connected .. => .proceed
  | .waitingForAnswer .. => .tick
  | .closing .. => .closed
  | .ended _ => .tick

theorem drivingChoice_drives (i : Nat) (st : State) (live : ∀ r, st ≠ .ended r) :
    driving st (drivingChoice i st) := by
  cases st <;> simp [drivingChoice, driving]
  exact live _ rfl

end Witness

end Link
