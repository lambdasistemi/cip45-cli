theorem refutation : ¬ type_of% @outcomeNameTable := by
  intro claim
  have named := claim (.declined 2 "text")
  revert named
  decide
