def rowChecks : Checks := { checks with isHttpUrl := fun _ => false }

theorem refutation : ¬ type_of% @unreadableIdentifier := by
  intro claim
  exact differ (claim (p := params) (c := rowChecks) (w := wallet) (n := 0) (i := "identifier") (url := "oobi")
    rfl (.inr rfl)).1 (by decide)
