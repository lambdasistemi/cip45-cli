# One run, from start to result

**Status: accepted design.** This page tells in prose the states and outcomes of one run that the accepted model, [`lean/Link/Machine.lean`](https://github.com/lambdasistemi/cip45-cli/blob/f8a646b5491d6793dd622b8804220f1c571cef73/lean/Link/Machine.lean) at commit `f8a646b`, states; where the two differ, the model governs. Known differences: the model keeps neither Veridian's error code nor what failed for "tracker unreachable" and "link broken" ([issue 12](https://github.com/lambdasistemi/cip45-cli/issues/12)), and the fields of each JSON object are not decided ([issue 22](https://github.com/lambdasistemi/cip45-cli/issues/22)). Nothing ships yet: no program or library is released.

## Who this page is for

You are writing a program that calls cip45-cli, or you are building the formal model or the implementation, and you need every way one run can end. A run starts when the calling program starts cip45-cli and ends when cip45-cli prints one JSON object and exits. Everything on this page follows from the [decisions](decisions.md); where a decision is still open, the page says so.

## The states of one run

<!-- diagram: lifecycle -->
<div class="diagram"><a href="../diagrams/lifecycle.png?v=22766e041ea43f29"><img src="../diagrams/lifecycle.png?v=22766e041ea43f29" alt="One run goes from starting, to announcing at the tracker, to waiting for the scan, to connected, to waiting for the answer, optionally to checking the signature, to closing the link; every failure leads to the end with its own outcome, and the run always ends by printing one JSON object." width="784" loading="lazy"></a></div>
<p class="diagram-links"><a href="../diagrams/lifecycle.png?v=22766e041ea43f29">Open full size</a> · <a href="../diagrams/lifecycle.mmd?v=2095f4cdae4f2ae6">Mermaid source</a></p>

- **Starting**: the program reads its arguments: which request (identifier or signature), and for a signature the identifier, with the text read from standard input byte for byte; the two waiting limits; optionally the expected public key. Invalid arguments, or a text that is empty or not valid UTF-8, end the run with the outcome "bad usage" before anything touches the network.
- **Announcing**: the program creates a new address (see [a new address for every run](decisions.md#a-new-address-for-every-run)), joins its swarm on every tracker of its list (see [the trackers the program announces on](decisions.md#the-trackers-the-program-announces-on)) and shows the QR code on the terminal. If none of the trackers answers, the run ends with "tracker unreachable".
- **Waiting for the scan**: the QR code is on the terminal until a wallet connects or the scan limit passes ("scan timed out").
- **Connected**: the first wallet that connects is accepted as it comes (see [the first wallet that connects is served](decisions.md#the-first-wallet-that-connects-is-served)) and offers its interface. If it does not offer the requested call, the run ends with "wrong wallet". Otherwise the program sends the one request the run carries (see [one scan carries one request](decisions.md#one-scan-carries-one-request)).
- **Waiting for the answer**: the request is out. The wallet answers with the identifier (checked for shape), a signature, one of its error codes, or something the program cannot read ("unexpected answer", see [an answer the program cannot read](decisions.md#an-answer-the-program-cannot-read)); the answer limit can pass first ("answer timed out"); the link can break ("link broken"). If the wallet returns a signature for an identifier request, or an identifier and OOBI for a signature request, the run immediately decides “unexpected answer” and starts closing.
- **Checking the signature**: only after a signature request. The returned text must be a well-formed Ed25519 signature in KERI text form, and, when the caller passed the expected key, it must verify over the exact UTF-8 bytes of the text (see [what is checked before a signature is printed](decisions.md#what-is-checked-before-a-signature-is-printed)).
- **Closing**: when a link is open, the program tells the wallet it is shutting down and leaves the channel before printing the result. Throughout closing, another address receives a visible refusal and the held address receives an acknowledgement. The decided outcome stays the same.

Ctrl-C ends the run with "interrupted", closing the link first if one is open, from any state before the outcome is decided. Once it is decided, Ctrl-C or a broken link only cuts the closing short and the decided outcome is printed (see [once the result is in, it is kept](decisions.md#once-the-result-is-in-it-is-kept)).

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

- The exit status numbers of each group and the field names inside each JSON object; they do not change which outcome a run ends with.
