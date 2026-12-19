theorem refutation : ¬ type_of% @answerLimitHonoured := by
  intro claim
  exact differ (claim (p := params) (c := checks) (w := wallet) (n := 0) rfl).1 (by decide)
