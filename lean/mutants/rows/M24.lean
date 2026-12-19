def rowParams : Parameters := { params with argumentsValid := false }

theorem refutation : ¬ type_of% @invalidArgumentsEndRun := by
  intro claim
  exact differ (claim (p := rowParams) (c := checks) rfl) (by decide)
