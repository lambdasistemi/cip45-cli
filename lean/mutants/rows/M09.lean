def rowParams : Parameters := { params with request := signing, expectedKey := some "key" }

def rowChecks : Checks := { checks with verifies := fun _ _ _ => false }

theorem refutation : ¬ type_of% @signatureChecked := by
  intro claim
  have run : Run rowParams rowChecks _ (.ended (.signatureReceived "signature")) :=
    ((((((Trace.empty.go .start rfl).go .trackerAnswered rfl).go (.walletConnects wallet [.signature]) rfl).go
      .proceed rfl).go (.answerSignature "signature") rfl).go .closed rfl)
  obtain ⟨_, _, _, _, _, _, verified⟩ := claim run
  cases verified "key" rfl
