theorem refutation : ¬ type_of% @trackerWaitBounded := by
  intro claim
  have run : Run params checks _ (.ended (.linkBroken "failure")) := (Trace.empty.go .start rfl).go (.noTrackerAnswered "failure") rfl
  have left := (claim run).2 [⟨.starting, .start, .none⟩] ⟨.announcing 0, .noTrackerAnswered "failure", .printed (.linkBroken "failure")⟩ [] 0 rfl rfl
  simp at left
