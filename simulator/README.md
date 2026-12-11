# The link simulator

A playable transcription of `lean/Link/Machine.lean`, published as the docs page "Play the link" (`docs/simulator/`).

| File | What it is |
|---|---|
| `link-core.mjs` | the machine: `step` arm by arm, the theorems of `lean/Link/Statements.lean` as checks, the story player; the page inlines its slices |
| `link-scenarios/` | the nine user stories, one tree each, every step's expected result pinned |
| `link-clauses.json` | every clause of every story bullet, tied to the Lean text and a story step, or recorded as an omission |
| `link-mutants.json` | one deliberate fault of the core per theorem; each must turn its theorem's check red |
| `link-corpus.json` | the Lean's own answers, printed by `lean/LinkTraceDriver.lean` |
| `link-theorems.json` | every theorem of `lean/Link/Statements.lean` with its docstring, listed by `lean/LinkTheorems.lean` from the compiled module, so a `private`, `protected` or attributed theorem is listed like any other; the trace gate requires it identical to the Lean's fresh list, and the scenario gate reads the guarantees from it |
| `link.html` | the page; `link-build.mjs` fills it and writes the identical copy `docs/simulator/link.html` |
| `link-scenario-gate.mjs`, `link-trace-gate.mjs` | the gates, each with `--selftest` |
| `link-minidom.mjs` | the minimal browser the gates drive the page with |
| `link-guarantees.json` | the guarantees of `lean/Link/Statements.lean` by name, and the cases the design names one by one, each of which some story step must show; the scenario gate reads it |
| `link-phone-check.mjs` | the page in headless Chromium at 390 and 360 px wide, scrollbars hidden as on a phone so the page is laid out in the full width: every story and branch walked, with drawers closed and open, and free play as it opens; fails when the page is wider than the screen or moves when scrolled to the right, by as little as one pixel, and when it is laid out in less than the full width; a tree or scene that scrolls inside its own box is allowed; `--selftest` seeds layout faults it must catch, among them a page 1 px and a page 10 px too wide |

Run every gate:

```sh
nix shell nixpkgs#elan nixpkgs#nodejs nixpkgs#chromium -c ./simulator/gate.sh
```

After changing the core, a story, the driver or the statements: `node simulator/link-trace-gate.mjs --write` (from a shell with `lake`) regenerates the corpus and the theorem list, then `node simulator/link-build.mjs` refreshes the page and its docs copy. Commit both copies.

What the Lean left open is recorded in `docs/simulator/LEAN-CLARITY.md`.
