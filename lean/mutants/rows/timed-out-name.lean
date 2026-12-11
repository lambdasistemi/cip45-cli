theorem refutation : ¬ type_of% @outcomeNameTable := by
  intro claim
  have named := claim (.walletTimedOut 3 "text")
  revert named
  decide
