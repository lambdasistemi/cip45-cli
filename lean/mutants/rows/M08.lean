def rowChecks : Checks := { checks with wellFormedIdentifier := fun _ => false }

theorem refutation : ¬ type_of% @successOnlyWithResult := by
  intro claim
  have run : Run params rowChecks _ (.ended (.identifierReceived "identifier" "oobi")) :=
    ((((((Trace.empty.go .start rfl).go .trackerAnswered rfl).go (.walletConnects wallet [.identifier]) rfl).go
      .proceed rfl).go (.answerIdentifier "identifier" "oobi") rfl).go .closed rfl)
  obtain ⟨_, _, ⟨_, _, _, _, wellFormed, _⟩ | ⟨_, _, _, request, _⟩⟩ := claim run rfl
  · cases wellFormed
  · cases request
