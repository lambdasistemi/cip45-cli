theorem refutation : ¬ type_of% @outcomeGroupTable := by
  intro claim
  have grouped := claim (.scanTimedOut 1)
  revert grouped
  decide
