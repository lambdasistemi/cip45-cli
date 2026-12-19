theorem refutation : ¬ type_of% @interruptEndsRun := by
  intro claim
  have run : Run params checks _ (.waitingForAnswer wallet 0) :=
    ((((Trace.empty.go .start rfl).go .trackerAnswered rfl).go (.walletConnects wallet [.identifier]) rfl).go
      .proceed rfl)
  have ends : step params checks (.waitingForAnswer wallet 0) .interrupt =
      .ok (.closing wallet (.interrupted .waitingForAnswer), .none) := (claim ⟨_, run⟩ rfl).1
  exact differ ends (by decide)
