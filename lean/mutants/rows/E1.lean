theorem refutation : ¬ type_of% @elapsedBelowLimits := by
  intro claim
  have run : Run params checks _ (.waitingForScan 1) :=
    ((Trace.empty.go .start rfl).go .trackerAnswered rfl).go .tick rfl
  have below : 1 < params.scanLimit.val := claim ⟨_, run⟩
  revert below
  decide
