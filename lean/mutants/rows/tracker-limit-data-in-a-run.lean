theorem refutation : ¬ type_of% @trackerUnreachableOnlyIfNoneAnswered := by
  intro claim
  have run : Run params checks _ (.announcing 0) := Trace.empty.go .start rfl
  obtain ⟨⟨_, _, ⟨_, event, _⟩ | ⟨_, _, carried⟩⟩, _⟩ := claim (e := .tick) run (fun _ live => by cases live) rfl
  · cases event
  · revert carried
    decide
