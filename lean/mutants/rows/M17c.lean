theorem refutation : ¬ type_of% @interruptEndsRun := by
  intro claim
  have run : Run params checks _ (.waitingForScan 0) :=
    (Trace.empty.go .start rfl).go .trackerAnswered rfl
  have ends : step params checks (.waitingForScan 0) .interrupt =
      .ok (.ended (.interrupted .waitingForScan), .printed (.interrupted .waitingForScan)) :=
    claim ⟨_, run⟩ rfl
  exact differ ends (by decide)
