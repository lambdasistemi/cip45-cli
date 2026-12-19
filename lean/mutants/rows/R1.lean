theorem refutation : ¬ type_of% @wrongKindAnswerCloses := by
  intro claim
  exact differ ((claim (p := params) (c := checks) (w := wallet) (n := 0) (i := "identifier") (text := text)
    (value := "identifier") (url := "oobi") (sig := "signature")).2 rfl) (by decide)
