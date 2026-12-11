def rowParams : Parameters := { params with answerLimit := limit 2 }

theorem refutation : ¬ type_of% @answerTickBelowLimit := by
  intro claim
  exact differ (claim (p := rowParams) (c := checks) (w := wallet) (n := 0) (by decide)) (by decide)
