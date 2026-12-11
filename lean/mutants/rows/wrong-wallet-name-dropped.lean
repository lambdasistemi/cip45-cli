theorem refutation : ¬ type_of% @missingCall := by
  intro claim
  exact differ (claim (p := params) (c := checks) (w := wallet) (calls := []) (by simp)).1 (by decide)
