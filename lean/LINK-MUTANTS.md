# Mutants of the link model

Each row below is a small edit of `lean/Link/Machine.lean` that breaks one
rule of the link. The theorem named in the last but one column is the one
whose proof must stop compiling when that edit is applied: it is the theorem
that guards the rule. A theorem that still compiles under its edit does not
constrain that rule.

How to run one row: start from a clean checkout, apply the edit to
`lean/Link/Machine.lean` (line numbers refer to the file as of commit
`b116b16`), leave `lean/Link/Statements.lean` untouched, and run `lake build`
in `lean/`. The edit is caught when the build fails in the named theorem, or
when that theorem's `#print axioms` lists `sorryAx`.

The result column is empty on purpose: it is filled by a separate run of
these edits against the proofs, not by the person who wrote the proofs.

The identifiers in the first column are the names these edits already carry
in earlier records. Three of them also appear there under a second name:
`S1` is `M35`, `S2` is `M23`, `S3` is `M34`.

| Id | Line | Edit (before → after) | Rule it breaks | Theorem that guards it | Result |
|---|---|---|---|---|---|
| M01 | 164 | `move (.ended o)` → `move (.ended o) (.printed o)` | after the end, further events print nothing | exactlyOneOutcome | |
| M02 | 191 | `n + 1 ≥ p.answerLimit.val` → `n + 1 ≥ p.answerLimit.val + 10` | the answer wait stops at the answer limit, so every run ends in bounded time | everyRunEnds | |
| M03 | 174 | `n + 1 ≥ p.scanLimit.val` → `n + 1 > p.scanLimit.val` | the scan wait times out on its last tick | scanLimitHonoured | |
| M04 | 191 | `n + 1 ≥ p.answerLimit.val` → `n + 1 > p.answerLimit.val` | the answer wait times out on its last tick | answerLimitHonoured | |
| M05 | 180 | `(.sent w p.request)` → `(.sent w .identifier)` | the request sent is the one given on the command line | oneRequestPerRun | |
| M06 | 188 | `(.walletRefused w)` → `(.alreadyConnected w)` | a second wallet at another address is refused | firstWalletServed | |
| M07 | 181 | `move (.closing w (.wrongWallet w.name))` → `finish (.wrongWallet w.name)` | a wallet without the needed call is closed before the result is printed | missingCall | |
| M08 | 196 | `c.wellFormedIdentifier i && c.isHttpUrl o` → `c.wellFormedIdentifier i \|\| c.isHttpUrl o` | an identifier is accepted only when both the identifier and its OOBI pass their checks | successOnlyWithResult | |
| M09 | 149 | `checks.verifies key text signature` → `checks.verifies key text signature \|\| true` | with an expected key, the signature must verify | signatureChecked | |
| M10 | 147 | `then .malformedSignature signature` → `then .signatureReceived signature` | a malformed signature is not a result | malformedSignature | |
| M11 | 150 | `else .signatureDoesNotVerify key` → `else .malformedSignature key` | a well-formed signature that fails verification is reported as not verifying | signatureDoesNotVerify | |
| M12 | 202 | `(.unexpectedAnswer (.signature s))` → `(.signatureReceived s)` | a signature answering an identifier request is not a result | outcomesMatchRequest | |
| M13 | 156 | `some 2 => .declined text` → `some 2 => .walletCouldNotSign text` | wallet error 2 means the user declined | walletErrorsToldApart | |
| M13b | 155 | `some 1 => .walletCouldNotSign text` → `some 1 => .declined text` | wallet error 1 means the wallet could not sign | walletErrorsToldApart | |
| M13c | 157 | `some 3 => .walletTimedOut text` → `some 3 => .declined text` | wallet error 3 means the wallet timed out | walletErrorsToldApart | |
| M14 | 168 | `.signature _ text => !validText text` → `.signature _ text => false` | text to sign is checked before anything goes on the network | badTextNeverReachesNetwork | |
| M14b | 27 | `!text.isEmpty && (String.fromUTF8? text).isSome` → `!text.isEmpty` | text to sign must decode as UTF-8 | badTextNeverReachesNetwork | |
| M15 | 197 | `(.unexpectedAnswer (.identifier i o))` → `(.identifierReceived i o)` | an identifier that fails its checks is not a result | unreadableIdentifier | |
| M16 | 158 | `other => .unexpectedAnswer (.error other text)` → `other => .declined text` | an error with no code or an unknown code is an unexpected answer | unreadableError | |
| M17 | 206 | `(.interrupted .announcing)` → `(.interrupted .starting)` | an interrupt names the phase it arrived in (announcing) | interruptEndsRun | |
| M17b | 205 | `(.interrupted .starting)` → `(.interrupted .announcing)` | an interrupt names the phase it arrived in (starting) | interruptEndsRun | |
| M17c | 207 | `(.interrupted .waitingForScan)` → `(.interrupted .starting)` | an interrupt names the phase it arrived in (waiting for the scan) | interruptEndsRun | |
| M17d | 209 | `(.interrupted .waitingForAnswer)` → `(.interrupted .connected)` | an interrupt names the phase it arrived in (waiting for the answer) | interruptEndsRun | |
| M18 | 204 | drop `\| .closing _ o, .interrupt` from the pattern | an interrupt while closing keeps the decided outcome | decidedOutcomeKept | |
| M18b | 204 | drop `\| .closing _ o, .linkBroken` from the pattern | a broken link while closing keeps the decided outcome | decidedOutcomeKept | |
| M19 | 208 | `move (.closing w (.interrupted .connected))` → `finish (.interrupted .connected)` | an interrupt with an open link closes the link before ending | openLinkClosedBeforeResult | |
| M20 | 178 | `"https://github.com/lambdasistemi/cip45-cli"` → `"https://example.org"` | the approval screen shows the program's fixed address | approvalScreenDeclaration | |
| M21 | 174 | `finish (.scanTimedOut p.scanLimit.val)` → `finish .trackerUnreachable` | tracker unreachable is printed only when no tracker answered | trackerUnreachableOnlyIfNoneAnswered | |
| M22 | 80 | `=> .refusedOrDeclined` → `=> .success` | only the two results are in the success group | exitGroupsDistinctAndComplete | |
| M23 | 170 | `else move .announcing` → `else finish (.badUsage false false)` | a valid start announces | validStartAnnounces | |
| M23b | 167 | `.identifier => false` → `.identifier => true` | an identifier request has no text to reject | validStartAnnounces | |
| M24 | 169 | `!p.argumentsValid \|\| invalidText` → `invalidText` | invalid arguments end the run with bad usage | invalidArgumentsEndRun | |
| M25 | 172 | `(.waitingForScan 0)` → `(.waitingForScan 1)` | the scan clock starts at zero | trackerAnswerStartsScan | |
| M26 | 171 | `finish .trackerUnreachable` → `finish .linkBroken` | no tracker answering is reported as tracker unreachable | noTrackerEndsRun | |
| M27 | 175 | `(.waitingForScan (n + 1))` → `(.waitingForScan n)` | the scan clock advances by one per tick | scanTickBelowLimit | |
| M28 | 180 | `(.waitingForAnswer w 0)` → `(.waitingForAnswer w 1)` | the answer clock starts at zero when the request is sent | offeredCallSendsRequest | |
| M29 | 192 | `(.waitingForAnswer w (n + 1))` → `(.waitingForAnswer w n)` | the answer clock advances by one per tick | answerTickBelowLimit | |
| M30 | 196 | `c.isHttpUrl o` → `!c.isHttpUrl o` | an identifier with a valid OOBI is accepted | identifierAccepted | |
| M31 | 151 | `none => .signatureReceived signature` → `none => .malformedSignature signature` | without an expected key, a well-formed signature is accepted | signatureAccepted | |
| M32 | 189 | `finish .linkBroken` → `finish .trackerUnreachable` | a broken link before a decision is reported as link broken | brokenLinkEndsRun | |
| M33 | 204 | drop `.closing _ o, .closed \|` from the pattern | a closed link prints the decided outcome | closedPrintsOutcome | |
| M34 | after 175 | add `\| .waitingForScan _, .linkBroken => move (.waitingForScan 0)` | a broken link while waiting for the scan is refused, not handled | refusedPairs | |
| M35 | 81–82 | move `.scanTimedOut _` from the timed-out line to the link-failure line | scan timed out is in the timed-out group | outcomeGroupTable | |
| M36 | 91 | `"declined"` → `"wallet could not sign"` | declined prints its own name | outcomeNameTable | |
| M37 | 97 | `"link broken"` → `"tracker unreachable"` | different outcomes print different names | outcomeNamesDistinguishCases | |
| M38 | 187 | `held.address = w.address` → `held = w` | a repeat connection is recognised by address alone, even with a new name | repeatConnectionAcknowledged | |
| M39 | 198 | `move (.closing w (.unexpectedAnswer (.identifier i o)))` → `.error (.eventOutsideState state event)` | an identifier answering a signature request ends the wait | wrongKindAnswerCloses | |
| R1 | 202 | `move (.closing w (.unexpectedAnswer (.signature s)))` → `.error (.eventOutsideState state event)` | a signature answering an identifier request ends the wait | wrongKindAnswerCloses | |
| R2a | 186 | `\| .closing held _, .walletConnects w _ =>` → `=>` | a connection while closing is answered, not refused as out of place | firstWalletServed | |
| R2b | 186 | the same edit as R2a | a connection while closing is answered, not refused as out of place | repeatConnectionAcknowledged | |
| R3 | 188 | `move state (.walletRefused w)` → `move (match state with \| .closing _ o => .closing w o \| s => s) (.walletRefused w)` | a refused wallet never replaces the held one while closing | firstWalletServed | |
| R4 | 187 | `move state (.alreadyConnected w)` → `move (match state with \| .closing _ o => .ended o \| s => s) (.alreadyConnected w)` | a repeat connection while closing does not end the run | repeatConnectionAcknowledged | |
| R5 | 202 | `(.unexpectedAnswer (.signature s))` → `(.unexpectedAnswer (.signature ""))` | the wrong-kind answer is kept as received | wrongKindAnswerCloses | |
| R6 | 198 | `move (.closing w (.unexpectedAnswer (.identifier i o)))` → `finish (.unexpectedAnswer (.identifier i o))` | a wrong-kind answer closes the link before the result is printed | wrongKindAnswerCloses | |
| R8 | 187 | `move state (.alreadyConnected w)` → `move (match state with \| .waitingForAnswer a _ => .waitingForAnswer a 0 \| s => s) (.alreadyConnected w)` | a repeat connection does not reset the answer clock | repeatConnectionAcknowledged | |
| V1 | 27 | `(String.fromUTF8? text).isSome` → `(String.fromUTF8? text).isSome && false` | nonempty UTF-8 text is valid | validTextIff | |
| V2 | 24 | `.signature .. => .signature` → `.signature .. => .identifier` | a signature request needs the signature call | requestCallMatchesKind | |
| H1 | 188 | `move state (.walletRefused w)` → `move (match state with \| .connected _ cs => .connected w cs \| s => s) (.walletRefused w)` | a refused wallet never replaces the held one while connected | heldWalletPreserved | |
| H2 | 188 | `move state (.walletRefused w)` → `move (match state with \| .closing _ o => .closing w o \| s => s) (.walletRefused w)` | a refused wallet never replaces the held one while closing | heldWalletPreserved | |
| O1 | 181 | `(.closing w (.wrongWallet w.name))` → `(.closing { w with name := w.name ++ "!" } (.wrongWallet w.name))` | closing keeps the connected wallet unchanged | openLinkClosedBeforeResult | |
| O1h | 181 | the same edit as O1 | closing keeps the connected wallet unchanged | heldWalletPreserved | |
| M19r | 208 | `move (.closing w (.interrupted .connected))` → `finish (.interrupted .connected)` | an interrupt with an open link closes the link before ending | openLinkClosedBeforeResult | |
| E1 | 174 | `n + 1 ≥ p.scanLimit.val` → `n + 1 > p.scanLimit.val` | the scan clock never reaches the scan limit | elapsedBelowLimits | |
| E2 | 191 | `n + 1 ≥ p.answerLimit.val` → `n + 1 > p.answerLimit.val` | the answer clock never reaches the answer limit | elapsedBelowLimits | |
| E3 | 172 | `(.waitingForScan 0)` → `(.waitingForScan p.scanLimit.val)` | the scan wait is entered below the scan limit | elapsedBelowLimits | |
| E4 | 180 | `(.waitingForAnswer w 0)` → `(.waitingForAnswer w p.answerLimit.val)` | the answer wait is entered below the answer limit | elapsedBelowLimits | |
