# cip45-cli Constitution

cip45-cli opens a CIP-45 link from a terminal to a KERI wallet (Veridian today), shows the QR code the person scans, and prints what the wallet returned — an identifier with its OOBI address, or a signature over a text — as JSON for a calling program. The principles below gate every specification, plan and change in this repository.

## Core Principles

### The record outranks the implementation

Documentation, specifications, the design record and acceptance criteria outrank code, always. Code can be regenerated from a good record; the record cannot be regenerated from code.

- Acceptance is written in user-visible terms (what the person at the terminal and the calling program see) before any code is written, and is frozen when its ticket is filed. Widening it is a new ticket.
- Every pull request ships the documentation of the behaviour it changes in the same diff.
- When time or budget forces a cut, the cut lands on implementation scope, never on the record.

### The design belongs to its owner

Design decisions are made by the project owner, one question at a time, and recorded with the owner's exact words in the decisions record (`docs/design/decisions.md`), dated, with what each ruling means for the program and what it supersedes. A behaviour that no ruling licenses is a question for the owner, not a choice for whoever is writing the code or the model. A recommendation that the owner did not adopt is never recorded as a ruling.

### The formal model governs behaviour

The link's behaviour — its actors, states, messages, timeouts, refusals and outcomes — is stated as a Lean model before implementation starts. Once a revision of the model is accepted, it is the authority on behaviour and on vocabulary: the implementation conforms to it, its theorems become executable acceptance checks, and a disagreement between code and model is resolved by repairing the code, or by a new ruling that changes the model. This repository becomes model-governed when this section names the accepted model's root and revision; until then no implementation ticket is filed. Every ticket filed after that states where it sits relative to the model (inside it, below it, or outside it); work outside the model is a design question, not a code ticket.

Accepted model: none yet (design phase).

### Interoperate with the wallet as it ships

The program speaks the protocol the wallet actually ships, pinned to an exact version of the reference library, and is accepted against the real wallet build, not against a re-implementation of it. Byte-level fixtures are recorded from the reference implementation and checked in CI; a public tracker or a real phone is a separate compatibility check, never the only evidence.

### A command line people can use

Every build reports its version and commit. Help fits one screen; every command and option is described; errors are short and say what to do next. The result a calling program reads and what the person needs to see are kept apart, so that a caller capturing the result never swallows the QR code.

## Engineering Constraints

- Nix first: a flake provides every tool; CI and local development run the same commands. Every check that runs on a pull request is a required status check.
- CI runs on the self-hosted NixOS runner.
- Documentation is a MkDocs site deployed to GitHub Pages; its presentation gate (stories first, a diagram for every structure, read-aloud companions current) and strict build run in CI.
- Plain language in everything committed or published: things are named by what they are, with no internal codes or abbreviations; widely known technical terms are fine.

## Development Workflow

- Every change goes through a pull request from its own branch; nothing is committed directly to `main`.
- Commits are signed and follow Conventional Commits. Pull requests merge with a merge commit, never by rebase.
- A pull request merges only when CI is green, and its description follows the template: what changed, why, how to verify, limits — every claim checkable by a reader who has only this repository.

## Governance

This constitution supersedes other practices in this repository. An amendment is a pull request that changes this file, cites the owner's ruling that licenses it, and bumps the version: a removed or redefined principle is a major bump, a new principle or section a minor bump, a clarification a patch.

**Version**: 1.0.0 | **Ratified**: 2026-12-10 | **Last Amended**: 2026-12-10
