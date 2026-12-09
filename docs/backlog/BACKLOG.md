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
| SPEC-FACE | Reconcile companion visual identity: minimalist blinking face vs the spec 1950s atom (Req 17, 24); does the app icon change too? | needs-decision | User chose the minimalist face for the device. |
| DEPLOY-ESP | Flash the face to the ESP32-S3 on COM3 | blocked | Needs board/display model (controller, resolution, pins) or confirmation it is screen-less. esptool present; no ESP-IDF/MicroPython yet. |
| SPIKE-A | Projector PSA accessibility-tree quality (blocks timesheets and expenses) | needs-decision | design.md Open Issues; the riskiest unknown. |
| SPIKE-F | Confirm Google OAuth client is Internal and the Gmail/Chat scopes are grantable | needs-decision | design.md KTD-4; multi-week dependency if External. |
| BUILD-1 | Walking skeleton: the approval gate end to end (atom-core + mTLS service + server-side gate + Audit_Log) | todo | tasks.md task 2. Start here once SPIKE-A and SPIKE-F clear (tasks 1.1, 1.6). |
