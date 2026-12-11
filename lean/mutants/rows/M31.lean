def rowParams : Parameters := { params with request := signing }

theorem refutation : ¬ type_of% @signatureAccepted := by
  intro claim
  exact differ (claim (p := rowParams) (c := checks) (w := wallet) (n := 0) (sig := "signature")
    rfl rfl (fun _ absent => by cases absent)) (by decide)
