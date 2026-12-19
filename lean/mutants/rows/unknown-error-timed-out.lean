theorem refutation : ¬ type_of% @walletErrorDataKept := by
  intro claim
  have run : Run params checks _ (.ended (.walletTimedOut 3 "text")) :=
    ((((((Trace.empty.go .start rfl).go .trackerAnswered rfl).go (.walletConnects wallet [.identifier]) rfl).go
      .proceed rfl).go (.answerError none "text") rfl).go .closed rfl)
  obtain ⟨_, _, _, member⟩ := claim run (.inr (.inr rfl))
  simp at member
