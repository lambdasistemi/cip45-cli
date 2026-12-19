theorem refutation : ¬ type_of% @openLinkClosedBeforeResult := by
  intro claim
  have run : Run params checks _ (.closing { wallet with name := "wallet!" } (.wrongWallet "wallet")) :=
    (((Trace.empty.go .start rfl).go .trackerAnswered rfl).go (.walletConnects wallet []) rfl).go .proceed rfl
  have closing := claim (w := wallet) (e := .closed) run
    ⟨[], .inr ⟨⟨.connected wallet [], .proceed, .none⟩, by simp, rfl⟩⟩ (fun _ live => by cases live) rfl
    (fun _ broken => by cases broken)
  revert closing
  decide
