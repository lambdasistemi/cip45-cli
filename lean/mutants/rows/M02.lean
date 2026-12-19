theorem refutation : ¬ type_of% @everyRunEnds := by
  intro claim
  have run : Run params checks _ (.waitingForAnswer wallet 0) :=
    ((((Trace.empty.go .start rfl).go .trackerAnswered rfl).go (.walletConnects wallet [.identifier]) rfl).go
      .proceed rfl)
  obtain ⟨i, bound, result, ended⟩ := claim ⟨_, run⟩ (fun _ live => by cases live) drivingChoice
    (fun i st _ live => drivingChoice_drives i st live)
  have live : ∀ i, i ≤ 8 → isEnded (drive params checks drivingChoice (.waitingForAnswer wallet 0) i) = false := by
    decide
  have stillLive := live i bound
  rw [ended] at stillLive
  cases stillLive
