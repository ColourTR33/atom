# Backlog

The board for Atom. One row per item. Update the status when work starts or finishes, and add a line to `CHANGELOG.md` when something ships.

Statuses: `todo`, `doing`, `blocked`, `needs-decision`, `done`.

## How to read this board

- `Status` is always the third column — the linter (`python tools/atom.py backlog check`) depends on that.
- The **Remaining** table is ordered best value-to-effort first: least complex / most functional at the top, most complex / least functional at the bottom. `Effort` is rough size (XS–XL); `Value` is the functional payoff to the single user.
- Rows `CHORE-1` … `BUILD-1` are buildable in this environment today. Everything below `BUILD-1` needs an external service, hardware, or a Phase 0 spike (bottom table) to clear first.
- Full task breakdown: `.kiro/specs/atom-assistant/tasks.md` (15 tasks, 100 sub-tasks, all 24 requirements). Shipped changes: `CHANGELOG.md`.

## Done — shipped

### Build tooling (the machine that builds the machine)

| ID | Item | Status | Notes |
|----|------|--------|-------|
| TOOL-01 | Egress guard: `.gitignore` for every `.local/`, tracked pre-commit and pre-push hooks, `guard check` / `guard install` | done | Hooks live in `tools/git-hooks/`, installed into the effective hooks path. No git config changes. Tests: `tools/tests/test_guard.py`. |
| TOOL-02 | Tracked client template at `.kiro/templates/ClientTemplate/` (placeholders only, per Requirement 21 criteria 11 to 13) | done | Copied from `.kiro/.local/Clients/Template/`. Adds the missing `Expenses/` folder and a filled-in `ClientManifest.yaml`. |
| TOOL-03 | Onboarding: `onboard` and `add-project` commands (slug rules of Requirement 21 criteria 16 and 24, quoted `projector_code`, atomic create, guard checks first) | done | Python 3.9+, standard library only. Tests: `tools/tests/test_onboard.py`. |
| TOOL-04 | Spec segmentation: `spec split` / `check` / `list` / `show` / `assemble` over a `docs/spec/` mirror with a module map | done | STORY-014. Lossless: `spec check` enforces byte-identical reassembly. A module loads in 16-46 KB vs 307 KB. Tests: `tools/tests/test_spec.py`. |
| TOOL-05 | Lazy-load steering: always-on context budget and egress rules | done | `.kiro/steering/atom-build.md`. |
| TOOL-06 | Change and backlog tracking: this board, `CHANGELOG.md`, stories as YAML, `backlog check` | done | STORY-015. Stories follow the workspace story structure. Lint: `python tools/atom.py backlog check`. |

### Product

| ID | Item | Status | Notes |
|----|------|--------|-------|
| VIS-1 | Companion face: canonical Face_State model + browser preview (Requirements 17, 24) | done | `firmware/face/`. Realises design Property 21; Node-tested. Feeds tasks 12.4, 12.6. |
| VIS-2 | Living companion face preview: blink (randomised), idle glances, breathing, event colour washes | done | `firmware/face/preview/companion.html`; the default face. |
| SPEC-FACE | Companion visual identity: a glossy minimalist face with two expressive eyes replaces the 1950s atom everywhere, including the app icon | done | Spec reconciled: R17 rewritten, R24 reworded (Status_Colour, no LED ring), glossary, R01 display, R19 idle/thinking/quiet, story-map, assumptions. `spec check` green; format clean. |
| DEPLOY-ESP | Flash the face to the ESP32-S3 on COM3 | done | Board = Waveshare ESP32-S3-Touch-AMOLED-1.8 **V2** (CO5300 QSPI 368x448, AXP2101, CST820). PlatformIO (`espressif32`, GFX 1.7.0) builds + flashes over COM3; Windows long paths enabled. |
| VIS-3 | On-device living face: PSRAM framebuffer render, squircle silhouette, expressive tilted oval eyes, randomised blink, breathing/gaze, per-event Status_Colour | done | `firmware/device/`. Ports the expressions/colours from `firmware/face/face-model.mjs`. Realises R17 + R24 on the Waveshare board. |
| COMPANION-HW | Reconcile companion input model + design prose to the Waveshare board (touch-first; physical BOOT + full-screen touch Stop_Button; LED_Ring/orbits purged) | done | R1/R4/R19/R23, glossary, assumptions, story map, and design (components, error-handling, build-plan, testing) reconciled. `spec check` + format clean. |
| CORE-TS | atom-core shared deterministic suite in TypeScript: Phase 1 approval gate + Phase 2 pure-logic modules (12 modules, Properties 1-21/23/24, 36 `node --test` cases) | done | `core/`. Realises tasks 2.1 and 3.2–3.23 in TS (no Rust toolchain in env; CORE-LANG). Rust port (RUST-3) + FFI still pending. |

## Remaining — product build (best value-to-effort first)

| ID | Item | Status | Effort | Value | Tasks / Reqs | Notes |
|----|------|--------|--------|-------|--------------|-------|
| CHORE-1 | Reconcile stale `tasks.md` references to the companion face | todo | XS | Low | tasks 12.4, 15.1 | Task 12.4 still says LED_Ring / animated avatar; 15.1 still says 1950s nucleus + orbits. Bring both in line with SPEC-FACE / COMPANION-HW. Buildable now. |
| CHORE-2 | Reconverge the feature branches into `main` | todo | XS | Low | — | Fold `slice-f/companion-face`, `phase-1/approval-gate`, `phase-2/atom-core` into one line so `main` is the single source of truth. Buildable now. |
| FACE-1 | Device face: replace the auto-demo loop with a Face_State input API over serial/USB | todo | S | Med | tasks 12.4, 12.6 (dev-board subset) | Lets the face react to real events on the Waveshare board instead of cycling a demo. Buildable now. |
| CORE-2 | atom-core: Nudge scheduling logic — hourly throttle, Quiet_Hours / focus suppression, snooze re-raise, Urgent bypass | todo | S | Med | tasks 11.3, 11.4 (pure logic) | Pure, property-testable; extends `core/nudge-rank.ts`. Buildable now. |
| CORE-3 | atom-core: Audit export + retention logic — UTC-range CSV export, 24-month cutoff, snapshot-bundle warning | todo | S | Med | task 14.4 (pure logic) | Builds on `core/csv.ts`. Buildable now. |
| BUILD-1 | Walking skeleton: the approval gate end to end — mTLS device-cert auth, server-side gate (reuse `core/gate.ts`), append-only WORM Audit_Log, mock effect sink, client harness | todo | M | High | tasks 2.2–2.4; Properties 18, 19 | The spine of the product. Buildable now in Node/TS; Rust port tracked under RUST-3. |
| ACCT-5 | Account_Manager + Google OAuth scope control | blocked | L | High | task 5 | Needs a Google Workspace Internal OAuth app. Gated on SPIKE-F. |
| SLICE-7 | Slice A — meetings → transcription → notes → Kiro_Workspace | blocked | XL | High | task 7 | The core product loop. Needs the WinUI/Swift shells, STT (Deepgram ZDR), Google Calendar, Kiro IDE. Gated on SPIKE-D. |
| SLICE-8 | Slice B — draft responses + comms triage | blocked | L | High | task 8 | Needs Gmail / Chat push APIs. Gated on SPIKE-F. |
| SLICE-11 | Slice E — calendar reminders + notification delivery | blocked | L | Med | task 11 | Needs Google Calendar + APNs. Delivery logic shares CORE-2. |
| SLICE-10 | Slice D — expenses | blocked | L | Med | task 10 | Needs multimodal receipt AI + the expense portal. Gated on SPIKE-A. |
| SLICE-9 | Slice C — timesheets + UI_Navigator | blocked | XL | High | task 9 | Highest-risk slice (desktop + web automation). Gated on SPIKE-A, SPIKE-E, SPIKE-G. |
| SEC-4 | Security foundation — TPM / Secure Enclave keystore, Vault envelope, Token_Vault on Cloud HSM, ZDR allow-list gate | blocked | XL | Low (enabling) | task 4 | Prerequisite for handling any real client data. Needs hardware keystores + a Cloud HSM. |
| SYNC-6 | Sync_Engine + settings | blocked | L | Low (enabling) | task 6 | Multi-device replication + conflict resolution (reuses `core/sync.ts`). |
| SLICE-13 | Slice G — offline resilience | blocked | L | Low | task 13 | Depends on the clients + service (BUILD-1, SEC-4). |
| SLICE-15 | Slice I — accessibility + visual-identity asset pipeline | blocked | M | Low | task 15 | Depends on the shells; identity reconciliation tracked under CHORE-1. |
| RUST-3 | Port atom-core to Rust + UniFFI / C-ABI bindings (KTD-1) | blocked | L | Low | task 3.1 | Re-homes the done TS logic for the production shells. No Rust toolchain in this environment. |
| SLICE-12 | Slice F — production companion firmware | blocked | XL | Low (now) | task 12 | Secure Boot / OTA / BLE pairing / HSM / standalone Opus capture, beyond the shipped dev-board face. Gated on SPIKE-B, SPIKE-H. |

## Prerequisites — Phase 0 de-risking spikes

These gate the blocked slices above. They are prototypes + decisions, not shippable rows, so the linter skips their letter IDs (kept to match `tasks.md` task 1 and `design.md`).

| ID | Item | Status | Task | Gates |
|----|------|--------|------|-------|
| SPIKE-A | Projector PSA accessibility-tree quality harness | needs-decision | 1.1 | SLICE-9, SLICE-10 — the riskiest unknown |
| SPIKE-F | Google Internal OAuth scope probe | needs-decision | 1.6 | ACCT-5, SLICE-8 |
| SPIKE-E | Screen-share detection probe | needs-decision | 1.5 | SLICE-9, SLICE-11 |
| SPIKE-G | Physical-vs-synthetic input + system-wide Escape harness | needs-decision | 1.7 | SLICE-9 |
| SPIKE-B | Companion compressed-audio WER + flash-fit harness | needs-decision | 1.2 | SLICE-12 |
| SPIKE-H | ESP-IDF v6.x / Mbed TLS 4.1 pin harness | needs-decision | 1.8 | SLICE-12 |
| SPIKE-C | iOS background BLE bridge endurance harness | needs-decision | 1.3 | SLICE-7 (companion bridge) |
| SPIKE-D | Kiro IDE git-ignored read harness | needs-decision | 1.4 | SLICE-7 (Kiro_Workspace provisioner) |

## Stories

The YAML stories in `docs/backlog/stories/` cover **build tooling** only (STORY-012 … STORY-015, all shipped). Product-level stories live as the 24 requirements in `.kiro/specs/atom-assistant/requirements.md` and the capability map at `docs/spec/requirements/story-map.md`. Lint board + stories with `python tools/atom.py backlog check`.
