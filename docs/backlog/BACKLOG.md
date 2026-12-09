# Backlog

The board for Atom. One row per item. Update the status when work starts or finishes, and add a line to `CHANGELOG.md` when something ships.

Statuses: `todo`, `doing`, `blocked`, `needs-decision`, `done`.

## Build tooling (the machine that builds the machine)

| ID | Item | Status | Notes |
|----|------|--------|-------|
| TOOL-01 | Egress guard: `.gitignore` for every `.local/`, tracked pre-commit and pre-push hooks, `guard check` / `guard install` | done | Hooks live in `tools/git-hooks/`, installed into the effective hooks path. No git config changes. Tests: `tools/tests/test_guard.py`. |
| TOOL-02 | Tracked client template at `.kiro/templates/ClientTemplate/` (placeholders only, per Requirement 21 criteria 11 to 13) | done | Copied from `.kiro/.local/Clients/Template/`. Adds the missing `Expenses/` folder and a filled-in `ClientManifest.yaml`. |
| TOOL-03 | Onboarding: `onboard` and `add-project` commands (slug rules of Requirement 21 criteria 16 and 24, quoted `projector_code`, atomic create, guard checks first) | done | Python 3.9+, standard library only. Tests: `tools/tests/test_onboard.py`. |
| TOOL-04 | Spec segmentation: `spec split` / `check` / `list` / `show` / `assemble` over a `docs/spec/` mirror with a module map | done | STORY-014. Lossless: `spec check` enforces byte-identical reassembly. A module loads in 16-46 KB vs 307 KB. Tests: `tools/tests/test_spec.py`. |
| TOOL-05 | Lazy-load steering: always-on context budget and egress rules | done | `.kiro/steering/atom-build.md`. |
| TOOL-06 | Change and backlog tracking: this board, `CHANGELOG.md`, stories as YAML, `backlog check` | done | STORY-015. Stories follow the workspace story structure. Lint: `python tools/atom.py backlog check`. |

## Next (product build)

Full implementation plan: `.kiro/specs/atom-assistant/tasks.md` (15 tasks, 100 sub-tasks, all 24 requirements covered). The rows below are the first gates.

| ID | Item | Status | Notes |
|----|------|--------|-------|
| VIS-1 | Companion face: canonical Face_State model + browser preview (Requirements 17, 24) | done | `firmware/face/`. Realises design Property 21; Node-tested. Feeds tasks 3.20, 12.4, 12.5. |
| VIS-2 | Living companion face preview: blink (randomised), idle glances, breathing, event colour washes | done | `firmware/face/preview/companion.html`; new default face. |
| SPEC-FACE | Companion visual identity: a glossy minimalist face with two expressive eyes (eyes only, on-screen Status_Colour) replaces the 1950s atom everywhere, including the app icon | done | Decision applied to the spec: R17 rewritten, R24 reworded (Status_Colour, no LED ring), glossary (Atom_Avatar, Status_Colour), R01 display, R19 idle/thinking/quiet, story-map, assumptions. `spec check` green; format clean. |
| DEPLOY-ESP | Flash the face to the ESP32-S3 on COM3 | done | Board = Waveshare ESP32-S3-Touch-AMOLED-1.8 **V2** (CO5300 QSPI 368x448, AXP2101, CST820). PlatformIO (`espressif32`, GFX 1.7.0) builds + flashes over COM3; Windows long paths enabled. Stage A proved the panel; Stage B living face shipped: framebuffer render, squircle, tilted oval eyes, randomised blink, idle gaze, per-state colour wash. |
| VIS-3 | On-device living face: PSRAM framebuffer render, squircle silhouette, expressive tilted oval eyes, randomised blink, breathing/gaze, per-event Status_Colour | done | `firmware/device/`. Ports the expressions/colours from `firmware/face/face-model.mjs`. Realises R17 + R24 on the Waveshare board. |
| COMPANION-HW | Reconcile companion input model + design prose to the Waveshare board: R19 rotary-encoder/record/Stop_Button criteria to touch-first; purge LED_Ring/orbits from design (components-and-interfaces, error-handling, overview, build-plan, Property 21) | done | Touch-first input model: Nudge cycle/acknowledge/snooze by touch, record/pause/stop on-screen; UI_Navigator stop kept physical on the board GPIO0/BOOT button plus a full-screen touch (Stop_Button redefined). R1/R4/R19/R23, glossary, assumptions, story map, and design (components, error-handling, build-plan, testing) reconciled; rotary-encoder/record-button/LED_Ring/orbit references removed. spec check + format clean. |
| SPIKE-A | Projector PSA accessibility-tree quality (blocks timesheets and expenses) | needs-decision | design.md Open Issues; the riskiest unknown. |
| SPIKE-F | Confirm Google OAuth client is Internal and the Gmail/Chat scopes are grantable | needs-decision | design.md KTD-4; multi-week dependency if External. |
| BUILD-1 | Walking skeleton: the approval gate end to end (atom-core + mTLS service + server-side gate + Audit_Log) | todo | tasks.md task 2. Start here once SPIKE-A and SPIKE-F clear (tasks 1.1, 1.6). |
| CORE-TS | atom-core shared deterministic suite in TypeScript: Phase 1 approval gate + Phase 2 pure-logic modules (12 modules, Properties 1-21/23/24, 36 node --test cases) | done | `core/`. Realises tasks.md 2.1-2.6 and 3.2-3.22 in TS (no Rust toolchain in env; CORE-LANG). Rust port (KTD-1) + FFI to the shells still pending. |
