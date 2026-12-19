def rowParams : Parameters := { params with request := signing }

theorem refutation : ¬ type_of% @oneRequestPerRun := by
  intro claim
  have run : Run rowParams checks _ (.waitingForAnswer wallet 0) :=
    ((((Trace.empty.go .start rfl).go .trackerAnswered rfl).go (.walletConnects wallet [.signature]) rfl).go
      .proceed rfl)
  have counted := claim run
  revert counted
  decide
