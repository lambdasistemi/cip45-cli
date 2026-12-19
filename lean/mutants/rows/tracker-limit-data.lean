theorem refutation : ¬ type_of% @trackerLimitHonoured := by
  intro claim
  exact differ (claim (p := params) (c := checks) (n := 0) rfl) (by decide)
