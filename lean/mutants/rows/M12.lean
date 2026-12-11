theorem refutation : ¬ type_of% @outcomesMatchRequest := by
  intro claim
  have run : Run params checks _ (.ended (.signatureReceived "signature")) :=
    ((((((Trace.empty.go .start rfl).go .trackerAnswered rfl).go (.walletConnects wallet [.identifier]) rfl).go
      .proceed rfl).go (.answerSignature "signature") rfl).go .closed rfl)
  exact ((claim run).1 rfl "signature").1 rfl
