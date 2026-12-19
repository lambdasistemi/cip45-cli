theorem refutation : ¬ type_of% @scanLimitHonoured := by
  intro claim
  exact differ (claim (p := params) (c := checks) (n := 0) rfl) (by decide)
