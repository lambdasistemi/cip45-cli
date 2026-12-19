theorem refutation : ¬ type_of% @heldWalletPreserved := by
  intro claim
  have run : Run params checks _ (.connected wallet []) :=
    ((Trace.empty.go .start rfl).go .trackerAnswered rfl).go (.walletConnects wallet []) rfl
  have later : Trace params checks (.connected wallet []) _ (.connected other []) :=
    Trace.empty.go (.walletConnects other []) rfl
  rcases claim ⟨_, run⟩ (w := wallet) rfl later with held | ⟨_, ended⟩
  · have same : other = wallet := held
    revert same
    decide
  · cases ended
