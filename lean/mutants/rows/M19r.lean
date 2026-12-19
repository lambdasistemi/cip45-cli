theorem refutation : ¬ type_of% @openLinkClosedBeforeResult := by
  intro claim
  have run : Run params checks _ (.connected wallet []) :=
    ((Trace.empty.go .start rfl).go .trackerAnswered rfl).go (.walletConnects wallet []) rfl
  have closing := claim (w := wallet) (e := .interrupt) run ⟨[], .inl rfl⟩ (fun _ live => by cases live) rfl
    (fun _ broken => by cases broken)
  cases closing
