theorem refutation : ¬ type_of% @identifierAccepted := by
  intro claim
  exact differ (claim (p := params) (c := checks) (w := wallet) (n := 0) (i := "identifier") (url := "oobi")
    rfl rfl rfl) (by decide)
