theorem refutation : ¬ type_of% @linkBrokenKeepsWhatFailed := by
  intro claim
  have run : Run params checks _ (.ended (.linkBroken "failure")) :=
    (Trace.empty.go .start rfl).go (.noTrackerAnswered "failure") rfl
  obtain ⟨_, ⟨row, member, _, _, declared⟩, _⟩ := claim run
  simp at member
  rcases member with rfl | rfl <;> cases declared
