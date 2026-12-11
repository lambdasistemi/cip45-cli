def rowParams : Parameters := { params with request := .signature "identifier" ⟨#[0xff]⟩ }

theorem refutation : ¬ type_of% @badTextNeverReachesNetwork := by
  intro claim
  exact differ (claim (p := rowParams) (c := checks) rfl (.inr (by decide))).1 (by decide)
