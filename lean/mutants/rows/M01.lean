theorem refutation : ¬ type_of% @exactlyOneOutcome := by
  intro claim
  have run : Run { params with argumentsValid := false } checks _ _ := Trace.empty.go .start rfl
  have printedAgain := (claim run).2 .tick
  cases printedAgain
