theorem refutation : ¬ type_of% @interruptEndsRun := by
  intro claim
  have ends : step params checks .starting .interrupt =
      .ok (.ended (.interrupted .starting), .printed (.interrupted .starting)) :=
    claim ⟨_, .empty⟩ rfl
  exact differ ends (by decide)
