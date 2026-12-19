theorem refutation : ¬ type_of% @heldWalletPreserved := by
  intro claim
  have run : Run params checks _ (.closing wallet (.wrongWallet "wallet")) :=
    (((Trace.empty.go .start rfl).go .trackerAnswered rfl).go (.walletConnects wallet []) rfl).go .proceed rfl
  have later : Trace params checks (.closing wallet (.wrongWallet "wallet")) _
      (.closing other (.wrongWallet "wallet")) :=
    Trace.empty.go (.walletConnects other []) rfl
  rcases claim ⟨_, run⟩ (w := wallet) rfl later with held | ⟨_, ended⟩
  · have same : other = wallet := held
    revert same
    decide
  · cases ended
