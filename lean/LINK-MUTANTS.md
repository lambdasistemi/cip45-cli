# Mutants of the link model

Each row below is a small edit of `lean/Link/Machine.lean` that breaks one
rule of the link, together with the theorem of `lean/Link/Statements.lean`
that the edit must make false.

A row is caught when, under its edit, the negation of its theorem is proved
in Lean. The file `lean/mutants/rows/<Id>.lean` states the negation of the
theorem's exact statement, read from `Statements.lean` with `type_of%`, and
proves it with a concrete witness: parameters, checks and, where the theorem
speaks of runs, a run built one step at a time. This shows that the theorem
constrains the rule the edit breaks. It does not rely on the theorem's proof:
a proof that stops building under an edit shows only that the proof reads
that line, not that the theorem has become false.

One command checks every row; it enters a nix shell that holds Lean (through
elan), jq and the shell tools it uses:

    ./tools/run-mutants.sh

For each row it

1. applies the edit recorded in `lean/mutants/edits.json` (the line, the text
   before and the text after) to a copy of `Machine.lean`, and fails when
   the text before is not found exactly once from that line on, or when the
   edit changes nothing;
2. builds the edited machine, the statements with every proof replaced by
   `sorry`, the shared definitions of `lean/mutants/Kit.lean` and the row's
   counterexample, and fails unless the build succeeds and the counterexample
   depends on no axiom beyond `propext`, `Classical.choice` and `Quot.sound`
   (so no `sorryAx`);
3. builds the same counterexample against the unedited machine and fails if
   that build succeeds, so the witness depends on the edit;
4. fails when the table below differs from the one it renders from
   `edits.json` and these results. With `--write` it rewrites the table
   instead; `--only <Id>` checks single rows.

A full run takes about 40 seconds on 56 cores and about 25 minutes of
processor time in all: two Lean builds of a few seconds for each row. Copies
of the machine live in a scratch directory the command removes; they never
replace `Machine.lean`.

`refuted` in the result column means steps 1 to 3 passed: the theorem is
false under the edit and true of the witness without it. No row is an edit
that leaves the behaviour of reachable states unchanged. In the edit column,
`⏎` marks a line break and "drop" means the text is removed. Line numbers
refer to `Machine.lean` as it stands beside this table.

The identifiers in the first column are the names these edits already carry
in earlier records. Three of them also appear there under a second name:
`S1` is `M35`, `S2` is `M23`, `S3` is `M34`. `M19r` repeats the edit and the
theorem of `M19` under the name an earlier record gives it. Rows added with
the limit on the wait for the trackers, the data the outcomes carry and the
bound on the tracker wait over a whole run have descriptive names.

| Id | Line | Edit (before → after) | Rule it breaks | Theorem that guards it | Result |
|---|---|---|---|---|---|
| M01 | 173 | `move (.ended o)` → `move (.ended o) (.printed o)` | after the end, further events print nothing | exactlyOneOutcome | refuted |
| M02 | 204 | `n + 1 ≥ p.answerLimit.val` → `n + 1 ≥ p.answerLimit.val + 10` | the answer wait stops at the answer limit, so every run ends in bounded time | everyRunEnds | refuted |
| M03 | 186 | `n + 1 ≥ p.scanLimit.val` → `n + 1 > p.scanLimit.val` | the scan wait times out on its last tick | scanLimitHonoured | refuted |
| M04 | 204 | `n + 1 ≥ p.answerLimit.val` → `n + 1 > p.answerLimit.val` | the answer wait times out on its last tick | answerLimitHonoured | refuted |
| M05 | 192 | `(.sent w p.request)` → `(.sent w .identifier)` | the request sent is the one given on the command line | oneRequestPerRun | refuted |
| M06 | 200 | `(.walletRefused w)` → `(.alreadyConnected w)` | a second wallet at another address is refused | firstWalletServed | refuted |
| M07 | 193 | `move (.closing w (.wrongWallet w.name))` → `finish (.wrongWallet w.name)` | a wallet without the needed call is closed before the result is printed | missingCall | refuted |
| M08 | 209 | `c.wellFormedIdentifier i && c.isHttpUrl o` → `c.wellFormedIdentifier i \|\| c.isHttpUrl o` | an identifier is accepted only when both the identifier and its OOBI pass their checks | successOnlyWithResult | refuted |
| M09 | 156 | `checks.verifies key text signature` → `checks.verifies key text signature \|\| true` | with an expected key, the signature must verify | signatureChecked | refuted |
| M10 | 154 | `then .malformedSignature signature` → `then .signatureReceived signature` | a malformed signature is not a result | malformedSignature | refuted |
| M11 | 157 | `else .signatureDoesNotVerify key` → `else .malformedSignature key` | a well-formed signature that fails verification is reported as not verifying | signatureDoesNotVerify | refuted |
| M12 | 215 | `(.unexpectedAnswer (.signature s))` → `(.signatureReceived s)` | a signature answering an identifier request is not a result | outcomesMatchRequest | refuted |
| M13 | 163 | `some 2 => .declined 2 text` → `some 2 => .walletCouldNotSign 2 text` | wallet error 2 means the user declined | walletErrorsToldApart | refuted |
| M13b | 162 | `some 1 => .walletCouldNotSign 1 text` → `some 1 => .declined 1 text` | wallet error 1 means the wallet could not sign | walletErrorsToldApart | refuted |
| M13c | 164 | `some 3 => .walletTimedOut 3 text` → `some 3 => .declined 3 text` | wallet error 3 means the wallet timed out | walletErrorsToldApart | refuted |
| M14 | 177 | `.signature _ text => !validText text` → `.signature _ text => false` | text to sign is checked before anything goes on the network | badTextNeverReachesNetwork | refuted |
| M14b | 27 | `!text.isEmpty && (String.fromUTF8? text).isSome` → `!text.isEmpty` | text to sign must decode as UTF-8 | badTextNeverReachesNetwork | refuted |
| M15 | 210 | `(.unexpectedAnswer (.identifier i o))` → `(.identifierReceived i o)` | an identifier that fails its checks is not a result | unreadableIdentifier | refuted |
| M16 | 165 | `other => .unexpectedAnswer (.error other text)` → `other => .declined 2 text` | an error with no code or an unknown code is an unexpected answer | unreadableError | refuted |
| M17 | 219 | `(.interrupted .announcing)` → `(.interrupted .starting)` | an interrupt names the phase it arrived in (announcing) | interruptEndsRun | refuted |
| M17b | 218 | `(.interrupted .starting)` → `(.interrupted .announcing)` | an interrupt names the phase it arrived in (starting) | interruptEndsRun | refuted |
| M17c | 220 | `(.interrupted .waitingForScan)` → `(.interrupted .starting)` | an interrupt names the phase it arrived in (waiting for the scan) | interruptEndsRun | refuted |
| M17d | 222 | `(.interrupted .waitingForAnswer)` → `(.interrupted .connected)` | an interrupt names the phase it arrived in (waiting for the answer) | interruptEndsRun | refuted |
| M18 | 217 | drop ` \| .closing _ o, .interrupt` | an interrupt while closing keeps the decided outcome | decidedOutcomeKept | refuted |
| M18b | 217 | drop ` \| .closing _ o, .linkBroken _` | a broken link while closing keeps the decided outcome | decidedOutcomeKept | refuted |
| M19 | 221 | `move (.closing w (.interrupted .connected))` → `finish (.interrupted .connected)` | an interrupt with an open link closes the link before ending | openLinkClosedBeforeResult | refuted |
| M20 | 190 | `"https://github.com/lambdasistemi/cip45-cli"` → `"https://example.org"` | the approval screen shows the program's fixed address | approvalScreenDeclaration | refuted |
| M21 | 186 | `finish (.scanTimedOut p.scanLimit.val)` → `finish (.trackerUnreachable (.failed ""))` | tracker unreachable is printed only when no tracker answered | trackerUnreachableOnlyIfNoneAnswered | refuted |
| M22 | 86 | `=> .refusedOrDeclined` → `=> .success` | only the two results are in the success group | exitGroupsDistinctAndComplete | refuted |
| M23 | 179 | `else move (.announcing 0)` → `else finish (.badUsage false false)` | a valid start announces | validStartAnnounces | refuted |
| M23b | 176 | `.identifier => false` → `.identifier => true` | an identifier request has no text to reject | validStartAnnounces | refuted |
| M24 | 178 | `!p.argumentsValid \|\| invalidText` → `invalidText` | invalid arguments end the run with bad usage | invalidArgumentsEndRun | refuted |
| M25 | 181 | `(.waitingForScan 0)` → `(.waitingForScan 1)` | the scan clock starts at zero | trackerAnswerStartsScan | refuted |
| M26 | 180 | `finish (.trackerUnreachable (.failed failure))` → `finish (.linkBroken failure)` | no tracker answering is reported as tracker unreachable | noTrackerEndsRun | refuted |
| M27 | 187 | `(.waitingForScan (n + 1))` → `(.waitingForScan n)` | the scan clock advances by one per tick | scanTickBelowLimit | refuted |
| M28 | 192 | `(.waitingForAnswer w 0)` → `(.waitingForAnswer w 1)` | the answer clock starts at zero when the request is sent | offeredCallSendsRequest | refuted |
| M29 | 205 | `(.waitingForAnswer w (n + 1))` → `(.waitingForAnswer w n)` | the answer clock advances by one per tick | answerTickBelowLimit | refuted |
| M30 | 209 | `c.isHttpUrl o` → `!c.isHttpUrl o` | an identifier with a valid OOBI is accepted | identifierAccepted | refuted |
| M31 | 158 | `none => .signatureReceived signature` → `none => .malformedSignature signature` | without an expected key, a well-formed signature is accepted | signatureAccepted | refuted |
| M32 | 202 | `finish (.linkBroken failure)` → `finish (.trackerUnreachable (.failed failure))` | a broken link before a decision is reported as link broken | brokenLinkEndsRun | refuted |
| M33 | 217 | drop `.closing _ o, .closed \| ` | a closed link prints the decided outcome | closedPrintsOutcome | refuted |
| M34 | 187 | `else move (.waitingForScan (n + 1))` → `else move (.waitingForScan (n + 1)) ⏎ \| .waitingForScan _, .linkBroken _ => move (.waitingForScan 0)` | a broken link while waiting for the scan is refused, not handled | refusedPairs | refuted |
| M35 | 87–88 | `\| .scanTimedOut _ \| .answerTimedOut _ \| .walletTimedOut .. => .timedOut ⏎ \| .trackerUnreachable _` → `\| .answerTimedOut _ \| .walletTimedOut .. => .timedOut ⏎ \| .scanTimedOut _ \| .trackerUnreachable _` | scan timed out is in the timed-out group | outcomeGroupTable | refuted |
| M36 | 97 | `"declined"` → `"wallet could not sign"` | declined prints its own name | outcomeNameTable | refuted |
| M37 | 103 | `"link broken"` → `"tracker unreachable"` | different outcomes print different names | outcomeNamesDistinguishCases | refuted |
| M38 | 199 | `held.address = w.address` → `held = w` | a repeat connection is recognised by address alone, even with a new name | repeatConnectionAcknowledged | refuted |
| M39 | 211 | `move (.closing w (.unexpectedAnswer (.identifier i o)))` → `.error (.eventOutsideState state event)` | an identifier answering a signature request ends the wait | wrongKindAnswerCloses | refuted |
| R1 | 215 | `move (.closing w (.unexpectedAnswer (.signature s)))` → `.error (.eventOutsideState state event)` | a signature answering an identifier request ends the wait | wrongKindAnswerCloses | refuted |
| R2a | 198 | `\| .closing held _, .walletConnects w _ =>` → `=>` | a connection while closing is answered, not refused as out of place | firstWalletServed | refuted |
| R2b | 198 | `\| .closing held _, .walletConnects w _ =>` → `=>` | a connection while closing is answered, not refused as out of place | repeatConnectionAcknowledged | refuted |
| R3 | 200 | `move state (.walletRefused w)` → `move (match state with \| .closing _ o => .closing w o \| s => s) (.walletRefused w)` | a refused wallet never replaces the held one while closing | firstWalletServed | refuted |
| R4 | 199 | `move state (.alreadyConnected w)` → `move (match state with \| .closing _ o => .ended o \| s => s) (.alreadyConnected w)` | a repeat connection while closing does not end the run | repeatConnectionAcknowledged | refuted |
| R5 | 215 | `(.unexpectedAnswer (.signature s))` → `(.unexpectedAnswer (.signature ""))` | the wrong-kind answer is kept as received | wrongKindAnswerCloses | refuted |
| R6 | 211 | `move (.closing w (.unexpectedAnswer (.identifier i o)))` → `finish (.unexpectedAnswer (.identifier i o))` | a wrong-kind answer closes the link before the result is printed | wrongKindAnswerCloses | refuted |
| R8 | 199 | `move state (.alreadyConnected w)` → `move (match state with \| .waitingForAnswer a _ => .waitingForAnswer a 0 \| s => s) (.alreadyConnected w)` | a repeat connection does not reset the answer clock | repeatConnectionAcknowledged | refuted |
| V1 | 27 | `(String.fromUTF8? text).isSome` → `(String.fromUTF8? text).isSome && false` | nonempty UTF-8 text is valid | validTextIff | refuted |
| V2 | 24 | `.signature .. => .signature` → `.signature .. => .identifier` | a signature request needs the signature call | requestCallMatchesKind | refuted |
| H1 | 200 | `move state (.walletRefused w)` → `move (match state with \| .connected _ cs => .connected w cs \| s => s) (.walletRefused w)` | a refused wallet never replaces the held one while connected | heldWalletPreserved | refuted |
| H2 | 200 | `move state (.walletRefused w)` → `move (match state with \| .closing _ o => .closing w o \| s => s) (.walletRefused w)` | a refused wallet never replaces the held one while closing | heldWalletPreserved | refuted |
| O1 | 193 | `(.closing w (.wrongWallet w.name))` → `(.closing { w with name := w.name ++ "!" } (.wrongWallet w.name))` | closing keeps the connected wallet unchanged | openLinkClosedBeforeResult | refuted |
| O1h | 193 | `(.closing w (.wrongWallet w.name))` → `(.closing { w with name := w.name ++ "!" } (.wrongWallet w.name))` | closing keeps the connected wallet unchanged | heldWalletPreserved | refuted |
| M19r | 221 | `move (.closing w (.interrupted .connected))` → `finish (.interrupted .connected)` | an interrupt with an open link closes the link before ending | openLinkClosedBeforeResult | refuted |
| E1 | 186 | `n + 1 ≥ p.scanLimit.val` → `n + 1 > p.scanLimit.val` | the scan clock never reaches the scan limit | elapsedBelowLimits | refuted |
| E2 | 204 | `n + 1 ≥ p.answerLimit.val` → `n + 1 > p.answerLimit.val` | the answer clock never reaches the answer limit | elapsedBelowLimits | refuted |
| E3 | 181 | `(.waitingForScan 0)` → `(.waitingForScan p.scanLimit.val)` | the scan wait is entered below the scan limit | elapsedBelowLimits | refuted |
| E4 | 192 | `(.waitingForAnswer w 0)` → `(.waitingForAnswer w p.answerLimit.val)` | the answer wait is entered below the answer limit | elapsedBelowLimits | refuted |
| tracker-limit-last-tick | 183 | `n + 1 ≥ p.trackerLimit.val` → `n + 1 > p.trackerLimit.val` | the tracker wait ends on its last tick | trackerLimitHonoured | refuted |
| tracker-clock-below-limit | 183 | `n + 1 ≥ p.trackerLimit.val` → `n + 1 > p.trackerLimit.val` | the tracker clock never reaches the tracker limit | elapsedBelowLimits | refuted |
| tracker-limit-ignored | 183 | `n + 1 ≥ p.trackerLimit.val` → `n + 1 ≥ p.trackerLimit.val + 10` | the tracker wait stops at the tracker limit, so every run ends in bounded time without any tracker event | everyRunEnds | refuted |
| tracker-limit-data | 183 | `(.limitReached p.trackerLimit.val)` → `(.limitReached 0)` | tracker unreachable at the limit carries the tracker limit | trackerLimitHonoured | refuted |
| tracker-limit-data-in-a-run | 183 | `(.limitReached p.trackerLimit.val)` → `(.limitReached 0)` | a run that ends at the tracker limit carries that limit | trackerUnreachableOnlyIfNoneAnswered | refuted |
| announcing-tick-stalls | 184 | `move (.announcing (n + 1))` → `move (.announcing n)` | the tracker clock advances by one per tick, so only ticks keep the run announcing and they are bounded | announcingEndsWithinLimit | refuted |
| start-clock-not-zero | 179 | `move (.announcing 0)` → `move (.announcing 1)` | the tracker clock starts at zero | validStartAnnounces | refuted |
| tracker-answer-only-at-zero | 181 | `\| .announcing _, .trackerAnswered` → `\| .announcing 0, .trackerAnswered` | a tracker answer starts the scan wait whatever the tracker clock reads | trackerAnswerStartsScan | refuted |
| no-tracker-report-dropped | 180 | `(.failed failure)` → `(.failed "")` | tracker unreachable carries what the event reported | noTrackerEndsRun | refuted |
| no-tracker-report-dropped-in-a-run | 180 | `(.failed failure)` → `(.failed "")` | a run that ends with tracker unreachable carries what the event reported | trackerUnreachableOnlyIfNoneAnswered | refuted |
| link-broken-report-dropped | 202 | `finish (.linkBroken failure)` → `finish (.linkBroken "")` | link broken carries what the event reported | brokenLinkEndsRun | refuted |
| link-broken-without-break | 180 | `finish (.trackerUnreachable (.failed failure))` → `finish (.linkBroken failure)` | a run ends with link broken only after a link that held a wallet broke with that report | linkBrokenKeepsWhatFailed | refuted |
| wallet-error-code | 163 | `.declined 2 text` → `.declined 0 text` | declined carries the error code the wallet sent | walletErrorsToldApart | refuted |
| wallet-error-text | 163 | `.declined 2 text` → `.declined 2 ""` | declined carries the error text the wallet sent | walletErrorsToldApart | refuted |
| unknown-error-declined | 165 | `other => .unexpectedAnswer (.error other text)` → `other => .declined 2 text` | declined, wallet could not sign and wallet timed out come only from a wallet error with that code and text | walletErrorDataKept | refuted |
| caller-name-ignored | 190 | `(p.callerName.getD "cip45-cli")` → `"cip45-cli"` | the approval screen shows the calling program's name | approvalScreenDeclaration | refuted |
| wrong-wallet-name-dropped | 193 | `(.wrongWallet w.name)` → `(.wrongWallet "")` | wrong wallet carries the name the wallet declared | missingCall | refuted |
| could-not-sign-code | 162 | `.walletCouldNotSign 1 text` → `.walletCouldNotSign 0 text` | wallet could not sign carries the error code the wallet sent | walletErrorsToldApart | refuted |
| could-not-sign-text | 162 | `.walletCouldNotSign 1 text` → `.walletCouldNotSign 1 ""` | wallet could not sign carries the error text the wallet sent | walletErrorsToldApart | refuted |
| timed-out-code | 164 | `.walletTimedOut 3 text` → `.walletTimedOut 0 text` | wallet timed out carries the error code the wallet sent | walletErrorsToldApart | refuted |
| timed-out-text | 164 | `.walletTimedOut 3 text` → `.walletTimedOut 3 ""` | wallet timed out carries the error text the wallet sent | walletErrorsToldApart | refuted |
| declined-text-in-a-run | 163 | `.declined 2 text` → `.declined 2 ""` | a run that ends with declined carries the text the wallet sent | walletErrorDataKept | refuted |
| could-not-sign-text-in-a-run | 162 | `.walletCouldNotSign 1 text` → `.walletCouldNotSign 1 ""` | a run that ends with wallet could not sign carries the text the wallet sent | walletErrorDataKept | refuted |
| timed-out-code-in-a-run | 164 | `.walletTimedOut 3 text` → `.walletTimedOut 0 text` | a run that ends with wallet timed out carries the code the wallet sent | walletErrorDataKept | refuted |
| unknown-error-could-not-sign | 165 | `other => .unexpectedAnswer (.error other text)` → `other => .walletCouldNotSign 1 text` | wallet could not sign comes only from a wallet error with that code | walletErrorDataKept | refuted |
| unknown-error-timed-out | 165 | `other => .unexpectedAnswer (.error other text)` → `other => .walletTimedOut 3 text` | wallet timed out comes only from a wallet error with that code | walletErrorDataKept | refuted |
| could-not-sign-grouped-timed-out | 86–87 | `\| .declined .. \| .walletCouldNotSign .. => .refusedOrDeclined ⏎ \| .scanTimedOut _` → `\| .declined .. => .refusedOrDeclined ⏎ \| .walletCouldNotSign .. \| .scanTimedOut _` | wallet could not sign is in the refused or declined group | walletErrorsToldApart | refuted |
| timed-out-grouped-declined | 86–87 | `\| .declined .. \| .walletCouldNotSign .. => .refusedOrDeclined ⏎ \| .scanTimedOut _ \| .answerTimedOut _ \| .walletTimedOut ..` → `\| .declined .. \| .walletCouldNotSign .. \| .walletTimedOut .. => .refusedOrDeclined ⏎ \| .scanTimedOut _ \| .answerTimedOut _` | wallet timed out is in the timed-out group | walletErrorsToldApart | refuted |
| could-not-sign-name | 98 | `"wallet could not sign"` → `"declined"` | wallet could not sign prints its own name | outcomeNamesDistinguishCases | refuted |
| timed-out-name | 99 | `"wallet timed out"` → `"answer timed out"` | wallet timed out prints its own name | outcomeNameTable | refuted |
| tracker-ticks-unbounded-in-a-run | 183 | `n + 1 ≥ p.trackerLimit.val` → `n + 1 ≥ p.trackerLimit.val + 10` | a run receives at most the tracker limit's number of ticks while announcing | trackerWaitBounded | refuted |
| tracker-last-tick-in-a-run | 183 | `n + 1 ≥ p.trackerLimit.val` → `n + 1 > p.trackerLimit.val` | the tracker limit's last tick ends the announcing in a run | trackerWaitBounded | refuted |
| announcing-tick-stalls-in-a-run | 184 | `move (.announcing (n + 1))` → `move (.announcing n)` | each tick while announcing counts toward the tracker limit | trackerWaitBounded | refuted |
| tracker-answer-scan-clock-in-a-run | 181 | `(.waitingForScan 0)` → `(.waitingForScan 1)` | leaving Announcing on a tracker answer starts the scan wait at zero | trackerWaitBounded | refuted |
| no-tracker-link-broken-in-a-run | 180 | `finish (.trackerUnreachable (.failed failure))` → `finish (.linkBroken failure)` | leaving Announcing without a tracker answer ends with tracker unreachable | trackerWaitBounded | refuted |
| interrupt-while-announcing-in-a-run | 219 | `(.interrupted .announcing)` → `(.interrupted .starting)` | Ctrl-C while announcing ends the run as interrupted while announcing | trackerWaitBounded | refuted |
