theorem refutation : ¬ type_of% @decidedOutcomeKept := by
  intro claim
  exact differ (claim (p := params) (c := checks) (w := wallet) (o := .wrongWallet "wallet") (e := .interrupt)
    (.inl rfl)) (by decide)
