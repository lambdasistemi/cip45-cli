theorem refutation : ¬ type_of% @noTrackerEndsRun := by
  intro claim
  exact differ (claim (p := params) (c := checks) (n := 0) (reported := "failure")) (by decide)
