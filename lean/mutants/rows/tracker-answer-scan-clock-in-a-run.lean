theorem refutation : ¬ type_of% @trackerWaitBounded := by
  intro claim
  have run : Run params checks _ (.waitingForScan 1) := (Trace.empty.go .start rfl).go (.trackerAnswered) rfl
  have left := (claim run).2 [⟨.starting, .start, .none⟩] ⟨.announcing 0, .trackerAnswered, .none⟩ [] 0 rfl rfl
  simp at left
