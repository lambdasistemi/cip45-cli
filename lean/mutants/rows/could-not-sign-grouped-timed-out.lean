theorem refutation : ¬ type_of% @walletErrorsToldApart := by
  intro claim
  have grouped := (claim (p := params) (c := checks) (w := wallet) (n := 0) "text").2.2.2
  revert grouped
  decide
