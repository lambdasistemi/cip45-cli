theorem refutation : ¬ type_of% @validStartAnnounces := by
  intro claim
  exact differ (claim (p := params) (c := checks) rfl rfl) (by decide)
