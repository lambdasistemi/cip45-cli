theorem refutation : ¬ type_of% @trackerWaitBounded := by
  intro claim
  have run : Run params checks _ (.ended (.interrupted .starting)) := (Trace.empty.go .start rfl).go (.interrupt) rfl
  have left := (claim run).2 [⟨.starting, .start, .none⟩] ⟨.announcing 0, .interrupt, .printed (.interrupted .starting)⟩ [] 0 rfl rfl
  simp at left
