theorem refutation : ¬ type_of% @repeatConnectionAcknowledged := by
  intro claim
  exact differ (claim (p := params) (c := checks) (s := .waitingForAnswer wallet 1) (w := wallet) (calls := [])
    rfl wallet rfl) (by decide)
