theorem refutation : ¬ type_of% @repeatConnectionAcknowledged := by
  intro claim
  exact differ (claim (p := params) (c := checks) (s := .connected wallet []) (w := wallet) (calls := [])
    rfl { wallet with name := "renamed" } rfl) (by decide)
