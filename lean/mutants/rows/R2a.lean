theorem refutation : ¬ type_of% @firstWalletServed := by
  intro claim
  exact differ (claim (p := params) (c := checks) (s := .closing wallet (.wrongWallet "wallet")) (w := wallet)
    (calls := []) rfl other (by decide)) (by decide)
