theorem refutation : ¬ type_of% @trackerAnswerStartsScan := by
  intro claim
  exact differ (claim (p := params) (c := checks) (n := 1)) (by decide)
