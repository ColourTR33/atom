# Changelog

Notable changes to the Atom build tooling and specs. The format follows
[Keep a Changelog](https://keepachangelog.com/). The product is pre-release, so
everything sits under Unreleased.

## [Unreleased]

### Fixed

- **Continuous meeting streaming no longer desyncs at the stop boundary** (STREAM-1). The companion streams the mic as a series of `@@C <n>` chunks between `@@WAVSTART` and `@@WAVEND`, but the host framing desynced exactly when a recording stopped: the capture task on core 0 was still writing a chunk's PCM while core 1 wrote `@@WAVEND` and resumed its status log, so the two cores' bytes interleaved on the shared USB serial and the host read a corrupted line. The capture task on core 0 now writes `@@WAVEND` itself as it exits the stream, so the stop marker is always sequenced right after the last chunk on a single core and cannot interleave with chunk bytes; as defence in depth the host also finalises a session if the chunk stream stalls, so a dropped marker can't hang a long meeting. A 25 s stream ends clean with a finalised transcript.

- **On-device recordings now transcribe end to end** (AI-1 + TAP-1). Two bugs: the companion's WAV stream was truncated to ~1 KB because `setTxTimeoutMs(0)` (the untethered-freeze fix) made `Serial.write` non-blocking and `streamRec` ignored the short-write count - it now honours the bytes actually written and retries, bounded so it still can't hang when nothing is reading; and Whisper's Silero VAD discarded the fairly-quiet mic audio as non-voice, so `transcribe.py` now runs with `vad_filter` off. A tap-driven recording of real speech transcribes correctly on the host.

- **Companion face firmware now runs standalone, with working touch and a visible per-state colour** (TAP-1 hardware bring-up). Four device bugs fixed: (1) USB-CDC serial now sets `setTxTimeoutMs(0)`, so the render loop no longer blocks and freezes the face a few seconds after boot whenever no host is reading the port - the root of "graphics frozen, touch dead" when run untethered; (2) the CST816 touchscreen is initialised (interrupt/report register 0xFA) so it reports touches instead of only ACKing at 0x15; (3) the CO5300 AMOLED runs at the library-default QSPI clock instead of 80 MHz, so full-frame writes land (at 80 MHz only the short eye-band strip got through); (4) each Face_State tints the whole background so the colour reads on the panel (the colour-from-behind halo was hidden behind the opaque white face). Demo auto-cycling is off by default. Verified untethered on hardware: the face stays alive, a tap toggles the red recording look, a second tap returns to idle.

### Changed

- **The daily service now writes a structured Meeting_Note per meeting, and note-gen defaults to `gemma3:4b`** (SERVICE-1 / R6). Each meeting folder gains `session.note.json` + `session.note.md` - the canonical atom-core Meeting_Note (summary, decisions, action items with owner/due) - alongside the transcript. The note model default changed from `qwen3:8b` (which, with its thinking mode fighting `format=json`, did not return within 180 s on this machine) to `gemma3:4b`, which returns a clean JSON note in seconds; override with `ATOM_OLLAMA_MODEL`. If Ollama is down, the meeting still saves its transcript and only the note is skipped.

- **Idle companion face rests in a lower-left corner-peek** (STREAM-1 follow-up). Matching the browser preview, the renderer eases the whole avatar (face, aura, eyes) into the bottom-left corner while idle - partly off-screen, as if resting - and slides it back to centre the moment any active Face_State takes over. Offset-only, no rescale (the device face already matches the preview's scaled size); the partial-redraw eye band follows the offset. Documented in the design doc (Atom_Avatar idle layout).

- **Host listener + IMU gesture tuning** (GEST-1 follow-up). `local-ai/capture_serial.py` is now a host listener: it opens the board without resetting it, maps each `@@GESTURE`/`@@IMU` event to its action, and pipes a tap-driven recording straight into Whisper (`--transcribe`) or the full Meeting_Note pipeline (`--note`). On the device, IMU motions were tuned: tilt-lean direction corrected, shake made more sensitive and clearly visible, and face-down DND debounced + tightened (needs a near-flat screen-down) and decoupled from the local capture, so handling can't silently mute a recording - an explicit tap always records live.

- **Companion face polish** (TAP-1 follow-up). Mic gain lowered 5 -> 3 so loud speech no longer clips at full scale. A Face_State colour change is now a single optimised rebake - the colour snaps instead of fading over several frames and the opaque face interior is drawn by a straight copy rather than a per-pixel blend - so the switch no longer stutters (bake-window render dropped from ~94 ms to ~26 ms).

- **Reconciled the implementation plan to the companion face** (CHORE-1). Tasks 12.4 and 15.1 in `tasks.md` dropped the LED_Ring, dual-arc, and 1950s-nucleus/orbits wording for the on-screen `Status_Colour`, the split colour field, a display-fault report to the service, and the two-eyed face form. Format validation passes.

- **Reconverged the feature branches into `main`** (CHORE-2). `slice-f/companion-face` and `phase-2/atom-core` fast-forwarded onto `main`; the superseded `phase-1/approval-gate` prototype (a `.mjs` gate redone as `core/gate.ts`) folded in with a `-s ours` merge so its stale files stay out. `main` is now the single source of truth.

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

- **Reminder nudges** (NUDGE-1 / R13). The daily listener reads a human-editable `~/Atom/reminders.txt` (`YYYY-MM-DD HH:MM`, `daily HH:MM`, or `weekly <Dow> HH:MM`, then `| text`) and, when a reminder comes due, shows the `nudge` Face_State on the companion and pops a Windows toast with the text - the device is the cue, the toast carries the words. A long-press acknowledges, a swipe up snoozes (tap stays bound to recording). It is driven from the listener loop, so a reminder never interrupts a meeting in progress (it surfaces when the meeting ends), and only reminders due after the service started fire, so a mid-day start never backfires the morning's. File edits are picked up live. The companion also plays a soft three-tap knock on its ES8311 speaker when a nudge fires - synthesised on-device (low-mid taps with a short attack click) and played from the capture core, so the mic path and render loop are undisturbed. `local-ai/nudges.py` + `tools/toast.ps1`, wired via `capture_serial.py --nudges`; firmware `knock` command + `playKnock`.

- **Daily listener service** (SERVICE-1). `capture_serial.py` gained a `--reconnect` supervisor that stays up and re-establishes the connection across device reboots, WiFi drops, and PC sleep; `--sessions-dir` writes each meeting to its own timestamped folder so recordings never overwrite; and `--log` tees output to a UTF-8, tail-able file. `tools/atom-listener.ps1` runs it with daily defaults (WiFi, listen, transcribe, recordings under `~/Atom/Recordings`, log at `~/Atom/atom-listener.log`), and `tools/install-daily-task.ps1` sets it to start hidden at every logon - a scheduled task with restart-on-failure when run elevated, otherwise a user Startup shortcut (no admin). `tools/uninstall-daily-task.ps1` removes it; `local-ai/DAILY.md` documents it. Recordings and logs live outside the repo, so client audio never nears git. Verified: the service connects over WiFi, listens, reconnects, and autostarts. Nothing records until the device is tapped.

- **WiFi transport for the companion stream** (WIFI-1). The device joins WiFi (non-blocking, credentials from a gitignored `wifi_config.h`), runs a TCP server on port 3333, and advertises mDNS `atom.local`, carrying the identical `@@WAVSTART`/`@@C`/`@@WAVEND` framing over the socket. All `@@` output (audio + events) routes through one sink that is the USB serial by default or the connected TCP client, so the USB console keeps working and - with no SSID set - the device is byte-for-byte the USB-only build. `local-ai/capture_serial.py` gained `--wifi --host atom.local [--token ...]` via a small `SocketTransport` that reuses the existing reader/parser unchanged. An optional `ATOM_TOKEN` shared secret gates the server; it is off by default, so the open server is for a trusted LAN only. Connecting calls `begin()` once (re-calling it mid-attempt throws `ESP_ERR_WIFI_STATE` and stalls the join) and relies on auto-reconnect; serial `ip` and `scan` commands and a disconnect-reason log help diagnose. Verified end to end on hardware: the host connects over TCP, the device streams the mic, and the audio transcribes with a clean stop - all over WiFi.

- **Continuous chunked meeting capture + rolling transcription** (STREAM-1). The companion now streams the mic continuously instead of buffering a length-capped clip, so a recording is bounded only by host disk - built for meetings up to about two hours. `local-ai/capture_serial.py` gained a dedicated serial-reader thread (so parsing and transcription never stall the drain and overflow the device), a `Session` that writes a growing `session.wav`, and a background thread that transcribes rolling windows (default 60 s) with the Whisper model preloaded and already-transcribed audio trimmed from memory so RAM stays bounded over a long meeting.

- **Companion touch gestures** (GEST-1). The face firmware classifies tap, double-tap, long-press, and four-way swipe from the CST816 finger track. Each emits an `@@GESTURE <name>` line for the host to map to a Nudge action, with on-device feedback: single tap toggles recording, double-tap toggles mic mute (capture is silenced while muted), long-press stops capture, swipes dart the eyes with a blink, and swipe-down dims the screen to sleep (any touch wakes it). Verified on hardware - every gesture fires its event and shows visible feedback. The QMI8658 IMU adds motions too: a brisk shake dismisses (eye-wobble + blink, `@@GESTURE shake`), laying the screen face-down enables DND and mutes the mic (`@@IMU face-down`, debounced so a shake can't flap it), tilting leans the eyes, and lifting a dimmed screen wakes it (`@@IMU pick-up`). Serial `acc` streams `@@ACC` for calibration.

- **Tap-to-record + mic folded into the face firmware** (TAP-1). The companion face image now also captures: a single tap on the CST816 touchscreen (addr 0x15, reset via the XCA9554 expander at 0x20) toggles recording, the ES8311 mic streams mono 16 kHz PCM to the host on stop, and capture runs on the second core so the face keeps rendering at ~20-30 fps. Serial `rec` / `rec <n>` drive it too, and `local-ai/capture_serial.py --listen` saves a tap-driven recording for the pipeline. Verified on hardware (boot I2C scan + a transcribed capture).

- **Companion audio capture on the ESP32-S3** at `firmware/recorder/` (AUDIO-1). Captures the onboard ES8311 microphone as mono 16 kHz PCM over I2S and streams it to the host over USB CDC on a `rec` command; `local-ai/capture_serial.py` saves it as a WAV for the pipeline. Uses only the Arduino core ESP_I2S + Wire with Waveshare vendored es8311 driver (Apache-2.0); no AXP2101 setup needed on this board. Verified on the physical board: an 8 s capture produced a valid 16 kHz WAV with real signal, and Whisper transcribed a phrase spoken during capture. The capture half of Req 5 / task 12.7; on-device Opus and flash buffering (Spike-B) are the next firmware steps, and transcription stays on the host.

- **Local on-device STT + note-gen pipeline** at `local-ai/` (AI-1). A fully offline meeting-note pipeline: audio -> faster-whisper (Whisper STT, Req 5) -> a local Ollama model (summary / decisions / actions, Req 6) -> the atom-core Note_Serializer renders the canonical Meeting_Note. It is the on-device branch of the AI orchestrator (Req 16.1), so no content leaves the machine - no Google, no Deepgram. Ollama does not transcribe audio on stock builds, so Whisper and Ollama are used together. Self-verifying test: Windows SAPI speaks a known phrase, Whisper transcribes it, the words are asserted back, then the note and serializer run. Runs on CPU, no GPU needed.

- **Durable walking skeleton + Review_Queue** at `service/` (BUILD-2). The approval-gate service now persists: `journal.ts` appends every state-changing request to a JSONL log and `persistent-service.ts` replays it on startup, so the gate, the idempotency ledger, the Review_Queue, the mock sink, and the WORM Audit_Log rebuild exactly; at-most-once (Property 19) now holds across a restart (task 13.4). Adds Review_Queue list and discard - a discarded item can no longer be approved or take effect - backed by a new discard on the core gate. 3 more service tests.

- **Structural reply recipients** in atom-core at `core/reply-recipients.ts` (CORE-4). Reply and reply-all recipients are computed from the thread structure (from / to / cc) and the mode only, never from message content, so instruction-bearing content cannot add, remove, or change a recipient. Realises Property 22 (Req 11.3, the pure part of tasks 8.4/8.5); 6 tests including an adversarial-content case.

- **Walking-skeleton approval gate service** at `service/` (BUILD-1). A TypeScript Atom_Service proving the central invariant end to end: a TLS 1.3 mutual-TLS gateway authenticates each Device_Certificate (certless rejected 401, revoked 403), the server-side gate from `core/gate.ts` is the only producer of effect authorizations, an append-only WORM Audit_Log records every approve/edit/effect, and a mock sink plus a client harness exercise create/edit/approve/requestEffect. Realises tasks 2.2-2.4 and Properties 18 and 19; 5 `node --test` cases including a real mTLS round trip with openssl-minted certs.

- **Nudge delivery scheduling** in atom-core at `core/nudge-schedule.ts` (CORE-2). Pure selection of which open Nudges to deliver now: non-snoozed Urgent_Nudges bypass Quiet_Hours, focus suppression, and the hourly throttle; non-urgent Nudges fill the remaining hourly slots in descending Nudge_Rank; snoozed Nudges wait. With a wrapping Quiet_Hours window helper and a per-clock-hour throttle counter. The pure part of tasks 11.3/11.4; 12 tests.

- **Audit_Log retention and export** in atom-core at `core/audit-export.ts` (CORE-3). A 24-month retention cutoff with day clamping, UTC-range selection capped at 100,000 entries, RFC-4180 CSV export reusing `core/csv.ts`, and the unencrypted-snapshot warning. The pure part of task 14.4; 7 tests.

- **Serial Face_State control for the companion firmware** at `firmware/device/` (FACE-1). The device now accepts `state <name>`, `demo on|off`, `list`, and `ping` over USB CDC, so the face reflects real events instead of only the boot auto-demo. Built, flashed, and smoke-tested on COM3; the device README documents the protocol and the corrected `Arduino_GFX` 1.7.0 pin.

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
