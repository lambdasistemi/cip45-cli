theorem refutation : ¬ type_of% @refusedPairs := by
  intro claim
  exact differ ((claim (p := params) (c := checks) (s := .waitingForScan 0) (.linkBroken "failure")
    (.eventOutsideState (.waitingForScan 0) (.linkBroken "failure"))).2 rfl) (by decide)
