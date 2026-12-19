theorem refutation : ¬ type_of% @unreadableError := by
  intro claim
  exact differ (claim (p := params) (c := checks) (w := wallet) (n := 0) (code := none) (text := "text")
    (by decide)).1 (by decide)
