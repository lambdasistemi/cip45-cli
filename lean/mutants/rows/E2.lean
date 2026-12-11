theorem refutation : ¬ type_of% @elapsedBelowLimits := by
  intro claim
  have run : Run params checks _ (.waitingForAnswer wallet 1) :=
    (((((Trace.empty.go .start rfl).go .trackerAnswered rfl).go (.walletConnects wallet [.identifier]) rfl).go
      .proceed rfl).go .tick rfl)
  have below : 1 < params.answerLimit.val := claim ⟨_, run⟩
  revert below
  decide
