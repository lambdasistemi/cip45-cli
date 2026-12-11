# User stories

**Status: plan.** This page describes what the program and the library will do for the people who use them; nothing ships yet: no program or library is released. Every story is played on [play the link](../simulator/index.md) against revision 2 of the model, which [pull request 40](https://github.com/lambdasistemi/cip45-cli/pull/40) names for acceptance in place of the accepted revision 1, and where a story says more than the model, or something else, the difference is recorded in [what the Lean left open](../simulator/LEAN-CLARITY.md#where-a-story-and-the-lean-disagree).

## Who this page is for

You want to know what cip45-cli does for the people who use it, and how to tell that it works. Each story names who acts, what they do, and what they see when it works and when it does not. The acceptance lines are written in what a person at the terminal and the calling program observe; they become the acceptance checks of the implementation.

Two people are involved in every run: the **person at the terminal**, who runs a tool such as `ckeri` or the Veridian-bound wallet, and the same person holding the **phone** with Veridian. The **calling program** is the tool that runs cip45-cli and reads its result.

## Hand over the identity with one scan

As a person registering or rotating my KERI identity on Cardano with `ckeri`, I want to hand my identifier and its OOBI address to the terminal by scanning a QR code with Veridian, so that I do not copy an OOBI address by hand.

Acceptance:

- The QR code appears on the terminal. I open Veridian's connect screen, choose the identifier, and scan it.
- Without any further tap, the calling program receives one JSON object on standard output naming the outcome "identifier received", with the identifier and its OOBI address, and cip45-cli ends with exit status 0.
- The link is closed when the program ends; using it again needs a new scan.
- Every run shows a new QR code; Veridian lists each run as a separate connection in its history.

## Sign a text with the identity

As a person paying from the address my identity controls, with the Veridian-bound wallet, I want to approve the payment on my phone, so that the wallet receives a signature made with my identifier's current key over exactly the text I saw.

Acceptance:

- The calling program gives cip45-cli the identifier on the command line and the text on standard input, byte for byte. The QR code appears; I scan it with Veridian.
- Veridian shows the approval screen with the name the calling program passed ("cip45-cli" when it passed none), the project's web address https://github.com/lambdasistemi/cip45-cli, the identifier and the text. I approve.
- The calling program receives one JSON object naming the outcome "signature received", with the signature, and cip45-cli ends with exit status 0.
- Veridian signs with the identifier's current key over the exact UTF-8 bytes of the text. cip45-cli always checks that the signature is well formed, and never fetches a key itself. When the calling program passes the expected public key, cip45-cli verifies the signature with it over those bytes and does not print a signature that fails. When it passes none, the chain checks the signature against the identifier's current key: for the Veridian-bound wallet the Cardano script refuses a signature that does not verify, and a transaction builder that evaluates the script before submitting catches it without losing collateral (see [what is checked before a signature is printed](../design/decisions.md#what-is-checked-before-a-signature-is-printed)).

## Decline on the phone

As the person holding the phone, I want to refuse a request I do not recognise, so that no signature leaves the phone.

Acceptance:

- I decline on the approval screen.
- The calling program receives one JSON object naming the outcome "declined", with Veridian's error code and text, no signature anywhere in it, and a non-zero exit status in the group "refused or declined".

## Nobody scans, or nobody answers

As the person at the terminal, I want the program to give up when nothing happens, so that a forgotten QR code does not keep a session open.

Acceptance:

- When no wallet connects within the scan limit (five minutes unless I set another on the command line), the program removes the QR code, prints one JSON object naming the outcome "scan timed out", and ends with a non-zero status in the group "timed out".
- When the wallet does not answer within the answer limit (one hour unless I set another), the program prints one JSON object naming the outcome "answer timed out", and ends in the same group.
- When Veridian itself gives up waiting for my approval, the program prints the outcome "wallet timed out" with Veridian's error code and text, in the same group.

## Stop it myself

As the person at the terminal, I want Ctrl-C to end the run at any moment, so that I am never stuck.

Acceptance:

- At any point, Ctrl-C ends the run: the link, if open, is closed, the program prints one JSON object naming the outcome "interrupted", and ends with a non-zero status in the group "interrupted".
- When Ctrl-C comes after the wallet has answered, while the link is closing, the answer is kept: the program prints the outcome it had already received, for example "signature received" with the signature.

## The link or the network fails

As the person at the terminal, I want to be told when the connection fails, so that I know to scan again rather than wait.

Acceptance:

- When none of the trackers answers within the tracker limit, the program prints one JSON object naming the outcome "tracker unreachable"; when the link breaks before the answer, "link broken"; each says what failed, and both end with a non-zero status in the group "link or network failure".
- When the wallet that connected does not offer the requested call, the program prints "wrong wallet" and ends in the group "wrong wallet".
- When the wallet returns an unknown error, a malformed identifier or OOBI address, or a reply of the wrong kind, the program prints "unexpected answer", with nothing presented as an identifier or a signature, and ends in the group "wrong wallet".

## A wrong signature is never printed as a signature

As the author of a calling program, I want cip45-cli to never hand me something that only looks like a signature, so that I do not put garbage into a transaction.

Acceptance:

- When the wallet returns anything that is not a well-formed Ed25519 signature in KERI text form, the program prints one JSON object naming the outcome "malformed signature" and no signature field, and ends with a non-zero status in the group "unusable signature".
- When I pass the expected public key and the returned signature does not verify over the exact UTF-8 bytes of the text, the program prints one JSON object naming the outcome "signature does not verify" and no signature field, and ends with a non-zero status in the group "unusable signature".
- When I pass the expected public key and the signature verifies, the outcome is "signature received", as in the signing story.
- The program contacts no OOBI address and no agent to find a key.

## The wallet answers a different question

As the person at the terminal, if I ask for an identifier and the wallet sends a signature, or I ask for a signature and it sends an identifier and OOBI, I want to know as soon as the reply arrives.

- The program immediately stops waiting and closes the link. The calling program receives one "unexpected answer" outcome containing the received data and an exit status in the "wrong wallet" group.

## A second phone connects while the link is closing

As the person holding a second phone, I want to see whether my scan was accepted when another phone has already answered.

- If my phone connects from a different address during closing, I see the refusal on my phone. The calling program receives the outcome already decided with the first phone.
- If the first phone connects again from its held address during closing, it sees an acknowledgement and the same outcome is kept.
