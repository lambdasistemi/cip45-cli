def rowParams : Parameters := { params with trackerLimit := limit 2 }

theorem refutation : ¬ type_of% @announcingEndsWithinLimit := by
  intro claim
  have run : Run rowParams checks _ (.announcing 0) := Trace.empty.go .start rfl
  obtain ⟨_, ⟨_, _, advanced, _⟩ | ⟨event, _⟩ | ⟨_, ended, _⟩ | ⟨event, _⟩⟩ :=
    claim (e := .tick) ⟨_, run⟩ rfl
  · cases advanced
  · cases event
  · cases ended
  · cases event
