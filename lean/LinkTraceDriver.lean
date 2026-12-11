import Link.Machine
import Lean.Data.Json

/-!
The trace driver of the link simulator. Imported by nothing; run with
`lake env lean LinkTraceDriver.lean` from `lean/` after `lake build Link.Machine`.

It runs `Link.step` over a boundary grid, seeded traces, and every branch of
every story in `../simulator/link-scenarios/`, and prints one JSON object
through `ToJson` instances only. A refused step is `result: null` with its
refusal. The `Checks` are built from finite decision tables: a value passes
exactly when the table lists it.
-/

open Lean Link

namespace LinkTraceDriver

instance : ToJson ByteArray := ⟨fun b => toJson (b.toList.map UInt8.toNat)⟩
instance : FromJson ByteArray where
  fromJson? j := do
    let ns : List Nat ← fromJson? j
    if ns.all (· < 256) then pure ⟨(ns.map Nat.toUInt8).toArray⟩ else throw "byte out of range"

deriving instance ToJson, FromJson for Link.Wallet, Link.Call, Link.Request, Link.BeforeDecision,
  Link.UnexpectedAnswer, Link.TrackerFailure, Link.Outcome, Link.State, Link.Event, Link.Observation, Link.Refusal

/-- The parameters the step reads; `seed` is not one of them and is fixed. -/
structure ParamsJ where
  request : Request
  argumentsValid : Bool
  scanLimit : Nat
  answerLimit : Nat
  trackerLimit : Nat
  expectedKey : Option String
  callerName : Option String
  trackers : List String
  deriving ToJson, FromJson

def ParamsJ.toParams (p : ParamsJ) : Except String Parameters := do
  if hs : 0 < p.scanLimit then
    if ha : 0 < p.answerLimit then
      if ht : 0 < p.trackerLimit then
        pure { request := p.request, argumentsValid := p.argumentsValid, scanLimit := ⟨p.scanLimit, hs⟩,
               answerLimit := ⟨p.answerLimit, ha⟩, trackerLimit := ⟨p.trackerLimit, ht⟩,
               expectedKey := p.expectedKey, callerName := p.callerName,
               trackers := p.trackers, seed := fun _ => 0 }
      else throw "trackerLimit must be positive"
    else throw "answerLimit must be positive"
  else throw "scanLimit must be positive"

structure VerifyRow where
  key : String
  text : ByteArray
  signature : String
  deriving ToJson, FromJson

structure ChecksJ where
  wellFormedIdentifier : List String
  isHttpUrl : List String
  wellFormedSignature : List String
  verifies : List VerifyRow
  deriving ToJson, FromJson

def ChecksJ.toChecks (c : ChecksJ) : Checks where
  wellFormedIdentifier i := c.wellFormedIdentifier.contains i
  isHttpUrl u := c.isHttpUrl.contains u
  wellFormedSignature s := c.wellFormedSignature.contains s
  verifies k t s := c.verifies.any fun r => r.key == k && r.signature == s && r.text.toList == t.toList

/-- One cell: the inputs `step` reads (params and checks by index), and the Lean's answer. -/
def cell (pi ci : Nat) (p : Parameters) (c : Checks) (s : State) (e : Event) : Json × State :=
  match step p c s e with
  | .ok (t, obs) =>
    (Json.mkObj [("p", toJson pi), ("c", toJson ci), ("state", toJson s), ("event", toJson e),
      ("result", Json.mkObj [("state", toJson t), ("observation", toJson obs)]), ("refusal", Json.null)], t)
  | .error r =>
    (Json.mkObj [("p", toJson pi), ("c", toJson ci), ("state", toJson s), ("event", toJson e),
      ("result", Json.null), ("refusal", toJson r)], s)

/-- Fold events from `starting`, recording every cell, refused ones included. -/
def run (pi ci : Nat) (p : Parameters) (c : Checks) (events : List Event) : List Json :=
  (events.foldl (fun (acc : List Json × State) e =>
    let (j, t) := cell pi ci p c acc.2 e
    (j :: acc.1, t)) ([], .starting)).1.reverse

/-! ## Fixed values of the grid -/

def aid := "EKYLUMmNPZeEs77Zvclf0bSN5IN-mLfLpx2ySb-HDlk4"
def oobi := "http://keria.example:3902/oobi/EKYLUMmNPZeEs77Zvclf0bSN5IN-mLfLpx2ySb-HDlk4/agent/EBo1"
def key := "DAqQ8nP-Kp3kF6g4cS2PZbHvq3VfUAPl1-Xd2w0Q3bMH"
def sig := "0BCh8dV2zKq7nX4pW1eR9tY6uI3oP0aS5dF8gH2jK4lZ7xC1vB9nM3qW6eR2tY8uI0oP4aS7dF1gH5jK9lZ3xC6vA"
def wrongSig := "0BDx9eW3aLr8oY5qX2fS0uZ7vJ4pQ1bT6eG9hI3kL5mA8yD2wC0oN4rX7fS3uZ9vJ1pQ5bT8eG2hI6kL0mA4yD7wB"
def textBytes : ByteArray := "Pay 12.5 ADA to the treasury".toUTF8
def phone : Wallet := ⟨"peer:4f1c2a", "Veridian"⟩
def phoneRenamed : Wallet := ⟨"peer:4f1c2a", "Veridian (renamed)"⟩
def other : Wallet := ⟨"peer:9b0277", "Veridian"⟩

def storyChecks : ChecksJ :=
  { wellFormedIdentifier := [aid], isHttpUrl := [oobi], wellFormedSignature := [sig, wrongSig],
    verifies := [⟨key, textBytes, sig⟩] }
def emptyChecks : ChecksJ := ⟨[], [], [], []⟩

def baseId : ParamsJ :=
  { request := .identifier, argumentsValid := true, scanLimit := 4, answerLimit := 5, trackerLimit := 3,
    expectedKey := none, callerName := none, trackers := ["wss://tracker-a.example"] }
def baseSig : ParamsJ := { baseId with request := .signature aid textBytes, expectedKey := some key, callerName := some "caller" }

def badTexts : List (List Nat) :=
  [[], [0xFF], [0xC0, 0x80], [0xED, 0xA0, 0x80], [0xF4, 0x90, 0x80, 0x80], [0xE2, 0x82], [0x80],
   [0xEF, 0xBF, 0xBF], [0x00], [0xF0, 0x9F, 0x94, 0x91], [0xE0, 0x9F, 0x80], [0xF0, 0x8F, 0x80, 0x80]]

/-- The parameter sets of the grid: index 0 and 1 are the two the states are crossed with. -/
def gridParams : List ParamsJ :=
  [baseId, baseSig, { baseSig with expectedKey := none }, { baseId with argumentsValid := false },
   { baseId with callerName := some "caller" }, { baseId with scanLimit := 1, answerLimit := 1, trackerLimit := 1 },
   { baseId with scanLimit := 9007199254740991, answerLimit := 9007199254740991, trackerLimit := 9007199254740991 }] ++
  badTexts.map (fun t => { baseSig with request := .signature aid ⟨(t.map Nat.toUInt8).toArray⟩ }) ++
  badTexts.map (fun t => { baseSig with request := .signature aid ⟨(t.map Nat.toUInt8).toArray⟩, argumentsValid := false })

def outcomes : List Outcome :=
  [.identifierReceived aid oobi, .signatureReceived sig, .declined 2 "no", .answerTimedOut 3, .wrongWallet "Veridian",
   .interrupted .waitingForAnswer, .linkBroken "connection closed"]

def calls : List (List Call) := [[], [.identifier], [.signature], [.identifier, .signature]]

/-- Each clock at zero, two below, one below and at its own limit. -/
def states (tracker scan answer : Nat) : List State :=
  [.starting] ++
  [0, tracker - 2, tracker - 1, tracker].map .announcing ++
  [0, scan - 2, scan - 1, scan].map .waitingForScan ++
  calls.map (.connected phone) ++
  [0, answer - 2, answer - 1, answer].map (.waitingForAnswer phone) ++
  outcomes.map (.closing phone) ++
  [.ended (.declined 2 "no"), .ended (.linkBroken "connection closed")]

def events : List Event :=
  [.start, .trackerAnswered, .noTrackerAnswered "no tracker answered", .walletConnects phone [.identifier, .signature],
   .walletConnects other [.identifier], .walletConnects phoneRenamed [], .proceed, .tick,
   .answerIdentifier aid oobi, .answerIdentifier "not-an-identifier" oobi, .answerIdentifier aid "keria.example/oobi",
   .answerSignature sig, .answerSignature wrongSig, .answerSignature "hello",
   .answerError (some 1) "t", .answerError (some 2) "t", .answerError (some 3) "t", .answerError (some 0) "t",
   .answerError (some 4) "t", .answerError (some (-1)) "t", .answerError none "t",
   .linkBroken "connection closed", .closed, .interrupt]

/-! ## Seeded traces: a linear congruential generator over the event list -/

def lcg (x : Nat) : Nat := (x * 1103515245 + 12345) % 2147483648

def seededEvents (seed len : Nat) : List Event :=
  (List.range len).foldl (fun (acc : List Event × Nat) _ =>
    let x := lcg acc.2
    let e := events.getD (x / 65536 % events.length) .tick
    (acc.1 ++ [e], x)) ([], seed) |>.1

/-! ## Stories: every branch of every scenario file, folded from `starting` -/

def eventsOf (steps : Array Json) : List Event :=
  steps.toList.filterMap fun st =>
    match st.getObjVal? "event" with
    | .ok j => match (fromJson? j : Except String Event) with
      | .ok e => some e
      | .error _ => none
    | .error _ => none

def storyJson (base : Nat) (j : Json) : Except String (Json × List ParamsJ × List ChecksJ) := do
  let pj : ParamsJ ← fromJson? (← j.getObjVal? "params")
  let cj : ChecksJ ← fromJson? (← j.getObjVal? "checks")
  let p ← pj.toParams
  let steps ← (← j.getObjVal? "steps").getArr?
  let trunk := eventsOf steps
  let forks := match j.getObjVal? "forks" with
    | .ok f => (f.getArr?.toOption.getD #[]).toList
    | .error _ => []
  let mut ps : List ParamsJ := [pj]
  let mut cs : List ChecksJ := [cj]
  let mut branches : List Json := [Json.mkObj [("id", "trunk"), ("p", toJson base), ("c", toJson base),
    ("cells", Json.arr (run base base p cj.toChecks trunk).toArray)]]
  for fk in forks do
    let id ← fk.getObjVal? "id"
    let at_ : Int ← fromJson? (← fk.getObjVal? "at")
    let fsteps := eventsOf (← (← fk.getObjVal? "steps").getArr?)
    if at_ < 0 then
      let fpj : ParamsJ := (fk.getObjVal? "params" >>= fromJson?).toOption.getD pj
      let fcj : ChecksJ := (fk.getObjVal? "checks" >>= fromJson?).toOption.getD cj
      let fp ← fpj.toParams
      let idx := base + ps.length
      ps := ps ++ [fpj]; cs := cs ++ [fcj]
      branches := branches ++ [Json.mkObj [("id", id), ("p", toJson idx), ("c", toJson idx),
        ("cells", Json.arr (run idx idx fp fcj.toChecks fsteps).toArray)]]
    else
      let prefix_ := (steps.toList.take (at_.toNat + 1))
      let evs := eventsOf prefix_.toArray ++ fsteps
      branches := branches ++ [Json.mkObj [("id", id), ("p", toJson base), ("c", toJson base),
        ("cells", Json.arr (run base base p cj.toChecks evs).toArray)]]
  let story ← j.getObjVal? "story"
  pure (Json.mkObj [("story", story), ("branches", Json.arr branches.toArray)], ps, cs)

def main : IO Unit := do
  let dir : System.FilePath := ".." / "simulator" / "link-scenarios"
  let entries ← dir.readDir
  let files := (entries.map (·.path)).filter (·.extension == some "json") |>.qsort (·.toString < ·.toString)
  -- the grid
  let gp := gridParams
  let checksTable : List ChecksJ := [storyChecks, emptyChecks]
  let mut grid : Array Json := #[]
  for (pj, pi) in gp.zipIdx do
    let p ← IO.ofExcept pj.toParams
    let crossed := pi < 2 || pi == 5 || pi == 6
    let sts := if crossed then states pj.trackerLimit pj.scanLimit pj.answerLimit else [.starting]
    let evs := if crossed then events else [.start, .interrupt, .tick]
    for s in sts do
      for e in evs do
        grid := grid.push (cell pi 0 p storyChecks.toChecks s e).1
        let answer := match e with
          | .answerIdentifier .. | .answerSignature _ => true
          | _ => false
        if pi < 2 && answer then grid := grid.push (cell pi 1 p emptyChecks.toChecks s e).1
  -- seeded traces
  let mut traces : Array Json := #[]
  for seed in List.range 24 do
    for pi in [0, 1, 5] do
      let pj := gp.getD pi baseId
      let p ← IO.ofExcept pj.toParams
      let evs := seededEvents (seed * 7919 + pi) 40
      traces := traces.push (Json.mkObj [("seed", toJson seed), ("p", toJson pi), ("c", toJson 0),
        ("cells", Json.arr (run pi 0 p storyChecks.toChecks evs).toArray)])
  -- stories
  let mut params : List ParamsJ := gp
  let mut checks : List ChecksJ := checksTable
  let mut stories : Array Json := #[]
  for f in files do
    let text ← IO.FS.readFile f
    let j ← IO.ofExcept (Json.parse text)
    -- a story's own parameter sets are appended to both tables at the same index
    while checks.length < params.length do checks := checks ++ [storyChecks]
    while params.length < checks.length do params := params ++ [baseId]
    let (sj, ps, cs) ← IO.ofExcept (storyJson params.length j)
    params := params ++ ps; checks := checks ++ cs
    stories := stories.push sj
  IO.println (Json.mkObj [("schema", "cip45-cli link corpus"), ("version", toJson (1 : Nat)),
    ("source", "lean/Link/Machine.lean step"),
    ("params", toJson params), ("checks", toJson checks), ("grid", Json.arr grid),
    ("traces", Json.arr traces), ("stories", Json.arr stories)]).compress

end LinkTraceDriver

#eval LinkTraceDriver.main
