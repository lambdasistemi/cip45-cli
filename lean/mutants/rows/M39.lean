def rowParams : Parameters := { params with request := signing }

theorem refutation : ¬ type_of% @wrongKindAnswerCloses := by
  intro claim
  exact differ ((claim (p := rowParams) (c := checks) (w := wallet) (n := 0) (value := "identifier")
    (url := "oobi") (sig := "signature")).1 rfl) (by decide)
