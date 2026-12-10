# Theorems of the link

## Reading the statements

The Lean model follows one run from its arguments to its printed outcome. Each statement below names the decision it expresses. The statements build with placeholders for their proofs.

| Lean statement | Decision |
|---|---|
| [`exactlyOneOutcome`](https://github.com/lambdasistemi/cip45-cli/blob/main/lean/Link/Statements.lean#L64) | [One JSON object for every outcome](design/decisions.md#one-json-object-for-every-outcome) |
| [`everyRunEnds`](https://github.com/lambdasistemi/cip45-cli/blob/main/lean/Link/Statements.lean#L69) | [Both waits are bounded by command-line parameters](design/decisions.md#both-waits-are-bounded-by-command-line-parameters) |
| [`scanLimitHonoured`](https://github.com/lambdasistemi/cip45-cli/blob/main/lean/Link/Statements.lean#L77) | [Both waits are bounded by command-line parameters](design/decisions.md#both-waits-are-bounded-by-command-line-parameters) |
| [`answerLimitHonoured`](https://github.com/lambdasistemi/cip45-cli/blob/main/lean/Link/Statements.lean#L83) | [Both waits are bounded by command-line parameters](design/decisions.md#both-waits-are-bounded-by-command-line-parameters) |
| [`oneRequestPerRun`](https://github.com/lambdasistemi/cip45-cli/blob/main/lean/Link/Statements.lean#L90) | [One scan carries one request](design/decisions.md#one-scan-carries-one-request) |
| [`firstWalletServed`](https://github.com/lambdasistemi/cip45-cli/blob/main/lean/Link/Statements.lean#L94) | [The first wallet that connects is served](design/decisions.md#the-first-wallet-that-connects-is-served) |
| [`missingCall`](https://github.com/lambdasistemi/cip45-cli/blob/main/lean/Link/Statements.lean#L99) | [One JSON object for every outcome](design/decisions.md#one-json-object-for-every-outcome) |
| [`successOnlyWithResult`](https://github.com/lambdasistemi/cip45-cli/blob/main/lean/Link/Statements.lean#L106) | [One JSON object for every outcome](design/decisions.md#one-json-object-for-every-outcome) |
| [`signatureChecked`](https://github.com/lambdasistemi/cip45-cli/blob/main/lean/Link/Statements.lean#L116) | [What is checked before a signature is printed](design/decisions.md#what-is-checked-before-a-signature-is-printed) · [Exit status groups for the failures of a signature request](design/decisions.md#exit-status-groups-for-the-failures-of-a-signature-request) |
| [`malformedSignature`](https://github.com/lambdasistemi/cip45-cli/blob/main/lean/Link/Statements.lean#L122) | [What is checked before a signature is printed](design/decisions.md#what-is-checked-before-a-signature-is-printed) · [Exit status groups for the failures of a signature request](design/decisions.md#exit-status-groups-for-the-failures-of-a-signature-request) |
| [`signatureDoesNotVerify`](https://github.com/lambdasistemi/cip45-cli/blob/main/lean/Link/Statements.lean#L130) | [What is checked before a signature is printed](design/decisions.md#what-is-checked-before-a-signature-is-printed) · [Exit status groups for the failures of a signature request](design/decisions.md#exit-status-groups-for-the-failures-of-a-signature-request) |
| [`outcomesMatchRequest`](https://github.com/lambdasistemi/cip45-cli/blob/main/lean/Link/Statements.lean#L138) | [One scan carries one request](design/decisions.md#one-scan-carries-one-request) |
| [`walletErrorsToldApart`](https://github.com/lambdasistemi/cip45-cli/blob/main/lean/Link/Statements.lean#L145) | [One JSON object for every outcome](design/decisions.md#one-json-object-for-every-outcome) · [Exit status groups for the failures of a signature request](design/decisions.md#exit-status-groups-for-the-failures-of-a-signature-request) |
| [`badTextNeverReachesNetwork`](https://github.com/lambdasistemi/cip45-cli/blob/main/lean/Link/Statements.lean#L154) | [The text to sign comes on standard input](design/decisions.md#the-text-to-sign-comes-on-standard-input) |
| [`unreadableIdentifier`](https://github.com/lambdasistemi/cip45-cli/blob/main/lean/Link/Statements.lean#L163) | [An answer the program cannot read](design/decisions.md#an-answer-the-program-cannot-read) |
| [`unreadableError`](https://github.com/lambdasistemi/cip45-cli/blob/main/lean/Link/Statements.lean#L171) | [An answer the program cannot read](design/decisions.md#an-answer-the-program-cannot-read) |
| [`interruptEndsRun`](https://github.com/lambdasistemi/cip45-cli/blob/main/lean/Link/Statements.lean#L186) | [Both waits are bounded by command-line parameters](design/decisions.md#both-waits-are-bounded-by-command-line-parameters) |
| [`decidedOutcomeKept`](https://github.com/lambdasistemi/cip45-cli/blob/main/lean/Link/Statements.lean#L196) | [Once the result is in, it is kept](https://github.com/lambdasistemi/cip45-cli/blob/main/docs/design/decisions.md#once-the-result-is-in-it-is-kept) |
| [`openLinkClosedBeforeResult`](https://github.com/lambdasistemi/cip45-cli/blob/main/lean/Link/Statements.lean#L201) | [One scan carries one request](design/decisions.md#one-scan-carries-one-request) |
| [`approvalScreenDeclaration`](https://github.com/lambdasistemi/cip45-cli/blob/main/lean/Link/Statements.lean#L208) | [The name shown on the approval screen](design/decisions.md#the-name-shown-on-the-approval-screen) |
| [`trackerUnreachableOnlyIfNoneAnswered`](https://github.com/lambdasistemi/cip45-cli/blob/main/lean/Link/Statements.lean#L215) | [The trackers the program announces on](design/decisions.md#the-trackers-the-program-announces-on) |
| [`exitGroupsDistinctAndComplete`](https://github.com/lambdasistemi/cip45-cli/blob/main/lean/Link/Statements.lean#L223) | [One JSON object for every outcome](design/decisions.md#one-json-object-for-every-outcome) · [Exit status groups for the failures of a signature request](design/decisions.md#exit-status-groups-for-the-failures-of-a-signature-request) |
