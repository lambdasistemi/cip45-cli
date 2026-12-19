theorem refutation : ¬ type_of% @approvalScreenDeclaration := by
  intro claim
  exact differ (claim (p := params) (c := checks) (n := 0) (w := wallet) (calls := [])) (by decide)
