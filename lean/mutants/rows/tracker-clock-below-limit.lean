theorem refutation : ¬ type_of% @elapsedBelowLimits := by
  intro claim
  have run : Run params checks _ (.announcing 1) := (Trace.empty.go .start rfl).go .tick rfl
  have below : 1 < params.trackerLimit.val := claim ⟨_, run⟩
  revert below
  decide
