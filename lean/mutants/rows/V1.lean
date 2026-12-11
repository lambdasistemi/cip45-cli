theorem refutation : ¬ type_of% @validTextIff := by
  intro claim
  have valid := (claim text).2 ⟨by decide, by decide⟩
  revert valid
  decide
