theorem refutation : ¬ type_of% @outcomeNamesDistinguishCases := by
  intro claim
  have same := (claim (.linkBroken "failure") (.trackerUnreachable (.failed "failure"))).1 rfl
  revert same
  decide
