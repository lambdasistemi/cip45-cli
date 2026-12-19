theorem refutation : ¬ type_of% @heldWalletPreserved := by
  intro claim
  have run : Run params checks _ (.connected wallet []) :=
    ((Trace.empty.go .start rfl).go .trackerAnswered rfl).go (.walletConnects wallet []) rfl
  have later : Trace params checks (.connected wallet []) _ (.closing { wallet with name := "wallet!" } (.wrongWallet "wallet")) :=
    Trace.empty.go .proceed rfl
  rcases claim ⟨_, run⟩ (w := wallet) rfl later with held | ⟨_, ended⟩
  · have same : { wallet with name := "wallet!" } = wallet := held
    revert same
    decide
  · cases ended
