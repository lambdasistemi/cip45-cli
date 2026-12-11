def rowParams : Parameters := { params with request := .signature "identifier" ByteArray.empty }

theorem refutation : ¬ type_of% @badTextNeverReachesNetwork := by
  intro claim
  exact differ (claim (p := rowParams) (c := checks) rfl (.inl (by decide))).1 (by decide)
