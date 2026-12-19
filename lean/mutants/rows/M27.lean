def rowParams : Parameters := { params with scanLimit := limit 2 }

theorem refutation : ¬ type_of% @scanTickBelowLimit := by
  intro claim
  exact differ (claim (p := rowParams) (c := checks) (n := 0) (by decide)) (by decide)
