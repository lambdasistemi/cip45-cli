theorem refutation : ¬ type_of% @repeatConnectionAcknowledged := by
  intro claim
  exact differ (claim (p := params) (c := checks) (s := .closing wallet (.wrongWallet "wallet")) (w := wallet)
    (calls := []) rfl wallet rfl) (by decide)
