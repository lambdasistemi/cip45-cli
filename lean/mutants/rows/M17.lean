theorem refutation : ¬ type_of% @interruptEndsRun := by
  intro claim
  have run : Run params checks _ (.announcing 0) := Trace.empty.go .start rfl
  have ends : step params checks (.announcing 0) .interrupt =
      .ok (.ended (.interrupted .announcing), .printed (.interrupted .announcing)) :=
    claim ⟨_, run⟩ rfl
  exact differ ends (by decide)
