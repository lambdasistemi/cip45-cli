def rowParams : Parameters := { params with request := signing, expectedKey := some "key" }

def rowChecks : Checks := { checks with verifies := fun _ _ _ => false }

theorem refutation : ¬ type_of% @signatureDoesNotVerify := by
  intro claim
  exact differ (claim (p := rowParams) (c := rowChecks) (w := wallet) (n := 0) (sig := "signature")
    rfl rfl rfl rfl).1 (by decide)
