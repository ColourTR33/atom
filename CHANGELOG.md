# Changelog

Notable changes to the Atom build tooling and specs. The format follows
[Keep a Changelog](https://keepachangelog.com/). The product is pre-release, so
everything sits under Unreleased.

## [Unreleased]

### Changed

- **Atom visual identity is now a minimalist face** (SPEC-FACE). The `Atom_Avatar`
  is a glossy, rounded face with two expressive eyes (no mouth, no orbits),
  replacing the 1950s-atom-with-orbits everywhere, including the application icon.
  Requirement 17 rewritten around it; Requirement 24 reworded to render the eyes
  and an on-screen `Status_Colour` in place of a nucleus, electron orbits, and the
  LED ring; Requirement 1 now describes the real companion display (portrait
  368x448 AMOLED, no LED ring). The glossary (`Atom_Avatar`, new `Status_Colour`,
  `LED_Ring` retired), R19 idle/thinking/quiet states, the capability story map,
  and the assumptions were updated to match. `spec check` green, format clean.
  Design-doc prose and the R19 touch/input model reconciled next (COMPANION-HW, below).

- **Companion input model reconciled to the touch-only board** (COMPANION-HW). R19 controls are now touchscreen-based (cycle, acknowledge, and snooze Nudges; record, pause, and stop capture); the UI_Navigator kill-switch stays a physical button on the board GPIO0/BOOT pin, with a full-screen on-screen stop as an equivalent (`Stop_Button` redefined). R1/R4/R23, the glossary, assumptions, the capability story map, and the design docs (components-and-interfaces, error-handling, build-plan, testing-strategy) were updated; all rotary-encoder, record-button, and LED_Ring references removed. `spec check` and format validation pass.

### Added

- **atom-core shared deterministic suite** at `core/`: the Phase 1 approval gate (`gate.ts`) plus the Phase 2 pure-logic modules (note-serializer, manifest, csv, nudge-rank, timesheet, merchant, slug, sync, action-tracker, face-state, due-date), in TypeScript run by `node --test`. 36 seeded property and example tests realise the spec's correctness Properties 1-21, 23, and 24. Built in TypeScript (CORE-LANG) because this environment has no Rust toolchain; the logic is portable and a later Rust port (KTD-1) must preserve these Properties. (CORE-TS)

- **On-device companion firmware** at `firmware/device/`: a PlatformIO project for
  the Waveshare ESP32-S3-Touch-AMOLED-1.8 (V2, CO5300 QSPI AMOLED, 368x448) that
  drives the panel with `Arduino_GFX` 1.7.0 over QSPI. Stage A (a static face)
  builds and flashes over COM3. The living animated face (VIS-3) renders on-device from a PSRAM framebuffer, pushed in one QSPI transfer (no tearing): a glossy squircle, two expressive tilted oval eyes, randomised blinking, idle gaze that looks around, and a per-Face_State colour wash. The
  Waveshare V2 factory image is kept, gitignored, at `firmware/device/vendor/` as
  a one-command restore point. (DEPLOY-ESP)

- **Companion living face** at `firmware/face/preview/companion.html`: a glossy
  white face with two dark eyes that breathe, glance, blink on a randomised
  rhythm, and wash with the Face_State colour on events; now the default preview
  (`node firmware/face/serve.mjs`). A minimalist device look that supersedes the
  1950s-atom-with-orbits concept for the companion (Requirements 17/24 to
  reconcile). (VIS-2)
- **Companion face (visual, Slice F start)** at `firmware/face/`: the 1950s
  Atom_Avatar and all eight Face_States as a live browser preview
  (`node firmware/face/serve.mjs`), driven by a canonical `face-model.mjs` that is
  the single source of truth for Requirements 17 and 24. Node-tested (design
  Property 21). Feeds tasks 3.20, 12.4, and 12.5. (VIS-1)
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
