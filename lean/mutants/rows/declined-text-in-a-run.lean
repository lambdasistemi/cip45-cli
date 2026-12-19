theorem refutation : ¬ type_of% @walletErrorDataKept := by
  intro claim
  have run : Run params checks _ (.ended (.declined 2 "")) :=
    ((((((Trace.empty.go .start rfl).go .trackerAnswered rfl).go (.walletConnects wallet [.identifier]) rfl).go
      .proceed rfl).go (.answerError (some 2) "text") rfl).go .closed rfl)
  obtain ⟨_, _, _, member⟩ := claim run (.inl rfl)
  simp at member
