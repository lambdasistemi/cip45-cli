def rowParams : Parameters := { params with callerName := some "caller" }

theorem refutation : ¬ type_of% @approvalScreenDeclaration := by
  intro claim
  exact differ (claim (p := rowParams) (c := checks) (n := 0) (w := wallet) (calls := [])) (by decide)
