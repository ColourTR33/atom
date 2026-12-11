# Backlog

The board for Atom. One row per item. Update the status when work starts or finishes, and add a line to `CHANGELOG.md` when something ships.

Statuses: `todo`, `doing`, `blocked`, `needs-decision`, `done`.

## How to read this board

- `Status` is always the third column — the linter (`python tools/atom.py backlog check`) depends on that.
- The **Remaining** table is ordered best value-to-effort first: least complex / most functional at the top, most complex / least functional at the bottom. `Effort` is rough size (XS–XL); `Value` is the functional payoff to the single user.
- All remaining rows are blocked on an external service, hardware, or a Phase 0 spike (bottom table). The quick wins, the walking skeleton, the local AI pipeline, and the companion audio capture that were buildable in this environment (CHORE-1/2, FACE-1, CORE-2/3/4, BUILD-1/2, AI-1, AUDIO-1) have shipped - see Done above.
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
| CHORE-1 | Reconciled tasks 12.4 and 15.1 to the minimalist companion face | done | On-screen `Status_Colour`, split colour field, display-fault report to the service; LED_Ring/orbits/1950s wording removed. Format clean. |
| CHORE-2 | Reconverged the feature branches into `main` | done | `slice-f/companion-face` + `phase-2/atom-core` fast-forwarded; superseded `phase-1/approval-gate` folded in with `-s ours`. `main` is the single source of truth. |
| FACE-1 | Device face: serial Face_State control API; boot auto-demo retired on first command | done | `firmware/device`. `state <name>` / `demo` / `list` / `ping` over USB CDC; built, flashed, and smoke-tested on COM3. |
| CORE-2 | atom-core: Nudge delivery scheduling | done | `core/nudge-schedule.ts`. Urgent bypass, Quiet_Hours/focus suppression, hourly throttle, snooze, rank order. 12 tests. |
| CORE-3 | atom-core: Audit_Log retention + CSV export | done | `core/audit-export.ts`. 24-month retention, UTC-range RFC-4180 export via csv.ts. 7 tests. |
| BUILD-1 | Walking skeleton: the approval gate end to end | done | `service/`. mTLS gateway + server-side gate (reuses `core/gate.ts`) + WORM Audit_Log + mock sink + client harness. Properties 18/19; 5 tests incl. real mTLS. |
| CORE-4 | atom-core: structural reply recipients (Property 22) | done | `core/reply-recipients.ts`. Reply / reply-all recipients computed from thread structure only, never from content. 6 tests. |
| BUILD-2 | Walking skeleton hardened: durable + Review_Queue | done | `service/`. Append-only journal with replay (state survives restart), Review_Queue list/discard, at-most-once across restarts (task 13.4); the gate gains discard. 3 more service tests. |
| AI-1 | Local on-device STT + note-gen pipeline (Whisper + Ollama) | done | `local-ai/`. audio -> faster-whisper -> Ollama -> atom-core Meeting_Note, fully offline; the on-device branch of Req 5/6/16.1. Self-tested: SAPI speech -> transcript -> note -> serializer. |
| AUDIO-1 | Companion audio capture: ES8311 mic streamed to the host | done | `firmware/recorder/`. 16 kHz mono I2S capture over USB; `local-ai/capture_serial.py` saves a WAV into the AI-1 pipeline. Verified on hardware: 8 s capture, Whisper transcribed a spoken phrase. |
| TAP-1 | Tap-to-record + mic folded into the face firmware | done | `firmware/device`. CST816 tap toggles recording (XCA9554 reset), ES8311 mic streams to the host on the second core while the face renders; serial `rec`/`rec <n>` + `capture_serial.py --listen`. QMI8658 IMU seen at 0x6B for motion next. |
| GEST-1 | Companion touch + IMU gestures | done | `firmware/device`. CST816 tap / double-tap (mic mute) / long-press (stop) / four-way swipe, and QMI8658 shake (dismiss) / face-down (DND mute) / tilt-lean / pick-up (wake). Each emits `@@GESTURE` or `@@IMU` for the host; also the TAP-1 hardware bring-up (USB-CDC TX timeout, touch 0xFA init, default QSPI speed, visible state colour). Verified on hardware. |
| STREAM-1 | Continuous chunked meeting capture + rolling host transcription | done | `firmware/device` + `local-ai/capture_serial.py`. Device streams the mic continuously (`@@WAVSTART`/`@@C`/`@@WAVEND`), no length cap, so a meeting is bounded by host disk not device RAM; a two-core serial handshake removes the stop-boundary desync. Host assembles a growing WAV and transcribes rolling windows live, trimming transcribed audio to bound RAM. Idle face eases into the lower-left corner-peek. Verified: clean 12 s stream, no desync. |
| WIFI-1 | Wireless audio transport: device Wi-Fi + TCP server + mDNS `atom.local`; host `--wifi` socket | done | `firmware/device` + `local-ai/capture_serial.py`. Same `@@WAVSTART`/`@@C`/`@@WAVEND` framing over TCP; the `out` sink is USB serial or the connected client, so USB keeps working. Non-blocking connect (`begin()` once + auto-reconnect), optional `ATOM_TOKEN`; creds in gitignored `src/wifi_config.h`. Serial `ip`/`scan` diagnostics. Verified end to end on hardware: connect, stream, transcribe, clean stop over WiFi. |
| SERVICE-1 | Daily listener: always-on host capture that auto-reconnects and autostarts at logon | done | `tools/atom-listener.ps1` + `install-daily-task.ps1`/`uninstall-daily-task.ps1`; `local-ai/DAILY.md`. `capture_serial.py --reconnect` stays up across device reboots / WiFi drops / sleep; `--sessions-dir` writes one timestamped folder per meeting to `~/Atom/Recordings`; `--log` to `~/Atom/atom-listener.log`. Autostart via a hidden logon shortcut (or a scheduled task when installed elevated). Also writes a structured Meeting_Note per meeting (`--note`, Ollama `gemma3:4b`): `session.note.json` + `.md`. Recordings/logs live outside the repo. Verified running + reconnecting + note generation. |
| NUDGE-1 | Reminder nudges: scheduled reminders drive the companion face + a host toast | done | `local-ai/nudges.py` + `tools/toast.ps1`, wired into the daily listener (`--nudges`). Human-editable `~/Atom/reminders.txt` (one-off / daily / weekly); a due reminder shows the `nudge` Face_State + a soft speaker knock + a toast, long-press acks, swipe-up snoozes. Driven from the listen loop so it never interrupts a recording; file edits picked up live; only fires reminders due after startup. Logic + plumbing verified; live device/gesture check with the user. The local v1 of R13 (full calendar-sourced delivery stays SLICE-11). |

## Remaining — companion transport

| ID | Item | Status | Effort | Value | Notes |
|----|------|--------|--------|-------|-------|
| BLE-1 | BLE bridge to iPhone: on-device Opus encode + BLE GATT audio stream + a native iOS (Core Bluetooth) app; phone pushes Nudges back to the face | needs-decision | XL | Med | The pocket/wearable path. ESP32-S3 is BLE-only (no BT Classic; iPhone needs BLE or MFi regardless); raw PCM will not fit BLE, so Opus (~16-32 kbps) is required. Aligns with the spec's BLE bridge (SPIKE-C, SLICE-7/12). Largest cost is the new iOS app. |

## Remaining — product build (best value-to-effort first)

| ID | Item | Status | Effort | Value | Tasks / Reqs | Notes |
|----|------|--------|--------|-------|--------------|-------|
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
