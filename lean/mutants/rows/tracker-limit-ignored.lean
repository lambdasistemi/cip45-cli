theorem refutation : ¬ type_of% @everyRunEnds := by
  intro claim
  obtain ⟨i, bound, result, ended⟩ := claim (p := params) (c := checks) ⟨_, .empty⟩ (fun _ live => by cases live)
    drivingChoice (fun i st _ live => drivingChoice_drives i st live)
  have live : ∀ i, i ≤ 8 → isEnded (drive params checks drivingChoice .starting i) = false := by
    decide
  have stillLive := live i bound
  rw [ended] at stillLive
  cases stillLive
