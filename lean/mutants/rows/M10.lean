def rowParams : Parameters := { params with request := signing }

def rowChecks : Checks := { checks with wellFormedSignature := fun _ => false }

theorem refutation : ¬ type_of% @malformedSignature := by
  intro claim
  exact differ (claim (p := rowParams) (c := rowChecks) (w := wallet) (n := 0) (sig := "signature") rfl rfl).1
    (by decide)
