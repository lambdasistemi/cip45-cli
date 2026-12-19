theorem refutation : ¬ type_of% @offeredCallSendsRequest := by
  intro claim
  exact differ (claim (p := params) (c := checks) (w := wallet) (calls := [.identifier]) (by decide)) (by decide)
