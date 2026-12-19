theorem refutation : ¬ type_of% @walletErrorsToldApart := by
  intro claim
  exact differ (claim (p := params) (c := checks) (w := wallet) (n := 0) "text").2.2.1 (by decide)
