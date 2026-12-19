import Link.Statements
import Lean

/-!
The theorem list of the link simulator. Imported by nothing; run with
`lake env lean LinkTheorems.lean` from `lean/` after `lake build Link.Statements`.

It reads the compiled environment, not the source text: every theorem whose
declaration lives in the module `Link.Statements`, whatever its modifiers or
attributes, with its name relative to the namespace `Link`, the line of its
name, its docstring, and whether it is private or protected.
Every theorem command records where it starts; a theorem with no such range is
one Lean generated (a proof abstracted out of another proof, or an equation of a
structure), listed by name apart. It also lists the section headings
(`/-! … -/`) of that module with their lines. Both lists are in file order,
printed as one JSON object.
-/

open Lean

namespace LinkTheorems

def statementsModule : Name := `Link.Statements

def relativeName (n : Name) : Name :=
  (privateToUserName? n |>.getD n).replacePrefix `Link .anonymous

def theoremsOf (env : Environment) : CoreM (Array (Nat × Json) × Array String) := do
  let some mod := env.getModuleIdx? statementsModule
    | throwError "the module {statementsModule} is not imported"
  let mut out : Array (Nat × Json) := #[]
  let mut generated : Array String := #[]
  for (n, ci) in env.constants.map₁.toList do
    unless env.getModuleIdxFor? n == some mod do continue
    let .thmInfo _ := ci | continue
    match ← findDeclarationRanges? n with
    | none => generated := generated.push (relativeName n).toString
    | some ranges =>
      let doc ← findDocString? env n
      let line := ranges.selectionRange.pos.line
      out := out.push (line, Json.mkObj [
        ("name", toJson (relativeName n).toString),
        ("line", toJson line),
        ("doc", match doc with | some d => toJson d | none => Json.null),
        ("private", toJson (isPrivateName n)),
        ("protected", toJson (isProtected env n))])
  return (out.qsort (fun a b => a.1 < b.1), generated.qsort (· < ·))

def sectionsOf (env : Environment) : CoreM (Array Json) := do
  let some docs := getModuleDoc? env statementsModule
    | throwError "the module {statementsModule} has no module documentation"
  let sorted := docs.qsort (fun a b => a.declarationRange.pos.line < b.declarationRange.pos.line)
  return sorted.map fun d => Json.mkObj [
    ("line", toJson d.declarationRange.pos.line),
    ("doc", toJson d.doc)]

def main : CoreM Unit := do
  let env ← getEnv
  let (thms, generated) ← theoremsOf env
  let secs ← sectionsOf env
  IO.println (Json.mkObj [("schema", "cip45-cli link theorems"), ("version", toJson (1 : Nat)),
    ("source", "lean/Link/Statements.lean"),
    ("generated", toJson generated),
    ("sections", Json.arr secs),
    ("theorems", Json.arr (thms.map (·.2)))]).pretty

end LinkTheorems

#eval LinkTheorems.main
