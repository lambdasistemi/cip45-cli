theorem refutation : ¬ type_of% @closedPrintsOutcome := by
  intro claim
  exact differ (claim (p := params) (c := checks) (w := wallet) (o := .wrongWallet "wallet")) (by decide)
