# Play the link

**Status: design, revision 2.** Revision 1 (`f8a646b`) is the accepted model; [pull request 40](https://github.com/lambdasistemi/cip45-cli/pull/40) names revision 2 for acceptance, and its merge makes revision 2 the accepted model. This page plays revision 2 of the link model ([issue 42](https://github.com/lambdasistemi/cip45-cli/issues/42)), `lean/Link/Machine.lean` at commit `194aeb4`, not a program: nothing ships yet, and no program or library is released. Revision 2 counts time while the run announces on the trackers and ends it with "tracker unreachable" when the tracker limit passes, and its outcomes carry what failed, or the wallet's error code and text.

One run of cip45-cli, played step by step: the calling program starts it, the trackers answer, your phone scans and answers, and the run prints one JSON object. Every step the page plays is the Lean model's own step, and every theorem of the model is checked on it.

## Who this page is for

You want to see the link behave before reading its model. Pick one of the nine user stories, step through it with the arrows, and try the branches it implies: a phone that declines, a QR code nobody scans, the tracker limit passing before any tracker answers, a second phone that connects while the link is closing. In free play you choose who acts next, and the page tells you what the machine accepts and, for every refused event, why.

## The simulator

<iframe src="link.html" title="Play the link" style="width:100%;height:85vh;border:1px solid #888;border-radius:6px" loading="lazy"></iframe>

[Open the simulator on its own page](link.html). On a phone it reads better on its own page.

## How to read it

The tree at the top is the play: every node is one event, a tick on a node means the machine accepted it and a cross means it refused it. The strip under the tree says where the run is: its state, the wallet it holds, the clock against its limit (the trackers', the scan's or the answer's), and the outcome once it is decided, with what it carries: what failed, the error code and text, the identifier or the signature. The panel "What can happen next" lists the story's continuations and every event each participant could send now; refused events are folded under one line, each with its reason. The scene shows the terminal, the relay and the phones, and what each event makes visible. The lamps below it are the guarantees of the model: a lamp lights when the current step shows one of its theorems.

## How the page is kept honest

The page is a transcription of the step function in `lean/Link/Machine.lean`. A small Lean program in `lean/LinkTraceDriver.lean` runs that function over more than five thousand inputs, including every step of every story and every refused pair, and the page embeds its output by hash. The page replays every one of those steps and must give the Lean's answer, refusal for refusal.

Every theorem of `lean/Link/Statements.lean` is a check the page runs on every step. Each check is shown able to fail: a deliberately broken copy of the page's machine, one per theorem, must turn that theorem's check red. The same holds for the story expectations, the tie of every story clause to the Lean, and the page itself. The list of guarantees is pinned in `simulator/link-guarantees.json`: a theorem that stops being a guarantee, or a new one, turns the gate red unless the list changes with it, and so does a case the design names one by one, such as a broken link while the link is closing, that no story step shows. The page is also opened in a real browser at phone width, 390 and 360 pixels, with its scrollbars hidden as on a phone: every story and every branch is walked with its drawers closed and open. A step fails when the page is wider than the screen or moves when scrolled to the right, by as little as one pixel; a tree or scene that scrolls inside its own box does not count. The browser is Chromium only, and the forms of free play are not filled in. One command runs all of it, and the continuous integration runs it on every change:

```sh
nix shell nixpkgs#elan nixpkgs#nodejs nixpkgs#chromium -c ./simulator/gate.sh
```

## What the Lean left open

The model does not decide everything a page needs: how long a tick is, what the tracker limit is worth in ticks, which values pass the four checks, who sends each event. Where a story and the model disagree, the page plays the model and the difference is written down. Both are recorded in [what the Lean left open](LEAN-CLARITY.md).
