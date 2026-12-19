theorem refutation : ¬ type_of% @brokenLinkEndsRun := by
  intro claim
  exact differ (claim (p := params) (c := checks) (w := wallet) (calls := []) (n := 0)
    (failure := "failure")).1 (by decide)
