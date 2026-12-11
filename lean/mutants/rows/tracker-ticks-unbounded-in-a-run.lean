def rowParams : Parameters := { params with trackerLimit := limit 1 }

theorem refutation : ¬ type_of% @trackerWaitBounded := by
  intro claim
  have run : Run rowParams checks _ (.announcing 2) := ((Trace.empty.go .start rfl).go .tick rfl).go .tick rfl
  have bounded := (claim run).1
  revert bounded
  decide
