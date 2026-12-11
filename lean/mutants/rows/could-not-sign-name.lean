theorem refutation : ¬ type_of% @outcomeNamesDistinguishCases := by
  intro claim
  have same := (claim (.walletCouldNotSign 1 "text") (.declined 2 "text")).1 rfl
  revert same
  decide
