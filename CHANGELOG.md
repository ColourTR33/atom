# Changelog

Notable changes to the Atom build tooling and specs. The format follows
[Keep a Changelog](https://keepachangelog.com/). The product is pre-release, so
everything sits under Unreleased.

## [Unreleased]

### Added

- **Phase 1 walking skeleton - the approval gate** at `core/`: the unified
  Review_Queue and the server-side gate (`gate.mjs`) that lets nothing be sent,
  entered, or written without an Approval bound to exactly one Draft_Version,
  with edits revoking approval and an append-only Audit_Log. Ten tests including
  property-based proofs of design Properties 18 and 19 over 600 seeded runs each
  (`node --test core/gate.test.mjs`); narrated demo (`node core/demo.mjs`).
  Language is JavaScript pending the KTD-1 core-language decision. (BUILD-1)
- **Implementation plan** at `.kiro/specs/atom-assistant/tasks.md`: 15 tasks over 100
  sub-tasks, ordered by the design build plan (Phase 0 spikes, Phase 1 approval-gate
  walking skeleton, Phase 2 foundation, Phase 3 vertical slices A-I). All 24
  requirements covered; gating on spikes and open decisions is marked inline.
- **Egress guard** (STORY-012, TOOL-01). `.gitignore` excludes every `.local/`
  directory at any depth. Tracked `pre-commit` and `pre-push` hooks in
  `tools/git-hooks/` block any `.local` path from being committed or pushed,
  even via `git add -f` or a commit made with `--no-verify`. Audit and install
  with `python tools/atom.py guard check | install`. Tested in
  `tools/tests/test_guard.py`.
- **Client template** (STORY-013, TOOL-02) at `.kiro/templates/ClientTemplate/`,
  tracked, placeholders only, with the `Expenses/` folder the original
  `.kiro/.local/Clients/Template/` was missing and a filled-in
  `ClientManifest.yaml`.
- **Client onboarding** (STORY-013, TOOL-03). `python tools/atom.py onboard` and
  `add-project` copy the template into `.kiro/.local/Clients/`, sanitize folder
  slugs (Requirement 21 criteria 16 and 24), keep `projector_code` a quoted
  string, run the egress guard first, and create folders atomically. Tested in
  `tools/tests/test_onboard.py`.
- **Spec segmentation** (STORY-014, TOOL-04). `python tools/atom.py spec
  split | check | list | show | assemble` generates a lazy-load mirror of the
  monolith specs under `docs/spec/`, with a module map in
  `docs/spec/modules.json`. A module loads in 16-46 KB instead of 307 KB.
  Reassembly is byte-identical, enforced by `spec check`. Tested in
  `tools/tests/test_spec.py`.
- **Steering** (TOOL-05) at `.kiro/steering/atom-build.md`: load the spec
  lazily, never let `.local` reach git, track the work.
- **Work tracking** (STORY-015, TOOL-06): the backlog board at
  `docs/backlog/BACKLOG.md`, stories under `docs/backlog/stories/`, this
  changelog, and `python tools/atom.py backlog check` to lint them.
