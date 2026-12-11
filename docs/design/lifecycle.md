# One run, from start to result

**Status: design, revision 2.** This page tells in prose the states and outcomes of one run that revision 2 of the model, [`lean/Link/Machine.lean`](https://github.com/lambdasistemi/cip45-cli/blob/194aeb40875230684813019e9539df6fa14c04b7/lean/Link/Machine.lean) at commit `194aeb4`, states; where the two differ, the model governs. Revision 1 (`f8a646b`) is the accepted model; [pull request 40](https://github.com/lambdasistemi/cip45-cli/pull/40) names revision 2 for acceptance, and its merge makes revision 2 the accepted model. Known differences: the fields of each JSON object ([issue 22](https://github.com/lambdasistemi/cip45-cli/issues/22)) and the exit status number of each group ([issue 16](https://github.com/lambdasistemi/cip45-cli/issues/16)) are not decided; the model counts steps of a clock whose length is not recorded ([issue 33](https://github.com/lambdasistemi/cip45-cli/issues/33)); whether the command line sets the tracker limit is not decided ([issue 41](https://github.com/lambdasistemi/cip45-cli/issues/41)); the pages do not agree yet on when the QR code appears ([issue 59](https://github.com/lambdasistemi/cip45-cli/issues/59)); and the new address of every run, which this page mentions, lies outside the model and is tested on the program ([issue 39](https://github.com/lambdasistemi/cip45-cli/issues/39)). Nothing ships yet: no program or library is released.

## Who this page is for

You are writing a program that calls cip45-cli, or you are building the formal model or the implementation, and you need every way one run can end. A run starts when the calling program starts cip45-cli and ends when cip45-cli prints one JSON object and exits. Everything on this page follows from the [decisions](decisions.md); where a decision is still open, the page says so.

## The states of one run

The diagram shows the states of a run and every way it leaves each of them. Bad usage, an unreachable tracker, a scan that times out, a link that breaks before an answer, and Ctrl-C before a wallet is connected end the run directly. A wallet without the requested call, an answer that decides the outcome, an answer that does not come in time, and Ctrl-C while a wallet is connected move the run to closing, which ends it with the outcome already decided.

<!-- diagram: lifecycle -->
<div class="diagram"><a href="../diagrams/lifecycle.png?v=e3934d4210fe18b4"><img src="../diagrams/lifecycle.png?v=e3934d4210fe18b4" alt="One run goes from starting, to announcing on the trackers, to waiting for the scan, to connected, to waiting for the answer, to closing the link; bad usage, an unreachable tracker, a scan timeout, a broken link or Ctrl-C before a wallet is connected end it directly; a wrong wallet, a decided answer, an answer timeout or Ctrl-C while a wallet is connected close the link first; the run always ends by printing one JSON object." width="784" loading="lazy"></a></div>
<p class="diagram-links"><a href="../diagrams/lifecycle.png?v=e3934d4210fe18b4">Open full size</a> · <a href="../diagrams/lifecycle.mmd?v=8ded104585bde44b">Mermaid source</a></p>

- **Starting**: the program reads its arguments: which request (identifier or signature), and for a signature the identifier, with the text read from standard input byte for byte; the limits of the scan and of the answer; optionally the expected public key, the caller's name and the list of trackers ([what makes the arguments valid](decisions.md#what-makes-the-arguments-valid) lists them). Invalid arguments, or a text that is empty or not valid UTF-8, end the run with the outcome "bad usage" before anything touches the network.
- **Announcing**: the program creates a new address (see [a new address for every run](decisions.md#a-new-address-for-every-run)), joins its swarm on every tracker of its list (see [the trackers the program announces on](decisions.md#the-trackers-the-program-announces-on)) and shows the QR code on the terminal (the pages do not agree yet on when the QR code appears, [issue 59](https://github.com/lambdasistemi/cip45-cli/issues/59)). The wait for the trackers is bounded (see [the wait for the trackers is bounded](decisions.md#the-wait-for-the-trackers-is-bounded)): each step of the clock counts towards the tracker limit. When a tracker answers, the run starts waiting for the scan. When the tracker client reports that none of the trackers answered, the run ends with "tracker unreachable", carrying the client's description of what failed; when the tracker limit passes first, it ends with "tracker unreachable", carrying the limit.
- **Waiting for the scan**: the QR code is on the terminal until a wallet connects or the scan limit passes ("scan timed out"). When a wallet connects, the program declares to it the caller's name, "cip45-cli" when none was passed, and the project's web address (see [the name shown on the approval screen](decisions.md#the-name-shown-on-the-approval-screen)).
- **Connected**: the first wallet that connects is accepted as it comes (see [the first wallet that connects is served](decisions.md#the-first-wallet-that-connects-is-served)) and offers its interface. If it does not offer the requested call, the run decides "wrong wallet", carrying the name the wallet declared, and starts closing. Otherwise the program sends the one request the run carries (see [one scan carries one request](decisions.md#one-scan-carries-one-request)). If the link breaks, the run ends with "link broken", carrying the transport's description of what failed.
- **Waiting for the answer**: the request is out. The wallet answers with the identifier and its OOBI address (both checked for shape), a signature, one of its error codes, or something the program cannot read ("unexpected answer", see [an answer the program cannot read](decisions.md#an-answer-the-program-cannot-read)); the answer limit can pass first ("answer timed out"); the link can break ("link broken", carrying what failed). If the wallet returns a signature for an identifier request, or an identifier and OOBI for a signature request, the run immediately decides "unexpected answer" (see [an answer of the wrong kind ends the wait](decisions.md#an-answer-of-the-wrong-kind-ends-the-wait)). A signature that answers a signature request is checked in the same step that receives it: it must be a well-formed Ed25519 signature in KERI text form, and, when the caller passed the expected key, it must verify over the exact UTF-8 bytes of the text (see [what is checked before a signature is printed](decisions.md#what-is-checked-before-a-signature-is-printed)). The step decides "signature received", "malformed signature" or "signature does not verify", and the run starts closing with that outcome.
- **Closing**: the outcome is decided. The program tells the wallet it is shutting down and leaves the channel, then prints the outcome. Ctrl-C or a broken link while closing only cuts the closing short, and the decided outcome is printed (see [once the result is in, it is kept](decisions.md#once-the-result-is-in-it-is-kept)).

### A second wallet connecting

Anyone who sees the QR code can scan it, so another connection can arrive while the run holds a wallet. The model answers it the same way in each of the three states that hold one: connected, waiting for the answer and closing (see [a repeat connection from the held address is the same wallet](decisions.md#a-repeat-connection-from-the-held-address-is-the-same-wallet) and [a connection during closing gets a visible response](decisions.md#a-connection-during-closing-gets-a-visible-response)).

- **Connected.** A connection from the held wallet's address is acknowledged, and the held wallet and the calls it offered stay as they were. A connection from any other address is refused visibly, so the other phone sees it lost the race.
- **Waiting for the answer.** A connection from the held address is acknowledged, and the held wallet and the elapsed time of the answer wait stay as they were. A connection from any other address is refused visibly.
- **Closing.** A connection from the held address is acknowledged, and the held wallet and the decided outcome stay as they were. A connection from any other address is refused visibly.

In each of these states the connection sends no request and decides no outcome, and the run stays in the state it was in. A repeat from the held address is acknowledged even when it declares a different name or offers different calls.

### The clock and Ctrl-C

The model counts time in steps of one clock, in three waits: announcing on the trackers, waiting for the scan and waiting for the answer. Each wait starts at zero and ends when its count reaches its limit: the tracker limit, the scan limit and the answer limit. The scan and answer limits are arguments of the program; the value of the tracker limit belongs to the library, and whether the command line also sets it is not decided ([issue 41](https://github.com/lambdasistemi/cip45-cli/issues/41)). How long one step of the clock lasts is not recorded yet ([issue 33](https://github.com/lambdasistemi/cip45-cli/issues/33)). In every other state the clock does not count.

Ctrl-C ends the run with "interrupted", carrying the state the run was in, from any state before the outcome is decided. From starting, announcing or waiting for the scan the run ends at once. From connected or waiting for the answer a link is open, so the run decides "interrupted" and closes the link first. Once the outcome is decided, Ctrl-C only cuts the closing short, and the decided outcome is printed.

## Every outcome

Each run prints exactly one JSON object on standard output; its `outcome` field is one of the names below. The QR code and progress messages go to standard error.

| Outcome | When | Data in the object | Exit status group |
|---|---|---|---|
| identifier received | Veridian answered the identifier request | the identifier and its OOBI address | success (0) |
| signature received | Veridian returned a signature that passed the checks | the signature | success (0) |
| declined | the person declined on the phone (Veridian's error code 2) | Veridian's error code and text | refused or declined |
| wallet could not sign | the person approved but Veridian could not sign (its error code 1) | Veridian's error code and text | refused or declined |
| wallet timed out | Veridian gave up waiting for approval (its error code 3) | Veridian's error code and text | timed out |
| scan timed out | no wallet connected within the scan limit | the limit | timed out |
| answer timed out | no answer within the answer limit | the limit | timed out |
| tracker unreachable | no tracker answered, or the tracker limit passed before one did | what failed: what the tracker client reported, or the tracker limit | link or network failure |
| link broken | the link broke before an answer | what failed, as the transport reported it | link or network failure |
| wrong wallet | the wallet that connected does not offer the requested call | the name the wallet declared | wrong wallet |
| unexpected answer | the wallet answered with an error of unknown code, with a malformed identifier or OOBI address, or with the wrong kind of answer for the request | what was received, outside any identifier or signature field | wrong wallet |
| malformed signature | the wallet returned something that is not a well-formed signature | what was returned, outside any signature field | unusable signature |
| signature does not verify | the caller passed a key and the signature does not verify with it | the key, outside any signature field | unusable signature |
| interrupted | Ctrl-C | the state the run was in | interrupted |
| bad usage | invalid arguments, or a text that is empty or not valid UTF-8 | what was wrong | bad usage |

Each group has its own non-zero exit status. The numbers themselves, and the field names inside each object, are not decided yet.

## What is still open

- The exit status numbers of each group ([issue 16](https://github.com/lambdasistemi/cip45-cli/issues/16)) and the field names inside each JSON object ([issue 22](https://github.com/lambdasistemi/cip45-cli/issues/22)); they do not change which outcome a run ends with.
- How long one step of the clock lasts ([issue 33](https://github.com/lambdasistemi/cip45-cli/issues/33)) and whether the command line sets the tracker limit ([issue 41](https://github.com/lambdasistemi/cip45-cli/issues/41)); they do not change which states a run goes through.
