theorem refutation : ¬ type_of% @trackerUnreachableOnlyIfNoneAnswered := by
  intro claim
  have run : Run params checks _ (.waitingForScan 0) := (Trace.empty.go .start rfl).go .trackerAnswered rfl
  obtain ⟨⟨_, announcing, _⟩, _⟩ := claim (e := .tick) run (fun _ live => by cases live) rfl
  cases announcing
