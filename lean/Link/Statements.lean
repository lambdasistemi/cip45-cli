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
  | .starting, .start | .announcing _, .tick | .announcing _, .trackerAnswered
  | .announcing _, .noTrackerAnswered _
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

/-! ### Proof helpers

Lemmas used by the proofs below. They state facts about traces and single
steps; none of them is a guarantee of its own. -/

/-- Unfold one accepted or refused step into its branches, substituting the
successor state and observation in each branch. -/
local macro "step_cases " hs:ident : tactic =>
  `(tactic| (simp [step] at $hs:ident <;> (repeat' split at $hs:ident) <;> (try cases $hs:ident)))

/-- A property kept by every accepted and every refused step holds along a trace. -/
theorem Trace.invariant {initial : State} (P : List Entry → State → Prop)
    (start : P [] initial)
    (accepted : ∀ h s e t obs, P h s → step p c s e = .ok (t, obs) → P (h ++ [⟨s, e, obs⟩]) t)
    (refused : ∀ h s e reason, P h s → step p c s e = .error reason →
      P (h ++ [⟨s, e, .none⟩]) s) :
    Trace p c initial h s → P h s := by
  intro trace
  induction trace with
  | empty => exact start
  | accepted _ hs ih => exact accepted _ _ _ _ _ ih hs
  | refused _ hs ih => exact refused _ _ _ _ ih hs

theorem step_ended_eq (r : Outcome) (e : Event) :
    step p c (.ended r) e = .ok (.ended r, .none) := by
  cases e <;> rfl

theorem step_ended {r t obs e} (hs : step p c (.ended r) e = .ok (t, obs)) :
    t = .ended r ∧ obs = .none := by
  rw [step_ended_eq] at hs
  cases hs
  exact ⟨rfl, rfl⟩

def printedBy : Observation → List Outcome
  | .printed o => [o]
  | _ => []

def sentBy : Observation → List Request
  | .sent _ r => [r]
  | _ => []

theorem printed_append (h : List Entry) (row : Entry) :
    printed (h ++ [row]) = printed h ++ printedBy row.observation := by
  simp only [printed, List.filterMap_append, List.filterMap_cons, List.filterMap_nil]
  cases row.observation <;> rfl

theorem sent_append (h : List Entry) (row : Entry) :
    sent (h ++ [row]) = sent h ++ sentBy row.observation := by
  simp only [sent, List.filterMap_append, List.filterMap_cons, List.filterMap_nil]
  cases row.observation <;> rfl

theorem answered_append {e} (l : List Entry) (hw : answered h w e) : answered (h ++ l) w e := by
  obtain ⟨n, hn⟩ := hw
  exact ⟨n, List.mem_append_left _ hn⟩

theorem answered_last {e} : answered (h ++ [⟨.waitingForAnswer w n, e, .none⟩]) w e :=
  ⟨n, by simp⟩

theorem acceptedWallet_append (l : List Entry) (hw : acceptedWallet h w) :
    acceptedWallet (h ++ l) w := by
  obtain ⟨row, hrow, name, address, hobs⟩ := hw
  exact ⟨row, List.mem_append_left _ hrow, name, address, hobs⟩

theorem acceptedWallet_last {before e name address} :
    acceptedWallet (h ++ [⟨before, e, .declared w name address⟩]) w :=
  ⟨⟨before, e, .declared w name address⟩, by simp, name, address, rfl⟩

/-- What a held wallet's run still holds after one accepted step. -/
theorem holds_step {e t obs} (held : holds w s) (hs : step p c s e = .ok (t, obs)) :
    holds w t ∨ ∃ r, t = .ended r := by
  cases s <;> simp only [holds] at held <;> subst held <;> cases e <;> step_cases hs <;>
    simp [holds]

theorem checkSignature_received {k text s sig}
    (hc : checkSignature c k text s = .signatureReceived sig) :
    sig = s ∧ c.wellFormedSignature s = true ∧ ∀ key, k = some key → c.verifies key text s = true := by
  unfold checkSignature at hc
  split at hc
  · cases hc
  · split at hc
    · split at hc
      · cases hc; simp_all
      · cases hc
    · cases hc; simp_all

/-- Facts recorded by a decided outcome: who answered, with what, and what was checked. -/
def resultFacts (p : Parameters) (c : Checks) (h : List Entry) (w : Wallet) (o : Outcome) : Prop :=
  (o.group = .success →
    ((∃ i url, p.request = .identifier ∧ o = .identifierReceived i url ∧
        c.wellFormedIdentifier i = true ∧ c.isHttpUrl url = true ∧ answered h w (.answerIdentifier i url)) ∨
     (∃ i text sig, p.request = .signature i text ∧ o = .signatureReceived sig ∧
        answered h w (.answerSignature sig)))) ∧
  (∀ sig, o = .signatureReceived sig → ∃ i text, p.request = .signature i text ∧
    answered h w (.answerSignature sig) ∧ c.wellFormedSignature sig = true ∧
    ∀ k, p.expectedKey = some k → c.verifies k text sig = true)

theorem resultFacts_append (l : List Entry) (hf : resultFacts p c h w o) :
    resultFacts p c (h ++ l) w o := by
  obtain ⟨success, signature⟩ := hf
  refine ⟨fun hg => ?_, fun sig hsig => ?_⟩
  · rcases success hg with ⟨i, url, a, b, d, e, f⟩ | ⟨i, text, sig, a, b, d⟩
    · exact .inl ⟨i, url, a, b, d, e, answered_append l f⟩
    · exact .inr ⟨i, text, sig, a, b, answered_append l d⟩
  · obtain ⟨i, text, a, b, d, e⟩ := signature sig hsig
    exact ⟨i, text, a, answered_append l b, d, e⟩

theorem resultFacts_unsuccessful (hg : o.group ≠ .success) : resultFacts p c h w o := by
  refine ⟨fun g => absurd g hg, fun sig hsig => ?_⟩
  subst hsig; exact absurd rfl hg

theorem walletError_unsuccessful {code text} : (walletError code text).group ≠ .success := by
  unfold walletError
  split <;> simp [Outcome.group]

theorem checkSignature_not_identifier {k text s i url} :
    checkSignature c k text s ≠ .identifierReceived i url := by
  unfold checkSignature
  split
  · simp
  · split
    · split <;> simp
    · simp

theorem identifier_facts {i url} (hreq : p.request = .identifier)
    (wf : c.wellFormedIdentifier i = true) (oobi : c.isHttpUrl url = true) :
    resultFacts p c (h ++ [⟨.waitingForAnswer w n, .answerIdentifier i url, .none⟩]) w
      (.identifierReceived i url) :=
  ⟨fun _ => .inl ⟨i, url, hreq, rfl, wf, oobi, answered_last⟩, fun _ hsig => by cases hsig⟩

theorem checkSignature_facts {i text sig} (hreq : p.request = .signature i text) :
    resultFacts p c (h ++ [⟨.waitingForAnswer w n, .answerSignature sig, .none⟩]) w
      (checkSignature c p.expectedKey text sig) := by
  cases hcs : checkSignature c p.expectedKey text sig with
  | signatureReceived received =>
    obtain ⟨rfl, wf, verified⟩ := checkSignature_received hcs
    refine ⟨fun _ => .inr ⟨i, text, received, hreq, rfl, answered_last⟩, fun s' hs' => ?_⟩
    cases hs'
    exact ⟨i, text, hreq, answered_last, wf, verified⟩
  | identifierReceived => exact absurd hcs checkSignature_not_identifier
  | _ => exact resultFacts_unsuccessful (by simp [Outcome.group])

/-- Along a run, the held wallet was declared, and a decided result carries its facts. -/
def resultInvariant (p : Parameters) (c : Checks) (h : List Entry) : State → Prop
  | .connected w _ | .waitingForAnswer w _ => acceptedWallet h w
  | .closing w o => acceptedWallet h w ∧ resultFacts p c h w o
  | .ended o => o.group = .success → ∃ w, acceptedWallet h w ∧ resultFacts p c h w o
  | _ => True

theorem resultInvariant_append (l : List Entry) (hi : resultInvariant p c h s) :
    resultInvariant p c (h ++ l) s := by
  cases s <;> simp only [resultInvariant] at hi ⊢
  · exact acceptedWallet_append l hi
  · exact acceptedWallet_append l hi
  · exact ⟨acceptedWallet_append l hi.1, resultFacts_append l hi.2⟩
  · intro hg
    obtain ⟨w, hw, hf⟩ := hi hg
    exact ⟨w, acceptedWallet_append l hw, resultFacts_append l hf⟩
  all_goals trivial

theorem resultInvariant_run (run : Run p c h s) : resultInvariant p c h s := by
  refine Trace.invariant (initial := .starting) (resultInvariant p c) trivial ?_ ?_ run
  · intro h s e t obs ih hs
    cases s <;> cases e <;> step_cases hs <;> simp only [resultInvariant] at ih ⊢
    all_goals first
      | trivial
      | exact acceptedWallet_last
      | exact acceptedWallet_append _ ih
      | exact resultInvariant_append (s := .closing _ _) _ ih
      | exact resultInvariant_append (s := .ended _) _ ih
      | (refine ⟨acceptedWallet_append _ ih, resultFacts_unsuccessful ?_⟩; simp [Outcome.group]; done)
      | (refine ⟨acceptedWallet_append _ ih, resultFacts_unsuccessful walletError_unsuccessful⟩)
      | (refine ⟨acceptedWallet_append _ ih, identifier_facts ?_ ?_ ?_⟩ <;> simp_all; done)
      | (have hreq := ‹p.request = Request.signature _ _›
         exact ⟨acceptedWallet_append _ ih, checkSignature_facts hreq⟩)
      | (intro _; exact ⟨_, acceptedWallet_append _ ih.1, resultFacts_append _ ih.2⟩)
      | (intro hg; simp [Outcome.group] at hg; done)
  · intro h s e reason ih _
    exact resultInvariant_append _ ih

/-- What has been printed and sent so far, by the kind of state reached. -/
def outputInvariant (p : Parameters) (h : List Entry) : State → Prop
  | .starting | .announcing _ | .waitingForScan _ | .connected .. => printed h = [] ∧ sent h = []
  | .waitingForAnswer .. | .closing .. => printed h = [] ∧ (sent h = [] ∨ sent h = [p.request])
  | .ended o => printed h = [o] ∧ (sent h = [] ∨ sent h = [p.request])

theorem outputInvariant_run (run : Run p c h s) : outputInvariant p h s := by
  refine Trace.invariant (initial := .starting) (outputInvariant p) ⟨rfl, rfl⟩ ?_ ?_ run
  · intro h s e t obs ih hs
    cases s <;> cases e <;> step_cases hs <;>
      simp_all [outputInvariant, printed_append, sent_append, printedBy, sentBy]
  · intro h s e reason ih _
    cases s <;> simp_all [outputInvariant, printed_append, sent_append, printedBy, sentBy]

/-- A decided outcome belongs to the kind of request the run carries. -/
def matchesRequest (p : Parameters) (o : Outcome) : Prop :=
  (p.request = .identifier → ∀ value, o ≠ .signatureReceived value ∧
      o ≠ .malformedSignature value ∧ o ≠ .signatureDoesNotVerify value) ∧
  (∀ i text, p.request = .signature i text → ∀ value url, o ≠ .identifierReceived value url)

theorem checkSignature_matches {i text sig} (hreq : p.request = .signature i text) :
    matchesRequest p (checkSignature c p.expectedKey text sig) ∧
      ∀ failure, checkSignature c p.expectedKey text sig ≠ .trackerUnreachable failure := by
  refine ⟨⟨fun hid => by simp [hreq] at hid, fun _ _ _ _ _ => checkSignature_not_identifier⟩, ?_⟩
  intro failure
  unfold checkSignature
  split
  · simp
  · split
    · split <;> simp
    · simp

theorem walletError_matches {code text} :
    matchesRequest p (walletError code text) ∧ ∀ failure, walletError code text ≠ .trackerUnreachable failure := by
  unfold walletError
  split <;> simp [matchesRequest]

theorem quiet_append {before e} (quiet : ∀ row ∈ h, row.observation = .none) :
    ∀ row ∈ h ++ [⟨before, e, .none⟩], row.observation = .none := by
  intro row hrow
  rcases List.mem_append.mp hrow with hrow | hrow
  · exact quiet row hrow
  · simp at hrow; subst hrow; rfl

/-- No early output, bounded clocks and request-matching outcomes, by state. -/
def stateInvariant (p : Parameters) (h : List Entry) : State → Prop
  | .starting => ∀ row ∈ h, row.observation = .none
  | .announcing n => (∀ row ∈ h, row.observation = .none) ∧ n < p.trackerLimit.val
  | .waitingForScan n => n < p.scanLimit.val
  | .connected .. => True
  | .waitingForAnswer _ n => n < p.answerLimit.val
  | .closing _ o => matchesRequest p o ∧ ∀ failure, o ≠ .trackerUnreachable failure
  | .ended o => matchesRequest p o

theorem stateInvariant_run (run : Run p c h s) : stateInvariant p h s := by
  have scan := p.scanLimit.property
  have answer := p.answerLimit.property
  have tracker := p.trackerLimit.property
  refine Trace.invariant (initial := .starting) (stateInvariant p) (by simp [stateInvariant]) ?_ ?_ run
  · intro h s e t obs ih hs
    cases s <;> cases e <;> step_cases hs <;> simp only [stateInvariant] at ih ⊢
    all_goals first
      | exact ih
      | exact checkSignature_matches ‹_›
      | exact walletError_matches
      | exact quiet_append ih
      | exact ⟨quiet_append ih, by omega⟩
      | exact ⟨quiet_append ih.1, by omega⟩
      | (simp_all [matchesRequest]; done)
      | exact ih.1
      | omega
  · intro h s e reason ih _
    cases s <;> simp only [stateInvariant] at ih ⊢ <;>
      first | exact ih | exact quiet_append ih | exact ⟨quiet_append ih.1, ih.2⟩

/-- Once a wallet has been connected, the run holds it until it ends. -/
def heldSince (h : List Entry) (s : State) : Prop :=
  ∀ w calls, (∃ row ∈ h, row.before = .connected w calls) → holds w s ∨ ∃ r, s = .ended r

theorem heldOrEnded_step {e t obs} (held : holds w s ∨ ∃ r, s = .ended r)
    (hs : step p c s e = .ok (t, obs)) : holds w t ∨ ∃ r, t = .ended r := by
  rcases held with held | ⟨r, rfl⟩
  · exact holds_step held hs
  · exact .inr ⟨r, (step_ended hs).1⟩

theorem heldSince_run (run : Run p c h s) : heldSince h s := by
  refine Trace.invariant (initial := .starting) heldSince (by simp [heldSince]) ?_ ?_ run
  · intro h s e t obs ih hs w calls ⟨row, hrow, hbefore⟩
    rcases List.mem_append.mp hrow with hrow | hrow
    · exact heldOrEnded_step (ih w calls ⟨row, hrow, hbefore⟩) hs
    · simp at hrow; subst hrow
      exact heldOrEnded_step (.inl (by simp at hbefore; simp [hbefore, holds])) hs
  · intro h s e reason ih _ w calls ⟨row, hrow, hbefore⟩
    rcases List.mem_append.mp hrow with hrow | hrow
    · exact ih w calls ⟨row, hrow, hbefore⟩
    · simp at hrow; subst hrow
      simp at hbefore; simp [hbefore, holds]

/-- An upper bound on the driving steps still needed from a state. -/
def budget (p : Parameters) : State → Nat
  | .starting => p.trackerLimit.val + p.scanLimit.val + 1
  | .announcing n => max 1 (p.trackerLimit.val - n) + p.scanLimit.val
  | .waitingForScan n => max 1 (p.scanLimit.val - n)
  | .connected .. => p.answerLimit.val + 2
  | .waitingForAnswer _ n => max 1 (p.answerLimit.val - n) + 1
  | .closing .. => 1
  | .ended _ => 0

theorem budget_le (s : State) :
    budget p s ≤ p.trackerLimit.val + p.scanLimit.val + p.answerLimit.val + 5 := by
  cases s <;> simp only [budget] <;> omega

theorem budget_live (live : ∀ r, s ≠ .ended r) : 0 < budget p s := by
  cases s <;> simp only [budget] <;> first | omega | exact absurd rfl (live _)

theorem driving_step {e} (hd : driving s e) :
    ∃ t obs, step p c s e = .ok (t, obs) ∧ budget p t < budget p s := by
  have scan := p.scanLimit.property
  have answer := p.answerLimit.property
  have tracker := p.trackerLimit.property
  obtain ⟨⟨t, obs⟩, hres⟩ | ⟨reason, hres⟩ :
      (∃ v, step p c s e = .ok v) ∨ ∃ reason, step p c s e = .error reason := by
    cases step p c s e <;> simp
  all_goals have saved := hres
  all_goals cases s <;> cases e <;> simp only [driving] at hd
  all_goals first
    | exact hd.elim
    | (step_cases hres <;> exact ⟨_, _, saved, by simp only [budget]; omega⟩)

/-- The outcome is one of the three wallet errors, carrying this code and text. -/
def walletAnswer (o : Outcome) (code : Int) (text : String) : Prop :=
  o = .declined code text ∨ o = .walletCouldNotSign code text ∨ o = .walletTimedOut code text

/-- The link of wallet `w` broke, reporting `failure`, while it was connected or awaited. -/
def brokenRow (h : List Entry) (w : Wallet) (failure : String) : Prop :=
  (∃ calls, (⟨.connected w calls, .linkBroken failure, .printed (.linkBroken failure)⟩ : Entry) ∈ h) ∨
  (∃ elapsed, (⟨.waitingForAnswer w elapsed, .linkBroken failure,
    .printed (.linkBroken failure)⟩ : Entry) ∈ h)

theorem brokenRow_append (l : List Entry) {failure} (hb : brokenRow h w failure) :
    brokenRow (h ++ l) w failure := by
  rcases hb with ⟨calls, hrow⟩ | ⟨elapsed, hrow⟩
  · exact .inl ⟨calls, List.mem_append_left _ hrow⟩
  · exact .inr ⟨elapsed, List.mem_append_left _ hrow⟩

theorem walletError_answer {code text code' text'}
    (hw : walletAnswer (walletError code text) code' text') : code = some code' ∧ text' = text := by
  unfold walletError at hw
  split at hw <;> simp_all [walletAnswer] <;> omega

theorem checkSignature_not_walletAnswer {k text s code' text'} :
    ¬ walletAnswer (checkSignature c k text s) code' text' := by
  unfold checkSignature walletAnswer
  split
  · simp
  · split
    · split <;> simp
    · simp

/-- Where the data of a wallet error or of a broken link came from, by state. -/
def dataInvariant (h : List Entry) : State → Prop
  | .connected w _ | .waitingForAnswer w _ => acceptedWallet h w
  | .closing w o => acceptedWallet h w ∧
      (∀ code text, walletAnswer o code text → answered h w (.answerError (some code) text)) ∧
      ∀ failure, o ≠ .linkBroken failure
  | .ended o =>
      (∀ code text, walletAnswer o code text →
        ∃ w, acceptedWallet h w ∧ answered h w (.answerError (some code) text)) ∧
      ∀ failure, o = .linkBroken failure → ∃ w, acceptedWallet h w ∧ brokenRow h w failure
  | _ => True

theorem dataInvariant_append (l : List Entry) (hi : dataInvariant h s) :
    dataInvariant (h ++ l) s := by
  cases s <;> simp only [dataInvariant] at hi ⊢
  · exact acceptedWallet_append l hi
  · exact acceptedWallet_append l hi
  · exact ⟨acceptedWallet_append l hi.1, fun code text hw => answered_append l (hi.2.1 code text hw),
      hi.2.2⟩
  · refine ⟨fun code text hw => ?_, fun failure hf => ?_⟩
    · obtain ⟨w, hw, ha⟩ := hi.1 code text hw
      exact ⟨w, acceptedWallet_append l hw, answered_append l ha⟩
    · obtain ⟨w, hw, hb⟩ := hi.2 failure hf
      exact ⟨w, acceptedWallet_append l hw, brokenRow_append l hb⟩
  all_goals trivial

theorem dataInvariant_run (run : Run p c h s) : dataInvariant h s := by
  refine Trace.invariant (initial := .starting) dataInvariant trivial ?_ ?_ run
  · intro h s e t obs ih hs
    cases s <;> cases e <;> step_cases hs <;> simp only [dataInvariant] at ih ⊢
    all_goals first
      | trivial
      | exact acceptedWallet_last
      | exact acceptedWallet_append _ ih
      | exact dataInvariant_append (s := .closing _ _) _ ih
      | exact dataInvariant_append (s := .ended _) _ ih
      | (refine ⟨fun code text hw => ?_, fun failure hf => ?_⟩
         · obtain ⟨-, rfl⟩ := walletError_answer hw
           obtain ⟨rfl, -⟩ := walletError_answer hw
           exact answered_last
         · unfold walletError at hf
           split at hf <;> cases hf)
      | (refine ⟨acceptedWallet_append _ ih, ?_⟩
         refine ⟨fun code text hw => ?_, fun failure hf => ?_⟩
         · obtain ⟨-, rfl⟩ := walletError_answer hw
           obtain ⟨rfl, -⟩ := walletError_answer hw
           exact answered_last
         · unfold walletError at hf
           split at hf <;> cases hf)
      | (refine ⟨acceptedWallet_append _ ih,
           fun _ _ hw => absurd hw checkSignature_not_walletAnswer, ?_⟩
         intro failure hf
         unfold checkSignature at hf
         split at hf
         · cases hf
         · split at hf
           · split at hf <;> cases hf
           · cases hf)
      | (refine ⟨acceptedWallet_append _ ih, ?_, ?_⟩ <;> simp [walletAnswer]; done)
      | (refine ⟨fun code text hw => ?_, fun failure hf => ?_⟩
         · obtain ⟨w, hw', ha⟩ := ih.1 code text hw
           exact ⟨w, acceptedWallet_append _ hw', answered_append _ ha⟩
         · obtain ⟨w, hw', hb⟩ := ih.2 failure hf
           exact ⟨w, acceptedWallet_append _ hw', brokenRow_append _ hb⟩)
      | (refine ⟨fun code text hw => ⟨_, acceptedWallet_append _ ih.1, answered_append _ (ih.2.1 code text hw)⟩,
           fun failure hf => absurd hf (ih.2.2 failure)⟩)
      | (refine ⟨fun code text hw => ?_, fun failure hf => ?_⟩
         · simp [walletAnswer] at hw
         · cases hf
           exact ⟨_, acceptedWallet_append _ ih, Or.inl ⟨_, List.mem_append_right _ (List.mem_singleton_self _)⟩⟩)
      | (refine ⟨fun code text hw => ?_, fun failure hf => ?_⟩
         · simp [walletAnswer] at hw
         · cases hf
           exact ⟨_, acceptedWallet_append _ ih, Or.inr ⟨_, List.mem_append_right _ (List.mem_singleton_self _)⟩⟩)
      | (refine ⟨fun code text hw => ?_, fun failure hf => ?_⟩ <;>
         first | (simp [walletAnswer] at hw; done) | (cases hf; done))
  · intro h s e reason ih _
    exact dataInvariant_append _ ih

/-- The state after the row at a given position of a history ending in `final`. -/
def nextBefore (post : List Entry) (final : State) : State :=
  match post with
  | [] => final
  | following :: _ => following.before

theorem nextBefore_concat (post : List Entry) {s e obs t} :
    nextBefore (post ++ [⟨s, e, obs⟩]) t = nextBefore post s := by
  cases post <;> rfl

/-- Every row of a trace is one step from its state to the state that follows it. -/
theorem Trace.next {initial : State} (trace : Trace p c initial h s) :
    ∀ pre row post, h = pre ++ row :: post →
      step p c row.before row.event = .ok (nextBefore post s, row.observation) ∨
      ∃ reason, step p c row.before row.event = .error reason ∧ nextBefore post s = row.before := by
  induction trace with
  | empty => intro pre row post hsplit; simp at hsplit
  | @accepted h s e t obs _ hs ih =>
    intro pre row post hsplit
    rcases List.eq_nil_or_concat post with rfl | ⟨post', last, rfl⟩
    · obtain ⟨rfl, hrow⟩ := List.append_inj' hsplit rfl
      simp at hrow; subst hrow
      exact .inl hs
    · have hsplit' : h ++ [⟨s, e, obs⟩] = (pre ++ row :: post') ++ [last] := by simpa using hsplit
      obtain ⟨hh, hlast⟩ := List.append_inj' hsplit' rfl
      simp at hlast; subst hlast
      rw [List.concat_eq_append, nextBefore_concat]
      exact ih pre row post' hh
  | @refused h s e reason _ hs ih =>
    intro pre row post hsplit
    rcases List.eq_nil_or_concat post with rfl | ⟨post', last, rfl⟩
    · obtain ⟨rfl, hrow⟩ := List.append_inj' hsplit rfl
      simp at hrow; subst hrow
      exact .inr ⟨reason, hs, rfl⟩
    · have hsplit' : h ++ [⟨s, e, .none⟩] = (pre ++ row :: post') ++ [last] := by simpa using hsplit
      obtain ⟨hh, hlast⟩ := List.append_inj' hsplit' rfl
      simp at hlast; subst hlast
      rw [List.concat_eq_append, nextBefore_concat]
      exact ih pre row post' hh

theorem announcing_step {e t obs} (hs : step p c (.announcing n) e = .ok (t, obs)) :
    (∃ m, t = .announcing m) ∨
    (e = .trackerAnswered ∧ t = .waitingForScan 0) ∨
    (∃ failure, t = .ended (.trackerUnreachable failure)) ∨
    (e = .interrupt ∧ t = .ended (.interrupted .announcing)) := by
  cases e <;> step_cases hs
  all_goals first
    | exact .inl ⟨_, rfl⟩
    | exact .inr (.inl ⟨rfl, rfl⟩)
    | exact .inr (.inr (.inl ⟨_, rfl⟩))
    | exact .inr (.inr (.inr ⟨rfl, rfl⟩))

/-- The number of ticks a history received while announcing. -/
def ticksWhileAnnouncing (h : List Entry) : Nat :=
  h.countP fun row => match row.before, row.event with
    | .announcing _, .tick => true
    | _, _ => false

/-- The ticks received while announcing are the tracker clock, and never pass the tracker limit. -/
def tickInvariant (p : Parameters) (h : List Entry) (s : State) : Prop :=
  ticksWhileAnnouncing h ≤ p.trackerLimit.val ∧
  match s with
  | .starting => ticksWhileAnnouncing h = 0
  | .announcing n => ticksWhileAnnouncing h = n ∧ n < p.trackerLimit.val
  | _ => True

theorem ticksWhileAnnouncing_append {s e obs} :
    ticksWhileAnnouncing (h ++ [⟨s, e, obs⟩]) = ticksWhileAnnouncing h +
      match s, e with
      | .announcing _, .tick => 1
      | _, _ => 0 := by
  simp only [ticksWhileAnnouncing, List.countP_append, List.countP_cons, List.countP_nil]
  cases s <;> cases e <;> rfl

theorem tickInvariant_run (run : Run p c h s) : tickInvariant p h s := by
  have tracker := p.trackerLimit.property
  refine Trace.invariant (initial := .starting) (tickInvariant p)
    ⟨by simp [ticksWhileAnnouncing], by simp [ticksWhileAnnouncing]⟩ ?_ ?_ run
  · intro h s e t obs ih hs
    simp only [tickInvariant, ticksWhileAnnouncing_append] at ih ⊢
    cases s <;> cases e <;> step_cases hs <;> dsimp only at ih ⊢ <;>
      exact ⟨by omega, by first | trivial | omega | exact ⟨by omega, by omega⟩⟩
  · intro h s e reason ih hs
    simp only [tickInvariant, ticksWhileAnnouncing_append] at ih ⊢
    cases s <;> cases e <;> step_cases hs <;> dsimp only at ih ⊢ <;>
      exact ⟨by omega, by first | trivial | omega | exact ⟨by omega, by omega⟩⟩

/-- One JSON object for every outcome. Given a run, when it reaches Ended,
then it has printed its sole outcome once and all later events leave it there silently. -/
theorem exactlyOneOutcome (run : Run p c h (.ended o)) :
    printed h = [o] ∧ ∀ e, step p c (.ended o) e = .ok (.ended o, .none) := by
  have hi := outputInvariant_run run
  simp only [outputInvariant] at hi
  exact ⟨hi.1, step_ended_eq o⟩

/-- Both waits are bounded by command-line parameters; The wait for the trackers is bounded.
Given a reachable live state, when any driving schedule continues, where a tick alone
drives Announcing and no tracker event is needed, then it ends within the tracker,
scan and answer limits plus five events. -/
theorem everyRunEnds (reachable : Reachable p c s) (live : ∀ result, s ≠ .ended result)
    (choose : Nat → State → Event)
    (schedule : ∀ i st, drive p c choose s i = st → (∀ result, st ≠ .ended result) →
      driving st (choose i st)) :
    ∃ i ≤ p.trackerLimit.val + p.scanLimit.val + p.answerLimit.val + 5,
      ∃ result, drive p c choose s i = .ended result := by
  have key : ∀ i, (∃ j ≤ i, ∃ result, drive p c choose s j = .ended result) ∨
      budget p (drive p c choose s i) + i ≤ budget p s := by
    intro i
    induction i with
    | zero => exact .inr (by simp [drive])
    | succ i ih =>
      rcases ih with ⟨j, hj, r, hr⟩ | ih
      · exact .inl ⟨j, by omega, r, hr⟩
      · by_cases hend : ∃ r, drive p c choose s i = .ended r
        · obtain ⟨r, hr⟩ := hend
          exact .inl ⟨i, by omega, r, hr⟩
        · have live : ∀ r, drive p c choose s i ≠ .ended r := fun r hr => hend ⟨r, hr⟩
          obtain ⟨t, obs, hstep, hlt⟩ := driving_step (p := p) (c := c) (schedule i _ rfl live)
          have next : drive p c choose s (i + 1) = t := by simp [drive, hstep]
          exact .inr (by rw [next]; omega)
  rcases key (budget p s) with ⟨j, hj, r, hr⟩ | hb
  · exact ⟨j, Nat.le_trans hj (budget_le s), r, hr⟩
  · refine ⟨budget p s, budget_le s, ?_⟩
    by_cases hend : ∃ r, drive p c choose s (budget p s) = .ended r
    · exact hend
    · have := budget_live (p := p) (fun r hr => hend ⟨r, hr⟩)
      omega

/-- Both waits are bounded by command-line parameters. Given one scan tick left,
when tick arrives, then the run ends and prints scan timed out. -/
theorem scanLimitHonoured (lastTick : n + 1 = p.scanLimit.val) :
    step p c (.waitingForScan n) .tick =
      .ok (.ended (.scanTimedOut p.scanLimit.val), .printed (.scanTimedOut p.scanLimit.val)) := by
  simp [step, lastTick] <;> rfl

/-- Both waits are bounded by command-line parameters. Given one answer tick left,
when tick then closed arrive, then the timeout is decided and printed. -/
theorem answerLimitHonoured (lastTick : n + 1 = p.answerLimit.val) :
    let result := Outcome.answerTimedOut p.answerLimit.val
    step p c (.waitingForAnswer w n) .tick = .ok (.closing w result, .none) ∧
    step p c (.closing w result) .closed = .ok (.ended result, .printed result) := by
  dsimp only
  refine ⟨?_, rfl⟩
  simp [step, lastTick] <;> rfl

/-- The wait for the trackers is bounded. Given one tick left on the tracker clock
while announcing, when tick arrives, then the run ends and prints tracker unreachable,
carrying the tracker limit as what failed. -/
theorem trackerLimitHonoured (lastTick : n + 1 = p.trackerLimit.val) :
    let result := Outcome.trackerUnreachable (.limitReached p.trackerLimit.val)
    step p c (.announcing n) .tick = .ok (.ended result, .printed result) := by
  dsimp only
  simp [step, lastTick] <;> rfl

/-- The wait for the trackers is bounded. Given a reachable Announcing state, when any
event is accepted there, then the tracker clock is below the tracker limit, and either a
tick below the limit advances that clock by one and stays in Announcing, or a tracker
answer starts the scan wait at zero, or the run ends and prints tracker unreachable, or
Ctrl-C ends it as interrupted (the decision "Both waits are bounded by command-line
parameters" lets Ctrl-C end the run at any point). Only a tick keeps the run announcing,
so it leaves Announcing within the tracker limit. -/
theorem announcingEndsWithinLimit {e t obs} (reachable : Reachable p c (.announcing n))
    (accepted : step p c (.announcing n) e = .ok (t, obs)) :
    n < p.trackerLimit.val ∧
    ((e = .tick ∧ n + 1 < p.trackerLimit.val ∧ t = .announcing (n + 1) ∧ obs = .none) ∨
     (e = .trackerAnswered ∧ t = .waitingForScan 0 ∧ obs = .none) ∨
     (∃ failure, t = .ended (.trackerUnreachable failure) ∧
        obs = .printed (.trackerUnreachable failure)) ∨
     (e = .interrupt ∧ t = .ended (.interrupted .announcing) ∧
        obs = .printed (.interrupted .announcing))) := by
  obtain ⟨_, run⟩ := reachable
  have hi := stateInvariant_run run
  simp only [stateInvariant] at hi
  refine ⟨hi.2, ?_⟩
  cases e <;> step_cases accepted
  all_goals first
    | exact .inl ⟨rfl, by omega, rfl, rfl⟩
    | exact .inr (.inl ⟨rfl, rfl, rfl⟩)
    | exact .inr (.inr (.inl ⟨_, rfl, rfl⟩))
    | exact .inr (.inr (.inr ⟨rfl, rfl, rfl⟩))

/-- The wait for the trackers is bounded. Given any run, when its history is read, then the run
received at most the tracker limit's number of ticks while announcing, and every step that left
Announcing was a tracker answer that started the scan wait at zero, an ending with tracker
unreachable, or Ctrl-C ending the run as interrupted. -/
theorem trackerWaitBounded (run : Run p c h s) :
    h.countP (fun row => match row.before, row.event with
      | .announcing _, .tick => true
      | _, _ => false) ≤ p.trackerLimit.val ∧
    ∀ pre row post n, h = pre ++ row :: post → row.before = .announcing n →
      let next := match post with
        | [] => s
        | following :: _ => following.before
      (∃ m, next = .announcing m) ∨
      (row.event = .trackerAnswered ∧ next = .waitingForScan 0) ∨
      (∃ failure, next = .ended (.trackerUnreachable failure)) ∨
      (row.event = .interrupt ∧ next = .ended (.interrupted .announcing)) := by
  refine ⟨(tickInvariant_run run).1, ?_⟩
  intro pre row post n hsplit hbefore
  dsimp only
  rcases Trace.next run pre row post hsplit with hs | ⟨reason, _, hstay⟩
  · rw [hbefore] at hs
    cases post <;> exact announcing_step hs
  · cases post <;> exact .inl ⟨n, hstay.trans hbefore⟩

/-- One scan carries one request. Given any run, when its sends are counted,
then it sent nothing or exactly the request supplied in its parameters. -/
theorem oneRequestPerRun (run : Run p c h s) : sent h = [] ∨ sent h = [p.request] := by
  have hi := outputInvariant_run run
  cases s <;> simp only [outputInvariant] at hi <;> first | exact .inl hi.2 | exact hi.2

/-- The first wallet that connects is served. Given wallet A is held, when another
address B connects, then B observes refusal and the run keeps A unchanged. -/
theorem firstWalletServed (held : holds w s) (other : Wallet) (distinct : other.address ≠ w.address) :
    step p c s (.walletConnects other calls) = .ok (s, .walletRefused other) := by
  cases s <;> simp only [holds] at held <;> subst held <;> simp [step, Ne.symm distinct] <;> rfl

/-- One JSON object for every outcome. Given a connected wallet missing the call,
when the program proceeds, then it sends nothing and closes with wrong wallet. -/
theorem missingCall (missing : p.request.call ∉ calls) :
    let result := Outcome.wrongWallet w.name
    step p c (.connected w calls) .proceed = .ok (.closing w result, .none) ∧
    step p c (.closing w result) .closed = .ok (.ended result, .printed result) := by
  dsimp only
  refine ⟨?_, rfl⟩
  simp [step, missing] <;> rfl

/-- One JSON object for every outcome. Given an ended run, when its group is success,
then the accepted wallet answered the matching request with the returned data. -/
theorem successOnlyWithResult (run : Run p c h (.ended o)) (success : o.group = .success) :
    ∃ wallet, acceptedWallet h wallet ∧
      ((∃ i url, p.request = .identifier ∧ o = .identifierReceived i url ∧
          c.wellFormedIdentifier i = true ∧ c.isHttpUrl url = true ∧ answered h wallet (.answerIdentifier i url)) ∨
       (∃ i text sig, p.request = .signature i text ∧ o = .signatureReceived sig ∧
          answered h wallet (.answerSignature sig))) := by
  have hi := resultInvariant_run run
  simp only [resultInvariant] at hi
  obtain ⟨wallet, hw, hf, _⟩ := hi success
  exact ⟨wallet, hw, hf success⟩

/-- What is checked before a signature is printed; Exit status groups for the failures of a signature request.
Given a signature result, when its history is examined, then its shape passed
and every supplied expected key verified over the exact request bytes. -/
theorem signatureChecked {sig} (run : Run p c h (.ended (.signatureReceived sig))) :
    ∃ i text wallet, p.request = .signature i text ∧ answered h wallet (.answerSignature sig) ∧
      c.wellFormedSignature sig = true ∧ ∀ k, p.expectedKey = some k → c.verifies k text sig = true := by
  have hi := resultInvariant_run run
  simp only [resultInvariant] at hi
  obtain ⟨wallet, hw, _, hsig⟩ := hi rfl
  obtain ⟨i, text, hreq, hans, wf, ver⟩ := hsig sig rfl
  exact ⟨i, text, wallet, hreq, hans, wf, ver⟩

/-- What is checked before a signature is printed; Exit status groups for the failures of a signature request.
Given a signature request, when a malformed signature arrives, then it closes as unusable. -/
theorem malformedSignature {i text sig} (request : p.request = .signature i text)
    (malformed : c.wellFormedSignature sig = false) :
    step p c (.waitingForAnswer w n) (.answerSignature sig) = .ok (.closing w (.malformedSignature sig), .none) ∧
    (Outcome.malformedSignature sig).group = .unusableSignature := by
  refine ⟨?_, rfl⟩
  simp [step, request, checkSignature, malformed] <;> rfl

/-- What is checked before a signature is printed; Exit status groups for the failures of a signature request.
Given a request with an expected key, when a well-formed signature fails verification,
then it closes with signature does not verify in the unusable signature group. -/
theorem signatureDoesNotVerify {i text sig k} (request : p.request = .signature i text)
    (key : p.expectedKey = some k) (shape : c.wellFormedSignature sig = true)
    (fails : c.verifies k text sig = false) :
    step p c (.waitingForAnswer w n) (.answerSignature sig) = .ok (.closing w (.signatureDoesNotVerify k), .none) ∧
    (Outcome.signatureDoesNotVerify k).group = .unusableSignature := by
  refine ⟨?_, rfl⟩
  simp [step, request, checkSignature, key, shape, fails] <;> rfl

/-- One scan carries one request. Given an identifier or signature request, when it ends,
then its outcome cannot be a result (or signature check failure) of the other request. -/
theorem outcomesMatchRequest (run : Run p c h (.ended o)) :
    (p.request = .identifier → ∀ value, o ≠ .signatureReceived value ∧
      o ≠ .malformedSignature value ∧ o ≠ .signatureDoesNotVerify value) ∧
    (∀ i text, p.request = .signature i text → ∀ value url, o ≠ .identifierReceived value url) := by
  have hi := stateInvariant_run run
  simp only [stateInvariant, matchesRequest] at hi
  exact hi

/-- One JSON object for every outcome; Exit status groups for the failures of a signature request.
Given a pending request, when error 2, 3 or 1 arrives, then its specific outcome and group
follow, and the outcome carries that error code and the error's text as received. -/
theorem walletErrorsToldApart (text : String) :
    let reports := fun code result group =>
      step p c (.waitingForAnswer w n) (.answerError (some code) text) = .ok (.closing w result, .none) ∧
      result.group = group
    reports 2 (.declined 2 text) .refusedOrDeclined ∧ reports 3 (.walletTimedOut 3 text) .timedOut ∧
      reports 1 (.walletCouldNotSign 1 text) .refusedOrDeclined := by
  dsimp only
  exact ⟨⟨rfl, rfl⟩, ⟨rfl, rfl⟩, ⟨rfl, rfl⟩⟩

/-- One JSON object for every outcome. Given a run that ended with declined, wallet could
not sign or wallet timed out, when its history is examined, then the accepted wallet answered
the request with an error carrying exactly the outcome's code and text, field for field. -/
theorem walletErrorDataKept {code text} (run : Run p c h (.ended o))
    (walletAnswer : o = .declined code text ∨ o = .walletCouldNotSign code text ∨
      o = .walletTimedOut code text) :
    ∃ wallet, acceptedWallet h wallet ∧ answered h wallet (.answerError (some code) text) := by
  have hi := dataInvariant_run run
  simp only [dataInvariant] at hi
  exact hi.1 code text walletAnswer

/-- The text to sign comes on standard input. Given empty or invalid UTF-8 bytes,
when start is processed, then it ends with bad usage, and no continuation visits the network. -/
theorem badTextNeverReachesNetwork {i text} (request : p.request = .signature i text)
    (bad : text.isEmpty = true ∨ String.fromUTF8? text = none) :
    let result := Outcome.badUsage (!p.argumentsValid) true
    step p c .starting .start = .ok (.ended result, .printed result) ∧
    ∀ history t, Trace p c (.ended result) history t →
      t = .ended result ∧ ∀ row ∈ history, row.before = .ended result := by
  have hv : validText text = false := by
    rcases bad with bad | bad <;> simp [validText, bad]
  dsimp only
  refine ⟨by simp [step, request, hv] <;> rfl, ?_⟩
  intro history t trace
  refine Trace.invariant (initial := .ended (.badUsage (!p.argumentsValid) true))
    (fun history t => t = .ended (.badUsage (!p.argumentsValid) true) ∧
      ∀ row ∈ history, row.before = .ended (.badUsage (!p.argumentsValid) true))
    ⟨rfl, by simp⟩ ?_ ?_ trace
  · rintro h s e t obs ⟨rfl, ih⟩ hs
    obtain ⟨rfl, -⟩ := step_ended hs
    refine ⟨rfl, fun row hrow => ?_⟩
    rcases List.mem_append.mp hrow with hrow | hrow
    · exact ih row hrow
    · simp at hrow; subst hrow; rfl
  · rintro h s e reason ⟨rfl, ih⟩ _
    refine ⟨rfl, fun row hrow => ?_⟩
    rcases List.mem_append.mp hrow with hrow | hrow
    · exact ih row hrow
    · simp at hrow; subst hrow; rfl

/-- An answer the program cannot read. Given an identifier request, when the
identifier or OOBI fails its check, then only unexpected answer, grouped wrong wallet, is decided. -/
theorem unreadableIdentifier {i url} (request : p.request = .identifier)
    (bad : c.wellFormedIdentifier i = false ∨ c.isHttpUrl url = false) :
    let result := Outcome.unexpectedAnswer (.identifier i url)
    step p c (.waitingForAnswer w n) (.answerIdentifier i url) = .ok (.closing w result, .none) ∧
    result.group = .wrongWallet := by
  refine ⟨?_, rfl⟩
  rcases bad with bad | bad <;> simp [step, request, bad] <;> rfl

/-- An answer the program cannot read. Given a pending request, when the error has no code
or an unrecognised code, then unexpected answer is decided, in the wrong wallet group. -/
theorem unreadableError {code text} (unknown : code ≠ some 1 ∧ code ≠ some 2 ∧ code ≠ some 3) :
    let result := Outcome.unexpectedAnswer (.error code text)
    step p c (.waitingForAnswer w n) (.answerError code text) = .ok (.closing w result, .none) ∧
    result.group = .wrongWallet := by
  have known : walletError code text = .unexpectedAnswer (.error code text) := by
    unfold walletError
    split <;> simp_all
  refine ⟨?_, rfl⟩
  simp [step, known] <;> rfl

def beforeDecision : State → Option BeforeDecision
  | .starting => some .starting
  | .announcing _ => some .announcing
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
    | _ => step p c s .interrupt = final := by
  cases s <;> simp only [beforeDecision] at live <;> cases live
  all_goals dsimp only
  all_goals first | rfl | exact ⟨rfl, rfl⟩

/-- Once the result is in, it is kept. Given a decided outcome, when Ctrl-C arrives
or the link breaks during closing, whatever failure the break reports, then the run ends
and prints that same outcome. -/
theorem decidedOutcomeKept {e} (early : e = Event.interrupt ∨ ∃ failure, e = .linkBroken failure) :
    step p c (.closing w o) e = .ok (.ended o, .printed o) := by
  rcases early with rfl | ⟨failure, rfl⟩ <;> rfl

/-- One scan carries one request. Given a trace that reached Connected, when it first
enters Ended except for link broken, then the preceding state was Closing with the same wallet
and the outcome to print. -/
theorem openLinkClosedBeforeResult {e obs} (run : Run p c h s)
    (connected : ∃ calls, s = .connected w calls ∨ ∃ row ∈ h, row.before = .connected w calls)
    (firstEnd : ∀ result, s ≠ .ended result) (ends : step p c s e = .ok (.ended o, obs))
    (intact : ∀ failure, o ≠ .linkBroken failure) : s = .closing w o := by
  have held : holds w s := by
    obtain ⟨calls, hc | hrow⟩ := connected
    · subst hc; simp [holds]
    · rcases heldSince_run run w calls hrow with held | ⟨r, hr⟩
      · exact held
      · exact absurd hr (firstEnd r)
  cases s <;> simp only [holds] at held <;> subst held <;> cases e <;> step_cases ends
  all_goals first | rfl | exact absurd rfl (intact _)

/-- The name shown on the approval screen. Given any name of the calling program or none,
when a wallet connects at scan time, then it receives the calling program's name, or
"cip45-cli", and the fixed address. -/
theorem approvalScreenDeclaration :
    step p c (.waitingForScan n) (.walletConnects w calls) =
      .ok (.connected w calls, .declared w (p.callerName.getD "cip45-cli")
        "https://github.com/lambdasistemi/cip45-cli") := by
  rfl

/-- The trackers the program announces on; The wait for the trackers is bounded. Given a run,
when it first ends with tracker unreachable, then it was announcing, and either no tracker
answered and the outcome carries the failure that event reported, or the tracker limit's last
tick arrived and the outcome carries that limit; no wallet was ever connected. -/
theorem trackerUnreachableOnlyIfNoneAnswered {e obs failure} (run : Run p c h s)
    (firstEnd : ∀ result, s ≠ .ended result)
    (ends : step p c s e = .ok (.ended (.trackerUnreachable failure), obs)) :
    (∃ n, s = .announcing n ∧
      ((∃ reported, e = .noTrackerAnswered reported ∧ failure = .failed reported) ∨
       (e = .tick ∧ n + 1 = p.trackerLimit.val ∧ failure = .limitReached p.trackerLimit.val))) ∧
    ∀ wallet, ¬ acceptedWallet h wallet := by
  have hi := stateInvariant_run run
  cases s <;> cases e <;> step_cases ends
  all_goals simp only [stateInvariant] at hi
  all_goals first
    | exact absurd rfl (firstEnd _)
    | exact absurd rfl (hi.2 _)
    | (refine ⟨⟨_, rfl, ?_⟩, fun wallet ⟨row, hrow, name, address, hobs⟩ => ?_⟩
       · first
           | exact .inl ⟨_, rfl, rfl⟩
           | exact .inr ⟨rfl, by omega, rfl⟩
       · rw [hi.1 row hrow] at hobs
         cases hobs)

/-- One JSON object for every outcome; Exit status groups for the failures of a signature request.
Given the outcome mapping, when all outcomes are classified, then
only the two results succeed, and all eight distinct groups occur. -/
theorem exitGroupsDistinctAndComplete :
    (∀ result : Outcome, result.group = .success ↔
      (∃ i url, result = .identifierReceived i url) ∨ ∃ sig, result = .signatureReceived sig) ∧
    let groups : List Group := [.success, .refusedOrDeclined, .timedOut, .linkOrNetworkFailure,
      .wrongWallet, .unusableSignature, .interrupted, .badUsage]
    groups.Nodup ∧ ∀ g, g ∈ groups ∧ ∃ result : Outcome, result.group = g := by
  refine ⟨fun result => by cases result <;> simp [Outcome.group], ?_⟩
  dsimp only
  refine ⟨by decide, fun g => ⟨by cases g <;> simp, ?_⟩⟩
  cases g
  · exact ⟨.signatureReceived "", rfl⟩
  · exact ⟨.declined 0 "", rfl⟩
  · exact ⟨.scanTimedOut 0, rfl⟩
  · exact ⟨.linkBroken "", rfl⟩
  · exact ⟨.wrongWallet "", rfl⟩
  · exact ⟨.malformedSignature "", rfl⟩
  · exact ⟨.interrupted .starting, rfl⟩
  · exact ⟨.badUsage true true, rfl⟩

/-- Identifier requests need no text. Signature requests need valid UTF-8 bytes. -/
def requestTextValid : Request → Bool
  | .identifier => true
  | .signature _ text => validText text

/-- The text to sign comes on standard input; The wait for the trackers is bounded. Given
valid arguments and request text, when the run starts, then it announces with its tracker
clock at zero. -/
theorem validStartAnnounces (args : p.argumentsValid = true)
    (text : requestTextValid p.request = true) :
    step p c .starting .start = .ok (.announcing 0, .none) := by
  cases hr : p.request <;> simp only [requestTextValid, hr] at text <;>
    simp [step, hr, args, text] <;> rfl

/-- The text to sign comes on standard input. Given invalid arguments, when the run starts, then
it prints bad usage and records whether the text was invalid. -/
theorem invalidArgumentsEndRun (args : p.argumentsValid = false) :
    let result := Outcome.badUsage true (!requestTextValid p.request)
    step p c .starting .start = .ok (.ended result, .printed result) := by
  dsimp only
  cases hr : p.request <;> simp [step, hr, args, requestTextValid] <;> rfl

/-- The trackers the program announces on. Given an announcement at any count of its tracker
clock, when a tracker answers, then the scan wait starts at zero. -/
theorem trackerAnswerStartsScan :
    step p c (.announcing n) .trackerAnswered = .ok (.waitingForScan 0, .none) := by
  rfl

/-- The trackers the program announces on; One JSON object for every outcome. Given an
announcement, when no tracker answers and the event reports what failed, then the run ends and
prints tracker unreachable carrying exactly that report. The report is a value the event
supplies; what it describes is left to the tracker client. -/
theorem noTrackerEndsRun {reported} :
    let result := Outcome.trackerUnreachable (.failed reported)
    step p c (.announcing n) (.noTrackerAnswered reported) = .ok (.ended result, .printed result) := by
  rfl

/-- Both waits are bounded by command-line parameters. Given a scan wait, when the next tick is
below the scan limit, then the scan clock advances by one. -/
theorem scanTickBelowLimit (below : n + 1 < p.scanLimit.val) :
    step p c (.waitingForScan n) .tick = .ok (.waitingForScan (n + 1), .none) := by
  have notYet : ¬ (n + 1 ≥ p.scanLimit.val) := by omega
  simp [step, notYet] <;> rfl

/-- One scan carries one request. Given a wallet offering the requested call, when the run
proceeds, then it sends that request and starts the answer clock at zero. -/
theorem offeredCallSendsRequest (offered : p.request.call ∈ calls) :
    step p c (.connected w calls) .proceed =
      .ok (.waitingForAnswer w 0, .sent w p.request) := by
  simp [step, offered] <;> rfl

/-- Both waits are bounded by command-line parameters. Given an answer wait, when the next tick
is below the answer limit, then the same wallet waits one tick longer. -/
theorem answerTickBelowLimit (below : n + 1 < p.answerLimit.val) :
    step p c (.waitingForAnswer w n) .tick =
      .ok (.waitingForAnswer w (n + 1), .none) := by
  have notYet : ¬ (n + 1 ≥ p.answerLimit.val) := by omega
  simp [step, notYet] <;> rfl

/-- An answer the program cannot read. Given an identifier request, when the identifier and OOBI
pass their checks, then closing keeps both as the result. -/
theorem identifierAccepted {i url} (request : p.request = .identifier)
    (identifier : c.wellFormedIdentifier i = true) (oobi : c.isHttpUrl url = true) :
    step p c (.waitingForAnswer w n) (.answerIdentifier i url) =
      .ok (.closing w (.identifierReceived i url), .none) := by
  simp [step, request, identifier, oobi] <;> rfl

/-- What is checked before a signature is printed. Given a signature request, when the signature
is well formed and verifies with any supplied key, then closing keeps it as the result. -/
theorem signatureAccepted {i text sig} (request : p.request = .signature i text)
    (shape : c.wellFormedSignature sig = true)
    (verified : ∀ k, p.expectedKey = some k → c.verifies k text sig = true) :
    step p c (.waitingForAnswer w n) (.answerSignature sig) =
      .ok (.closing w (.signatureReceived sig), .none) := by
  have accepted : checkSignature c p.expectedKey text sig = .signatureReceived sig := by
    unfold checkSignature
    cases hk : p.expectedKey with
    | none => simp [shape]
    | some k => simp [shape, verified k hk]
  simp [step, request, accepted] <;> rfl

/-- One JSON object for every outcome. Given a connected wallet, when the link breaks before a
decision and the event reports what failed, then the run ends and prints link broken carrying
exactly that report. The report is a value the event supplies; what it describes is left to
the transport. -/
theorem brokenLinkEndsRun {failure} :
    let final : Result := .ok (.ended (.linkBroken failure), .printed (.linkBroken failure))
    step p c (.connected w calls) (.linkBroken failure) = final ∧
    step p c (.waitingForAnswer w n) (.linkBroken failure) = final := by
  dsimp only
  exact ⟨rfl, rfl⟩

/-- One JSON object for every outcome. Given a run that ended with link broken, when its
history is examined, then an accepted wallet was connected or its answer was awaited when the
link broke, and that break reported exactly the failure the outcome carries. -/
theorem linkBrokenKeepsWhatFailed {failure} (run : Run p c h (.ended (.linkBroken failure))) :
    ∃ wallet, acceptedWallet h wallet ∧
      ((∃ calls, (⟨.connected wallet calls, .linkBroken failure,
          .printed (.linkBroken failure)⟩ : Entry) ∈ h) ∨
       (∃ elapsed, (⟨.waitingForAnswer wallet elapsed, .linkBroken failure,
          .printed (.linkBroken failure)⟩ : Entry) ∈ h)) := by
  have hi := dataInvariant_run run
  simp only [dataInvariant] at hi
  exact hi.2 failure rfl

/-- Once the result is in, it is kept. Given a decided outcome, when the link finishes closing,
then the run ends and prints that outcome. -/
theorem closedPrintsOutcome :
    step p c (.closing w o) .closed = .ok (.ended o, .printed o) := by
  rfl

/-- The transition table specifies a reason for each refused input. A connect
while a wallet is held is handled by the link, regardless of the address. -/
def refusalFor (state : State) (event : Event) : Option Refusal :=
  match state, event with
  | .ended _, _
  | .starting, .start | .announcing _, .tick | .announcing _, .trackerAnswered
  | .announcing _, .noTrackerAnswered _
  | .waitingForScan _, .tick | .waitingForScan _, .walletConnects ..
  | .connected .., .proceed | .connected .., .walletConnects .. | .connected .., .linkBroken _
  | .waitingForAnswer .., .tick | .waitingForAnswer .., .walletConnects ..
  | .waitingForAnswer .., .linkBroken _ | .waitingForAnswer .., .answerError ..
  | .closing .., .closed | .closing .., .linkBroken _ | .closing .., .walletConnects ..
  | _, .interrupt
  | .waitingForAnswer .., .answerIdentifier ..
  | .waitingForAnswer .., .answerSignature .. => none
  | _, _ => some (.eventOutsideState state event)

/-- One scan carries one request. Given a state and event, when the transition table lists a
refusal, then the step returns exactly that refusal, and conversely. -/
theorem refusedPairs (e : Event) (reason : Refusal) :
    step p c s e = .error reason ↔ refusalFor s e = some reason := by
  constructor
  · intro hr
    cases s <;> cases e <;> step_cases hr <;> rfl
  · intro hr
    cases s <;> cases e <;> cases hr <;> rfl

/-- Exit status groups for the failures of a signature request. Given an outcome, when selecting
its exit status group, then its kind determines the group in the lifecycle table, whatever data
it carries. -/
theorem outcomeGroupTable (result : Outcome) :
    result.group = match result with
      | .identifierReceived .. | .signatureReceived _ => .success
      | .declined .. | .walletCouldNotSign .. => .refusedOrDeclined
      | .walletTimedOut .. | .scanTimedOut _ | .answerTimedOut _ => .timedOut
      | .trackerUnreachable _ | .linkBroken _ => .linkOrNetworkFailure
      | .wrongWallet _ | .unexpectedAnswer _ => .wrongWallet
      | .malformedSignature _ | .signatureDoesNotVerify _ => .unusableSignature
      | .interrupted _ => .interrupted
      | .badUsage .. => .badUsage := by
  cases result <;> rfl

/-- One JSON object for every outcome. Given an outcome, when printing its JSON name, then its
kind determines the exact name in the lifecycle table, whatever data it carries. -/
theorem outcomeNameTable (result : Outcome) :
    result.name = match result with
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
      | .badUsage .. => "bad usage" := by
  cases result <;> rfl

/-- One JSON object for every outcome. Given two outcomes, when comparing their JSON names, then
the names agree exactly when the outcome kinds agree. -/
theorem outcomeNamesDistinguishCases (a b : Outcome) :
    a.name = b.name ↔ a.ctorIdx = b.ctorIdx := by
  cases a <;> cases b <;> simp [Outcome.name, Outcome.ctorIdx]

/-- A repeat connection from the held address is the same wallet. Given a held wallet, when its
address connects again, then the peer sees an acknowledgement and the state stays the same. -/
theorem repeatConnectionAcknowledged (held : holds w s) (peer : Wallet)
    (same : peer.address = w.address) :
    step p c s (.walletConnects peer calls) = .ok (s, .alreadyConnected peer) := by
  cases s <;> simp only [holds] at held <;> subst held <;> simp [step, same] <;> rfl

/-- An answer of the wrong kind ends the wait. Given a pending request, when the wallet replies
with the other kind of result, then the wait ends immediately and closing keeps the reply as an
unexpected answer. -/
theorem wrongKindAnswerCloses {i text value url sig} :
    (p.request = .signature i text →
      step p c (.waitingForAnswer w n) (.answerIdentifier value url) =
        .ok (.closing w (.unexpectedAnswer (.identifier value url)), .none)) ∧
    (p.request = .identifier →
      step p c (.waitingForAnswer w n) (.answerSignature sig) =
        .ok (.closing w (.unexpectedAnswer (.signature sig)), .none)) := by
  constructor <;> intro hreq <;> simp [step, hreq] <;> rfl

/-- The text to sign comes on standard input. Given the input bytes, when checking signature
text, then it is valid exactly when it is nonempty and decodes as UTF-8. -/
theorem validTextIff (text : ByteArray) :
    validText text = true ↔ text.isEmpty = false ∧ String.fromUTF8? text ≠ none := by
  simp [validText, Option.isSome_iff_ne_none]

/-- One scan carries one request. Given either kind of request, when checking the wallet's
offered calls, then the required call is the one named by that request. -/
theorem requestCallMatchesKind (i : Identifier) (text : ByteArray) :
    Request.identifier.call = .identifier ∧ (Request.signature i text).call = .signature := by
  exact ⟨rfl, rfl⟩

/-- The first wallet that connects is served. Given a reachable state holding a wallet,
when the run continues, then it still holds that wallet unless the run has ended. -/
theorem heldWalletPreserved {initial : State} (reachable : Reachable p c initial)
    (held : holds w initial) (later : Trace p c initial h s) :
    holds w s ∨ ∃ result, s = .ended result := by
  refine Trace.invariant (initial := initial) (fun _ s => holds w s ∨ ∃ r, s = .ended r)
    (.inl held) ?_ ?_ later
  · intro _ s e t obs ih hs
    exact heldOrEnded_step ih hs
  · intro _ _ _ _ ih _
    exact ih

/-- Both waits are bounded by command-line parameters; The wait for the trackers is bounded.
Given a reachable state, when the run is announcing, waiting for a scan or waiting for an
answer, then its elapsed time is below the corresponding limit. -/
theorem elapsedBelowLimits (reachable : Reachable p c s) :
    match s with
    | .announcing elapsed => elapsed < p.trackerLimit.val
    | .waitingForScan elapsed => elapsed < p.scanLimit.val
    | .waitingForAnswer _ elapsed => elapsed < p.answerLimit.val
    | _ => True := by
  obtain ⟨_, run⟩ := reachable
  have hi := stateInvariant_run run
  cases s <;> simp only [stateInvariant] at hi ⊢ <;> first | exact hi | exact hi.2 | trivial

end Link
