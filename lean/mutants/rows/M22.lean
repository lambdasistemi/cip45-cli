theorem refutation : ¬ type_of% @exitGroupsDistinctAndComplete := by
  intro claim
  rcases (claim.1 (.declined 2 "text")).1 rfl with ⟨_, _, named⟩ | ⟨_, named⟩ <;> cases named
