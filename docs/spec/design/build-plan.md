## Build Plan

Dependency-ordered so the tasks phase can follow it. A walking skeleton proves the approval gate end to end before any workflow is layered on; then vertical slices each deliver one user-visible workflow. Scope is not dropped — every requirement lands in a slice. Spikes run first (or in parallel) to retire the riskiest unknowns.

### Phase 0 — De-risking spikes (do these first)

Each spike is time-boxed and produces a go/no-go note that can change a decision above.

- **Spike-A — Projector PSA accessibility-tree quality (highest risk).** Probe the Projector PSA Windows desktop client with UI Automation and the Projector web app with the browser accessibility tree: can cells, codes, roles, and save/submit controls be read and driven reliably, and read back character-exact (Req 4.1/4.25)? Decides how much screen-vision fallback the UI_Navigator needs. Blocks Slices C and D.
- **Spike-B — Companion compressed-audio WER.** Record 16 kHz mono through the I2S mic, encode Opus at 12/16/24 kbps, measure WER and confirm 90 minutes fits flash beside two OTA images (Req 19.20, 5.13 exclusion, decision R6). Decides KTD-7 bitrate and the flash layout.
- **Spike-C — iOS background BLE bridge.** Measure how long the Atom_Mobile can sustain the companion BLE bridge while backgrounded/suspended, using CoreBluetooth state preservation and background modes (Req 1.9/1.19). Decides whether mobile is a viable bridge or desktop-only.
- **Spike-D — Kiro IDE reading git-ignored paths.** Confirm whether Kiro IDE agents read `.kiro/.local/Clients/` via workspace settings or a local MCP bridge (Req 21.10). Decides the provisioner's IDE-exposure mechanism.
- **Spike-E — Screen-share detection.** Determine reliable signals for active screen sharing across common meeting apps on Windows and macOS (Req 4.13, 13.5/13.13). Decides how focus suppression and Navigator holds are triggered.
- **Spike-F — Google scope model.** Confirm the Internal OAuth client avoids restricted-scope verification/CASA in the consultancy's Workspace org, and observe admin-policy block behavior for Gmail/Chat scopes (KTD-4, Req 2). Decides the auth onboarding path.
- **Spike-G — Physical-vs-synthetic input + system-wide Escape.** Validate injected-input discrimination (Windows low-level hook injected flags; macOS `CGEvent` source tag) and system-wide `Escape` capture scoped to automation only (Req 4.22, 18.4). Blocks the Navigator stop guarantees.
- **Spike-H — ESP-IDF v6.x / Mbed TLS 4.1 pin.** Identify the ESP-IDF v6.x release that bundles Mbed TLS 4.1 LTS+ (Open Issue OI-1). Blocks firmware work.

### Phase 1 — Walking skeleton: the approval gate end to end

Build the minimum that proves the central invariant: `atom-core` skeleton (domain types + Approval binding + `authorize_effect`), a minimal client Review_Queue, a stateless mTLS service with Device_Certificate auth, the server-side gate, a mock effect sink, and the append-only Audit_Log. Acceptance: an effect fires only for a Draft_Version holding a bound Approval; an edit revokes it; every approve/edit/effect writes one audit entry (Req 11.10/11.11/11.14, 12.7/12.9, 6.19). Properties 18 and 19 pass here.

### Phase 2 — Security and sync foundation

Credential_Store on TPM/Secure Enclave (Req 3.5/3.6); Vault_Key generation and the per-artifact envelope with the encrypt-only Vault_Wrapping_Key (Req 3.9–3.12); Token_Vault on Cloud HSM with per-scope OAuth (Internal client) and revocation (Req 2, 3.7/3.8); the Sync_Engine with corrected-timestamp resolution and conflict surfacing (Req 14); the full `atom-core` property suite (Properties 1–17, 20, 21, 23, 24). Confidential-processing boundary with buffer zeroization (Req 3.13/3.14).

### Phase 3 — Vertical slices

1. **Slice A — Meetings → Notes → Kiro_Workspace.** Capture (dual-channel desktop, iOS, companion), STT, Note_Generator, Note_Serializer, calendar linkage, approval, and Kiro materialization with the guard chain (Req 5, 6, 21, 16.7/16.11). Exercises the write side of the gate.
2. **Slice B — Draft responses + comms triage.** Draft_Composer with structural recipients and ZDR grounding, style learning, Tone_Override, send via Mail/Chat agents, and Req 10 triage Nudges (Req 10, 11). Exercises the send side of the gate.
3. **Slice C — Timesheets + UI_Navigator.** Resource-booking extraction, Timesheet_Assistant math, Navigator entry with read-back, Verification_Snapshot, stop pathways, `Time/` files (Req 4, 7, 20). Depends on Spike-A/G.
4. **Slice D — Expenses.** Receipt_Extractor, Expense_Assistant, duplicate rule, report grouping, Navigator entry with receipt upload (Req 9).
5. **Slice E — Calendar reminders + delivery.** Lead-time and RSVP Nudges, meeting prep, and the full delivery/throttle/Quiet_Hours/focus-suppression/snooze engine (Req 8, 13).
6. **Slice F — Companion firmware.** Pairing lifecycle, Face_State/LED machine, Nudge headers + chime, standalone capture + chunked upload, Stop_Button kill-switch, health/OTA/rollback (Req 1.4/1.5/1.9/1.13, 19, 22, 23, 24). Depends on Spike-B/H.
7. **Slice G — Offline resilience.** Offline viewing/editing, encrypted capture queue, at-most-once drain, conflict surfacing on reconnect (Req 15). Property 19 hardened here.
8. **Slice H — Privacy, retention, deletion, audit export.** Retention timers, Meeting_Note/account deletion sagas, private-notification previews, CSV + Verification_Snapshot export (Req 12.18–12.21, 16).
9. **Slice I — Accessibility + visual identity.** WCAG 2.2 AA pass, keyboard-only operation, screen-reader support, the Atom_Avatar asset pipeline and animations (Req 17, 18, 24 visual).

Slices A and B are the primary value early (they prove both sides of the gate); C/D/F depend on their spikes; E/G/H/I harden the platform.

