# Implementation Plan

## Overview

This plan builds the Atom product itself (the repo's Python tooling under `tools/` is already built and is out of scope). It follows the design's build plan exactly: Phase 0 retires the riskiest unknowns with concrete prototypes; Phase 1 proves the central invariant end to end (no send/entry/write without an Approval bound to exactly one Draft_Version); Phase 2 lays the security, sync, and shared-core foundations; Phase 3 delivers nine vertical slices, each routing every effect through the server-side approval gate and reusing the shared `atom-core`.

Languages are fixed by the design: Rust for `atom-core` and the Atom_Service (KTD-1/KTD-3), C#/.NET 8 + WinUI 3 for the Windows shell and Swift/SwiftUI for macOS/iOS (KTD-2), and C on ESP-IDF v6.x for the companion firmware. The deterministic shared-core property suite (KTD-1) certifies behaviour for every platform at once.

## Tasks

- [ ] 1. Phase 0 — De-risking spikes
  - [ ] 1.1 Spike-A: Projector PSA accessibility-tree quality harness
    - Build a Windows UI Automation probe against the Projector PSA desktop client and a browser accessibility-tree probe against the Projector web app; enumerate timesheet/expense cells, project-code fields, roles, and save/submit controls; drive and read each back
    - Exit criterion: locate and read/drive the target cells and controls reliably and read a `projector_code` back character-exact including leading zeros; emit a go/no-go note sizing how much screen-vision fallback the UI_Navigator needs
    - Unblocks: Slice C (timesheets + Navigator) and Slice D (expenses)
    - Blocked on: Projector on macOS — drive the web app vs the desktop client (OI-3)
    - _Requirements: 4.1, 4.25, 20.4_
  - [ ] 1.2 Spike-B: companion compressed-audio WER + flash-fit harness
    - Firmware test app that captures 16 kHz mono via I2S, encodes Opus at 12/16/24 kbps into a flash-encrypted partition, and measures word error rate against a short British-English reference plus bytes per 90 minutes
    - Exit criterion: pick a bitrate whose 90-minute buffer fits 16 MB flash beside two OTA images, NVS, and the factory partition, with the measured WER recorded; fixes the KTD-7 bitrate and the flash layout
    - Unblocks: Slice F companion capture and flash layout
    - _Requirements: 19.20, 5.13, 3.21_
  - [ ] 1.3 Spike-C: iOS background BLE bridge endurance harness
    - Minimal iOS app using CoreBluetooth state preservation and background modes acting as a companion BLE bridge; measure how long it sustains the relay while backgrounded and suspended
    - Exit criterion: measured background relay duration and failure modes recorded; decide whether the Atom_Mobile is a viable bridge or the bridge is desktop-only
    - Unblocks: Slice F bridge selection and mobile bridging in Slices C/E
    - Blocked on: iOS background BLE bridge expectations (OI-5)
    - _Requirements: 1.9, 1.19_
  - [ ] 1.4 Spike-D: Kiro IDE git-ignored read harness
    - Prototype both candidate mechanisms — Kiro workspace settings exposing `.kiro/.local/Clients/` and a local Kiro MCP bridge — and confirm a Kiro IDE agent can read the git-ignored path
    - Exit criterion: one mechanism demonstrably reads the ignored path; decide the provisioner's IDE-exposure mechanism
    - Unblocks: Slice A Kiro_Workspace provisioner
    - Blocked on: Kiro IDE git-ignored read mechanism — workspace settings vs MCP bridge (OI-6)
    - _Requirements: 21.10_
  - [ ] 1.5 Spike-E: screen-share detection probe
    - Build Windows and macOS probes that detect active screen sharing across common meeting apps
    - Exit criterion: reliable per-OS signal(s) identified with known gaps documented; decides how focus suppression and Navigator holds are triggered
    - Unblocks: Navigator holds in Slice C and focus suppression in Slice E
    - Blocked on: screen-share detection unevenness across meeting apps (OI-4)
    - _Requirements: 4.13, 13.5, 13.13_
  - [ ] 1.6 Spike-F: Google Internal OAuth scope probe
    - Register an Internal OAuth app in the consultancy's Workspace org; request Calendar/Mail/Chat read scopes and Mail/Chat send scopes in separate consent requests; observe verification/CASA exemption and the admin-policy block response
    - Exit criterion: confirm the Internal client avoids restricted-scope verification and CASA, and capture the admin-policy-block response path; decides the auth onboarding path
    - Unblocks: Phase 2 Account_Manager/OAuth (Req 2) and the Slice B Mail/Chat agents
    - Blocked on: OAuth client type Internal vs External (KTD-4)
    - _Requirements: 2.1, 2.5, 2.3_
  - [ ] 1.7 Spike-G: physical-vs-synthetic input + system-wide Escape harness
    - Build a Windows low-level keyboard hook (`WH_KEYBOARD_LL`) with injected-input-flag discrimination and a macOS `CGEventTap` with `CGEvent` source-tag discrimination; capture `Escape` system-wide only while a test automation flag is set; verify Navigator-generated motion never self-stops and physical motion over 5 px / 500 ms does
    - Exit criterion: measured control-release latency under 200 ms on physical input and `Escape` capture scoped to automation that otherwise passes through; residual risk noted for remote-desktop sessions
    - Unblocks: Slice C Navigator stop guarantees
    - Blocked on: physical-vs-synthetic input reliability across input stacks (OI-12)
    - _Requirements: 4.22, 18.4_
  - [ ] 1.8 Spike-H: ESP-IDF v6.x / Mbed TLS 4.1 pin harness
    - Build a trivial ESP32-S3 firmware against candidate ESP-IDF v6.x releases and confirm which release bundles Mbed TLS 4.1 LTS or later and exposes PSA Crypto
    - Exit criterion: a pinned ESP-IDF v6.x release that satisfies both the v6.x floor and the Mbed TLS 4.1 LTS+ floor
    - Unblocks: Slice F firmware
    - Blocked on: ESP-IDF release that bundles Mbed TLS 4.1 LTS vs the v6.0/Mbed TLS 4.0 conflict (OI-1)
    - _Requirements: 1.4, 3.22_

- [ ] 2. Phase 1 — Walking skeleton: the approval gate end to end
  - [ ] 2.1 Scaffold the `atom-core` Rust library with gate domain types
    - Create the `atom-core` crate and define the canonical domain types Draft, DraftVersion (id, recipients, body, slots, tone), Approval (item, draft, version, mode, device, utc), ItemId/VersionId/DeviceId; implement Approval binding and revocation and `authorize_effect(version_id) -> Authorized | Blocked`; add a stable IdempotencyKey plus a `give_effect(action, ledger)` helper
    - Set up `proptest` and a WebAssembly headless test target so the core runs fast in CI (KTD-1)
    - _Requirements: 11.10, 11.11, 15.10_
  - [ ] 2.2 Stateless Atom_Service skeleton with mTLS Device_Certificate auth
    - Stand up the Rust service with a TLS 1.3 + mutual-TLS API gateway; verify each Device_Certificate chains to the service CA, is within validity, and is unrevoked; deny any request without a valid certificate with an authentication error and retain untransmitted client data locally on transport failure
    - _Requirements: 3.2, 3.3, 3.4_
  - [ ] 2.3 Review_Queue service, server-side approval gate, and mock effect sink
    - Implement `approve(itemId, versionId, mode?)`, `edit(itemId, newContent)` that creates a new DraftVersion and revokes the bound Approval, and the server-side gate as the only producer of send / Navigator_Job / Kiro_Workspace-write authorizations; route a mock effect sink through the gate; add a minimal client harness that creates, edits, approves, and requests effects on items
    - _Requirements: 11.14, 12.7, 6.19_
  - [ ] 2.4 Append-only Audit_Log (WORM) for approve/edit/effect
    - Implement an append-only store that writes one immutable entry per approve/edit/discard and one per effect (send, Navigator run, Kiro write), recording item id, type, action, Draft_Version, mode, acting device, and UTC; reject any modify or delete outside expiry/erasure
    - _Requirements: 12.9, 12.16_
  - [ ]* 2.5 Property test — Property 18 (approval gate binds effects to one Draft_Version)
    - Model-based test over interleavings of approve, edit, and effect-request for a send, a Navigator_Job, and a Kiro write; assert an effect is authorized iff an Approval is currently bound to exactly that Draft_Version and that any edit creates a new version and revokes the prior Approval
    - Property-based test per design Property 18 — Feature: atom-assistant, Property 18; minimum 100 cases
    - _Requirements: 11.10, 11.11, 11.14, 12.7, 6.19_
  - [ ]* 2.6 Property test — Property 19 (at-most-once effect of queued actions)
    - Generate sequences of queued actions including actions retained and re-sent after a lost result; assert each action key gives effect at most once, producing no more than one Approval, Draft_Version, send, Navigator_Job, Kiro write, or Audit entry
    - Property-based test per design Property 19 — Feature: atom-assistant, Property 19; minimum 100 cases
    - _Requirements: 15.10_
  - [ ] 2.7 Checkpoint — approval-gate milestone
    - Ensure all tests pass, ask the user if questions arise.

- [ ] 3. Phase 2 — Shared-core deterministic suite (`atom-core`)
  - [ ] 3.1 Expose `atom-core` to the platform shells over FFI
    - Add UniFFI bindings for Swift and a C-ABI surface for .NET (csbindgen-style); publish the canonical domain types and their equality definitions (Meeting_Note equality per Req 6.11); keep the WebAssembly test target green
    - _Requirements: build plan (design.md)_
  - [ ] 3.2 Note_Serializer: `serialize_note` / `parse_note`
    - Emit canonical frontmatter (exactly four keys in fixed order, `projector_code` always quoted, `meeting_date` unquoted, `""` for unmatched/unlinked) then fixed body sections with unique machine markers; implement the strict inverse parser routing unmapped body text verbatim to `free_text` and reporting the first non-conforming line
    - _Requirements: 6.9, 6.10, 6.11, 6.12, 6.13, 6.14, 6.15_
  - [ ]* 3.3 Property tests — Note_Serializer (Properties 1–5)
    - Property 1 frontmatter format; Property 2 value round trip; Property 3 canonical byte-fixpoint; Property 4 conforming-edit verbatim preservation and fixpoint; Property 5 non-conforming frontmatter rejection; custom generators produce notes with Markdown/YAML/newline-bearing text and empty/populated lists
    - Feature: atom-assistant, Properties 1–5; minimum 100 cases each
    - _Requirements: 6.9, 6.11, 6.12, 6.13, 6.14, 6.15_
  - [ ] 3.4 Manifest YAML codec + `projector_code` emit/read
    - Implement `write_manifest` (every string value quoted) and `read_manifest` (reject an unquoted `projector_code` with file and 1-based line); define the Client_Manifest and Project_Manifest schemas with `projector_code` always a string
    - _Requirements: 21.17, 21.20, 21.22, 20.5_
  - [ ]* 3.5 Property tests — projector_code round trip + unquoted rejection (Properties 6, 7)
    - Property 6 `projector_code` string round trip including leading zeros across manifests, frontmatter, and the project directory; Property 7 unquoted `projector_code` rejection naming file and line
    - Feature: atom-assistant, Properties 6–7; minimum 100 cases each
    - _Requirements: 21.20, 21.21, 20.5, 21.22_
  - [ ] 3.6 CSV codec: `csv_encode_row` / `csv_parse` (RFC 4180)
    - Encode fields containing commas, double quotes, carriage returns, and newlines; implement the parser as the exact inverse
    - _Requirements: 12.19_
  - [ ]* 3.7 Property test — CSV round trip (Property 8)
    - For any table of field values including special characters, parsing the encoded rows returns the original values unchanged
    - Feature: atom-assistant, Property 8; minimum 100 cases
    - _Requirements: 12.19_
  - [ ] 3.8 Nudge_Rank comparator: `nudge_rank_cmp`
    - Implement the strict total order over recorded NudgeAttrs, reference time, and unique id, following the Req 10.8 key sequence, reading no live data
    - _Requirements: 10.8, 10.9_
  - [ ]* 3.9 Property test — Nudge_Rank total order (Property 9)
    - Assert irreflexivity, antisymmetry, transitivity, and totality; relative order stays fixed until a recorded attribute changes; order computed solely from recorded attributes
    - Feature: atom-assistant, Property 9; minimum 100 cases
    - _Requirements: 10.8, 10.9_
  - [ ] 3.10 Timesheet math: `round_line_hours`, `day_total`, `split_overlap`
    - Single half-up rounding of summed unrounded minutes to the configured increment; day total as the sum of rounded lines; equal-share overlap split distributing remainder minutes one each in ascending (start, id); a minute-disjoint assembler
    - _Requirements: 7.4, 7.7, 7.8_
  - [ ]* 3.11 Property tests — timesheet math (Properties 10, 11, 12)
    - Property 10 rounding and day-total identity; Property 11 overlap split sums to the interval; Property 12 calendar minutes disjoint across Timecard_Lines; generators cover exact-half rounding and overlapping events
    - Feature: atom-assistant, Properties 10–12; minimum 100 cases each
    - _Requirements: 7.4, 7.7, 7.8_
  - [ ] 3.12 Merchant normalization + duplicate rule
    - Implement `normalize_merchant` (lowercase, strip punctuation, collapse whitespace, remove legal-entity suffixes; idempotent) and `merchants_match` (Levenshtein distance at most 2 on normalized forms)
    - _Requirements: 9.10_
  - [ ]* 3.13 Property test — merchant normalization + match (Property 15)
    - `normalize_merchant` idempotent and invariant to case/punctuation/spacing/legal suffixes; `merchants_match` holds exactly when normalized edit distance is at most 2
    - Feature: atom-assistant, Property 15; minimum 100 cases
    - _Requirements: 9.10_
  - [ ] 3.14 Slug sanitization + collision resolution
    - Implement `sanitize_slug` (single path component, 1–64 chars, `[A-Za-z0-9_-]`, never empty/`.`/`..`/absolute/reserved, fallbacks client/project/meeting/expense-report) and `resolve_collision` (append the smallest integer ≥2, truncating the base as needed)
    - _Requirements: 21.16, 21.24, 21.40_
  - [ ]* 3.15 Property tests — slug safety + collision resolution (Properties 13, 14)
    - Property 13 slug sanitization safety including path-escape resolution inside `Clients/`; Property 14 deterministic bounded collision resolution; generators cover unicode, separators, dots, and reserved names
    - Feature: atom-assistant, Properties 13–14; minimum 100 cases each
    - _Requirements: 21.16, 21.24, 21.40_
  - [ ] 3.16 Sync conflict resolution: `resolve_conflict`, `is_reinstatement_blocked`
    - Select the change with the latest corrected edit timestamp, tie-broken by lowest device id; block any change that would reinstate a confirmed deletion or leave a revoked Approval holding an Approval
    - _Requirements: 14.5, 14.6, 14.7, 14.15_
  - [ ]* 3.17 Property tests — sync convergence + reinstatement block (Properties 16, 17)
    - Property 16 convergence regardless of arrival order; Property 17 no revoked Approval reinstated and no confirmed deletion resurrected; generators produce conflicting change sets with arrival permutations
    - Feature: atom-assistant, Properties 16–17; minimum 100 cases each
    - _Requirements: 14.5, 14.6, 14.7, 14.15_
  - [ ] 3.18 Action-tracker merge: `merge_actions`
    - Preserve every checkbox state and text edit on disk, never re-add a user-deleted action id, and append only genuinely new action ids by stable identifier
    - _Requirements: 21.31, 21.32_
  - [ ]* 3.19 Property test — action-tracker merge (Property 20)
    - For any on-disk `actions-tracker.md` and any incoming items, merge preserves edits and deletions and appends only new ids
    - Feature: atom-assistant, Property 20; minimum 100 cases
    - _Requirements: 21.32_
  - [ ] 3.20 Face_State precedence + overlays: `select_primary_face_state`, `visible_overlays`
    - Implement the fixed precedence order and the protected recording-halo/elapsed and `PRESS TO STOP` overlays independent of the primary state; emit a cross-language contract-vector fixture set for the companion firmware
    - _Requirements: 24.3, 24.4, 24.12_
  - [ ]* 3.21 Property test — Face_State precedence + protected overlays (Property 21)
    - Over all 2^k condition combinations, the primary is the first holding condition in order; recording halo and elapsed time show whenever recording; `PRESS TO STOP` shows whenever the Navigator is active
    - Feature: atom-assistant, Property 21; minimum 100 cases
    - _Requirements: 24.3, 24.4, 24.12_
  - [ ] 3.22 Due-date resolver + calendar-linkage selector (pure)
    - Implement `resolve_due_date(meeting_date, home_tz, parsed_expr)` resolving against the meeting date (weekday name → first such day after the meeting date; unset and flagged when it resolves to none or more than one date) and `select_linked_occurrence(capture_interval, candidates)` picking greatest overlap, tie-broken by earlier start then first event id in character order
    - _Requirements: 6.6, 6.7, 6.16_
  - [ ]* 3.23 Property tests — due-date + calendar linkage (Properties 23, 24)
    - Property 23 deterministic due-date resolution against the meeting date; Property 24 greatest-overlap calendar linkage with the stated tiebreaks
    - Feature: atom-assistant, Properties 23–24; minimum 100 cases each
    - _Requirements: 6.6, 6.7, 6.16_
  - [ ] 3.24 Checkpoint — shared core certified
    - Ensure all tests pass, ask the user if questions arise.

- [ ] 4. Phase 2 — Security foundation (keys, vault, tokens, confidential AI)
  - [ ] 4.1 Credential_Store on TPM 2.0 / Secure Enclave (fail-closed)
    - Hold session credentials, the mTLS private key, and the Vault_Key only as non-exportable keys (Windows TPM-bound CNG Platform Crypto Provider key, rejecting DPAPI-without-TPM; Apple Secure Enclave key in the Keychain); fail closed and report the unavailable keystore on absence/disable; replace the sign-in action with a keystore-required message on a device with neither keystore
    - Blocked on: whether Intel Macs without a Secure Enclave are in scope (OI-9)
    - _Requirements: 3.5, 3.6, 3.34_
  - [ ]* 4.2 Unit tests — keystore-absent fail-closed and no-keystore sign-in block
    - _Requirements: 3.6, 3.34_
  - [ ] 4.3 Vault_Key + Vault_Wrapping_Key envelope scheme
    - Generate the Vault_Key on-device as non-exportable; derive and publish the encrypt-only Vault_Wrapping_Key; encrypt each Vault_Artifact under a per-artifact AES-256-GCM key wrapped by the Vault_Key (client) or the Wrapping_Key (service/companion); withhold the Vault_Key from the service and companion; implement the permanent-unreadable loss semantics
    - Blocked on: whether the first release offers no Vault_Key escrow/recovery (OI-8)
    - _Requirements: 3.9, 3.10, 3.11, 3.12, 3.35_
  - [ ] 4.4 Zero-knowledge artifact storage + per-account access control (service)
    - Store Vault_Artifacts as `{ciphertext, wrapped_key, aad}` wrapping service-generated keys with the Wrapping_Key (writing artifacts the service cannot read); encrypt other state (Review_Queue, Nudge, Audit) with service-managed AES-256-GCM; restrict read and write to the owning account and deny cross-account access with an error
    - _Requirements: 3.12, 3.15, 3.17, 3.18_
  - [ ] 4.5 Token_Vault on Cloud HSM
    - Store Google OAuth refresh tokens only in the Cloud HSM-backed vault partitioned per Scope_Group; never release a token to any client or companion; provide a purge-on-revocation path within 10 seconds
    - _Requirements: 3.7, 3.8, 2.7_
  - [ ] 4.6 AI orchestrator + zero-data-retention allow-list gate + confidential processing
    - Make the orchestrator the single enforcement point that checks every STT/vision/LLM destination against the configured ZDR endpoint allow-list (or on-device model), blocking a non-allow-listed or unreadable-list request before any content leaves, failing the operation, and writing a no-content Audit entry; run inference inside the confidential-processing boundary and zeroize plaintext buffers on completed/failed/cancelled
    - _Requirements: 16.1, 16.15, 3.13, 3.14_
  - [ ]* 4.7 Integration tests — mTLS rejection and ZDR block path
    - Deny absent/invalid/revoked Device_Certificates; block a non-allow-listed AI destination with a no-content Audit entry
    - _Requirements: 3.4, 16.15_
  - [ ] 4.8 Checkpoint — security foundation
    - Ensure all tests pass, ask the user if questions arise.

- [ ] 5. Phase 2 — Account_Manager and Google OAuth scope control
  - [ ] 5.1 Sign-in + per-Scope_Group OAuth consent (Internal client)
    - Request OAuth consent per Scope_Group (Calendar/Mail/Chat) with read scopes separate from send scopes; on grant, place the refresh token in the Token_Vault with no client or companion copy; show the sign-in screen within 5 seconds of first launch
    - Gated on Spike-F (Internal OAuth scope model)
    - Blocked on: OAuth client type Internal vs External (KTD-4)
    - _Requirements: 2.1, 2.5, 2.13, 1.7_
  - [ ] 5.2 Scope grant-state tracking + revocation
    - Track Granted / Ungranted{cause} / Paused with the three causes (admin-policy block, awaiting re-authorization, not granted); enable send per group separately; record a declined/blocked read as ungranted without touching other groups; on revoke, purge that group's tokens within 10 seconds while retaining others
    - _Requirements: 2.3, 2.6, 2.7, 2.8_
  - [ ] 5.3 Scope-gated feature degradation + re-authorization
    - Make features needing an ungranted/paused group non-interactive with the stated cause while keeping independent features interactive; raise exactly one Nudge within 60 seconds on credential rejection; pause the group's agent processing; on re-auth, restore features and agents, release held items, and close the Nudge
    - _Requirements: 2.2, 2.4, 2.9, 2.10, 2.11, 2.12_
  - [ ] 5.4 Inactivity lock + failed-unlock wipe
    - After 15 idle minutes, hide content and require Windows Hello / Touch ID / Face ID, keeping the recording indicator and pause/resume/stop operable during a capture; after five failed unlocks, wipe session credentials (retaining the mTLS key and Vault_Key) and force a full Google re-authentication
    - _Requirements: 3.31, 3.32, 3.33_
  - [ ]* 5.5 Unit tests — three scope-ungranted causes and lock/wipe thresholds
    - _Requirements: 2.3, 3.32_
  - [ ] 5.6 Checkpoint — account and OAuth
    - Ensure all tests pass, ask the user if questions arise.

- [ ] 6. Phase 2 — Sync_Engine, settings, and offline-ledger foundation
  - [ ] 6.1 Sync_Engine replication + corrected-timestamp clock offset
    - Replicate Review_Queue items, Meeting_Notes, Nudge state, Project_Mappings, Resource_Bookings, and settings across clients within 15 seconds; measure each device's clock offset against the service clock at each sync cycle; replicate only the reduced companion state within 5 seconds
    - Blocked on: whether the corrected-edit-timestamp rule is acceptable given residual offset drift (OI-17)
    - _Requirements: 14.1, 14.2, 14.3, 14.4_
  - [ ] 6.2 Conflict resolution + sync-conflict Review_Queue items
    - Apply `atom-core::resolve_conflict` / `is_reinstatement_blocked`; retain superseded versions 30 days; emit one sync-conflict Review_Queue item per superseded version listing differing fields with each version's device id and corrected timestamp; guarantee convergence once every device completes a cycle after the last change
    - _Requirements: 14.5, 14.6, 14.7, 14.8, 14.9, 14.15_
  - [ ] 6.3 Sign-out safeguards + Vault_Key wipe + sync-conflict apply
    - Cryptographically wipe local user content (excluding Kiro files) and Credential_Store keys within 10 seconds of a confirmed no-unsynced-change sign-out; require a confirmation stating the unsynced count; require a Vault_Key-loss confirmation when no other client holds it; apply an approved sync-conflict item as a new change leaving the item with no Approval
    - _Requirements: 14.10, 14.11, 14.12, 14.14_
  - [ ] 6.4 Working_Hours, time zone, and holiday settings
    - Configure Working_Hours (days, start/end, daily target) with validation, a default Work Location, an IANA home time zone, and a regional public-holiday calendar sourced from Google's holiday calendar; reject invalid values keeping the previous value; sync as settings
    - _Requirements: 20.1, 20.2_
  - [ ]* 6.5 Integration test — convergence across devices with permuted arrival order
    - _Requirements: 14.15_
  - [ ] 6.6 Checkpoint — sync and settings
    - Ensure all tests pass, ask the user if questions arise.

- [ ] 7. Slice A — Meetings → Notes → Kiro_Workspace
  - [ ] 7.1 Scaffold Atom_Desktop (WinUI 3) and Atom_Mobile (SwiftUI) shells + Review_Queue
    - Scaffold the WinUI 3 (.NET 8) Windows app and the SwiftUI macOS/iOS apps bound to `atom-core` via FFI; promote the Phase 1 harness into the real cross-device Review_Queue (creation-order list, filter by type, approve/edit/discard, Save as Draft / Final Submit choice preselected to Save as Draft, expandable citations, in-progress read-only state)
    - _Requirements: 12.1, 12.2, 12.3, 12.4, 12.5, 12.6_
  - [ ] 7.2 Client install gating + update mechanism
    - Gate install/run to Windows 11 22H2+ (x64/ARM64) and macOS 14.2+ (Apple Silicon/Intel) and block other OS/arch with the supported-list message; check for updates at least every 24 hours; show the available version id within 60 seconds; apply a desktop update only after both the Atom_Security_Profile signature and the platform code-signature verify, keeping the prior version on failure and stating which verification failed; show the installed version id
    - _Requirements: 1.1, 1.2, 1.3, 1.6, 1.10, 1.11, 1.12, 1.14, 1.15, 1.18_
  - [ ]* 7.3 Unit test — blocked install on unsupported OS/arch
    - _Requirements: 1.6_
  - [ ] 7.4 Transcription_Engine: consent gate, capture drivers, indicators
    - Require recording-consent Approval on the capturing client before any audio and cancel on decline; capture dual-channel on desktop (WASAPI loopback + mic on Windows; Core Audio process taps / ScreenCaptureKit + mic on macOS) and device-mic on iOS including while screen-locked; record at 16 kHz+, cap at 4 hours; offer pause/resume/stop and a recording indicator updated at least every 5 seconds; pre-check OS microphone and system-audio permissions and name any missing one
    - _Requirements: 5.1, 5.2, 5.3, 5.4, 5.5, 5.6, 5.7, 5.8, 5.21_
  - [ ] 7.5 Transcript assembly: offsets, speaker labels, markers, custom vocabulary
    - Record per-segment offsets at 1-second-or-finer excluding paused time; attribute optional speaker labels with an unidentified fallback; seed custom vocabulary capped at 500×100 from manifest names/keywords; write pause/interruption markers with whole-second durations; mark partial Transcripts; run STT through the AI orchestrator (Deepgram ZDR) with on-device Whisper fallback and deliver within 5 minutes per 60 minutes; retain audio and show a failure indication when transcription cannot produce a Transcript
    - _Requirements: 5.9, 5.10, 5.11, 5.12, 5.14, 5.15, 5.17, 5.18, 5.19, 5.20_
  - [ ]* 7.6 Integration test — STT word error rate on the British-English reference set
    - Benchmark against a ≥60-minute 16 kHz, SNR ≥15 dB British-English reference and release-gate at WER ≤10%
    - _Requirements: 5.13_
  - [ ] 7.7 Project directory + Project_Mapping matching + manifest hydration
    - Maintain the active project directory with zero-padded codes (via `atom-core`); hydrate from Client/Project manifests; match `client_slug`/`projector_code` for a source meeting and mark unmatched; resolve source disagreements by precedence; mark an item `Unassigned` on zero or multiple code matches
    - _Requirements: 20.3, 20.5, 20.9, 20.10, 6.2_
  - [ ] 7.8 Note_Generator → Meeting_Note in the Review_Queue
    - Produce a Meeting_Note within 5 minutes with a ≤200-token executive summary, a decision list, and an action-item list (empty lists allowed); set `client_slug`/`projector_code` from Project_Mapping; record segment-resolving timestamps on decisions and actions; resolve the user's action due dates via the `atom-core` resolver; mark partial-source; place in the Review_Queue with no Approval; serialize via `atom-core`
    - _Requirements: 6.1, 6.2, 6.3, 6.4, 6.5, 6.6, 6.7, 6.8_
  - [ ] 7.9 Calendar linkage (greatest overlap) without modifying events
    - Link the Meeting_Note to the non-all-day, non-cancelled, non-declined occurrence of greatest overlap via the `atom-core` selector, record the `calendar_event_id`, and never modify the Google Calendar event
    - _Requirements: 6.16, 6.17_
  - [ ] 7.10 Kiro_Workspace provisioner: designation, guard chain, atomic writes
    - Designate an Atom_Desktop and a `.kiro/.local/Clients/` path (verifying FDE active; at most one Designated_Workstation per account); run the pre-write guard chain at the start of each write (re-verify FDE, `.gitignore` excludes `.kiro/.local/`, `pre-commit`/`pre-push` guard hooks active under the effective hooks path, nothing under `.kiro/.local/` tracked) and fail closed with a Nudge naming the failed check; write via temp file + atomic rename; expose the path to Kiro IDE
    - Gated on Spike-D (Kiro IDE git-ignored read mechanism)
    - Blocked on: Kiro IDE git-ignored read mechanism (OI-6); residual hook-bypass limitation (OI-7)
    - _Requirements: 21.1, 21.2, 21.3, 21.4, 21.5, 21.6, 21.7, 21.8, 21.9, 21.10, 21.26_
  - [ ] 7.11 Client_Template cloning, manifest materialization, onboarding
    - Read the sanitized tracked template path; clone the template with its required folders; derive `<Client_Slug>`/`<Project_Slug>` via `atom-core`; substitute typed, quoted YAML values; write Client/Project manifests with the required keys and read them back identical including leading zeros, rejecting an unquoted `projector_code` with file and line; support Add SoW/Project and Archive Client (move to `_Archive/` and remove mappings); raise the onboarding proposal/Nudge for an unknown booked code
    - _Requirements: 21.11, 21.12, 21.13, 21.14, 21.15, 21.16, 21.17, 21.18, 21.19, 21.20, 21.21, 21.22, 21.23, 21.24, 21.38, 21.39_
  - [ ] 7.12 Approved Meeting_Note materialization + change watching + audit
    - On Approval of a Meeting_Note matched to an onboarded client, write the `Notes/` and `Transcripts/` Markdown (frontmatter per Req 6.9) and merge timestamp-cited action items into `Actions/actions-tracker.md` via `atom-core` by stable id; keep raw audio only as Vault_Artifacts outside `.kiro/.local/`; write plaintext Kiro files under host FDE; offer the follow-up summary draft action through the gate; watch manifests/Notes/actions by SHA-384 and sync edits back with a read-modify-rename race guard; confirm materialized paths before deletion; include no private-event data beyond start/end; append the Kiro-write Audit entry (path, SHA-384, UTC)
    - _Requirements: 3.16, 6.18, 16.7, 16.11, 21.25, 21.27, 21.28, 21.29, 21.30, 21.31, 21.33, 21.34, 21.35, 21.36, 21.37, 21.40, 12.14_
  - [ ]* 7.13 Integration test — Kiro guard chain on a scratch repo
    - Verify fail-closed on a missing `.gitignore` exclusion, a guard-hook rejection naming the offending path, and a tracked path under `.kiro/.local/`
    - _Requirements: 21.7, 21.8, 21.9_
  - [ ]* 7.14 Test wiring — serializer + action-merge + gate through the provisioner
    - Exercise `atom-core` Properties 1–5 and 20 through the provisioner's write/read path and confirm the follow-up-summary send is blocked without a bound Approval (Req 6.19)
    - _Requirements: 6.11, 21.32, 6.19_
  - [ ] 7.15 Checkpoint — meetings → notes → Kiro
    - Ensure all tests pass, ask the user if questions arise.

- [ ] 8. Slice B — Draft responses + comms triage
  - [ ] 8.1 Mail_Agent + Chat_Agent ingestion (push only)
    - Consume Gmail `users.watch` → Pub/Sub `historyId` watermarks and Chat via the Workspace Events API → Pub/Sub; fetch changed threads/conversations; apply the Req 10.3 exclusion rules; detect user replies to close Nudges; renew watch channels before expiry and never poll on a timer
    - Gated on Spike-F (Google scope model)
    - Blocked on: OAuth client type Internal vs External (KTD-4)
    - _Requirements: 10.3, 10.12, 10.13_
  - [ ] 8.2 Triage Nudge raising (email + chat response windows)
    - Raise exactly one Nudge per thread/conversation after the Working_Hours response window elapses (defaults 24h email / 4h chat; 1–120 validated), counting Working_Hours in the home time zone with regional holidays as non-working; apply the Cc opt-in; honour `No Reply Needed` suppression and clear it on a direct follow-up
    - _Requirements: 10.1, 10.2, 10.4, 10.5, 10.10, 10.11_
  - [ ] 8.3 Nudge attribute freezing + ranking
    - Record VIP from manifest stakeholder addresses; record a high/low sender mark (updated within 15 seconds of a mark change); record an AI-analyzed earliest deadline and direct-question flag frozen at raise time and never recomputed; order open Nudges via `atom-core::nudge_rank_cmp`
    - _Requirements: 10.6, 10.7, 10.9_
  - [ ] 8.4 Draft_Composer with structural recipients + ZDR grounding
    - Generate a British-English reply within 15 seconds from up to the 50 most recent messages, the Calendar_Agent free/busy, and approved Meeting_Note plaintext supplied for one ZDR request; compute recipients structurally from the thread and never from content (treating all read content as data); propose only future, in-Working_Hours, free slots; record citations; state when no Meeting_Note was consulted offline; support the auto-pre-draft option
    - _Requirements: 11.1, 11.2, 11.3, 11.4, 11.8, 11.18, 12.8_
  - [ ]* 8.5 Property test — Property 22 (reply-draft recipients are structural)
    - For any thread and any instruction-bearing content, the generated draft's recipients equal exactly the structural reply recipients and no content adds, removes, or changes a recipient
    - Feature: atom-assistant, Property 22; minimum 100 cases
    - _Requirements: 11.3_
  - [ ] 8.6 Style learning + Tone_Override
    - Learn the most frequent greeting/sign-off and a body-length band from up to the 200 most recent sent messages per channel without training any model, storing the learned style as encrypted, account-restricted user content; apply a selected Tone_Override with precedence over the learned style and record it for display
    - _Requirements: 11.5, 11.6, 11.7_
  - [ ] 8.7 Draft edit/version/approve + send through the gate
    - Retain each edit as a new Draft_Version that revokes the bound Approval and highlight non-reply recipients; on Approval send exactly one email/chat only to that version's recipients/conversation with only its content; the gate blocks any unbound send; on provider rejection return the draft unsent with the Approval revoked and record the provider's reason; withhold and flag stale calendar slots at approval; append the send Audit entry
    - _Requirements: 11.9, 11.12, 11.13, 11.14, 11.15, 11.16, 11.17, 12.15_
  - [ ]* 8.8 Integration tests — Gmail/Chat ingestion and send-rejection path
    - Verify `users.watch` → Pub/Sub and Workspace Events ingestion, and that a rejected send returns the draft unsent with the Approval revoked and the reason recorded
    - _Requirements: 11.15, 11.16_
  - [ ] 8.9 Checkpoint — drafts and triage
    - Ensure all tests pass, ask the user if questions arise.

- [ ] 9. Slice C — Timesheets + UI_Navigator
  - [ ] 9.1 UI_Navigator core: allow-list, drivers, countdown, overlays
    - Implement the desktop-app driver (Windows UI Automation) and the web driver (allow-listed browser context, also used for Projector on macOS) combining the accessibility tree with multimodal screen vision; enforce the Navigator_Allow_List plus the receipt file-dialog exception; show the always-on-top countdown (cancel/defer/explicit-start) and active-automation indicator on every display; clip screen vision/snapshots to the target window and mask password/MFA fields
    - Gated on Spike-A (Projector accessibility quality)
    - Blocked on: Projector on macOS — web app vs desktop client (OI-3); always-on-top overlays vs exclusive full-screen apps (OI-13)
    - _Requirements: 4.1, 4.2, 4.3, 4.4, 4.10, 4.20, 4.21_
  - [ ] 9.2 Stop pathways + input hygiene (release within 200 ms)
    - Install the low-level keyboard hook capturing `Escape` system-wide only while the Navigator controls input; discriminate physical from synthetic pointer input (injected flags / `CGEvent` source tag); accept the companion Stop_Button over BLE/LAN bypassing the service; release control within 200 ms, halt with "stopped by user", and activate no save/submit after a stop
    - Gated on Spike-G (physical-vs-synthetic input + Escape)
    - _Requirements: 4.22, 4.23, 4.24, 18.4_
  - [ ] 9.3 Navigator job lifecycle: queue, start, pause/resume, holds, expiry
    - Queue exactly one Navigator_Job per approved item for the Designated_Workstation; auto-start the earliest when online, unlocked, and idle within 60 seconds; handle cancel/defer; hold while screen-sharing or recording; launch a closed target app; pause on SSO/MFA, screen lock, or session switch with a sign-in Nudge and resume through the countdown; return the item for re-approval on 24-hour or period-close expiry
    - Gated on Spike-E (screen-share detection)
    - Blocked on: screen-share detection unevenness (OI-4)
    - _Requirements: 4.8, 4.9, 4.11, 4.12, 4.13, 4.14, 4.15, 4.16, 4.17, 4.18, 4.19_
  - [ ] 9.4 Navigator entry: read-back, save/submit modes, verification, duplicates
    - Enter only approved values, reading each field back character-exact (including Project Codes) before the next; honour Save as Draft vs Final Submit; capture a Verification_Snapshot on save/submit; inspect existing rows on retry (skip exact matches, halt on partial matches); halt on validation warnings, read-back mismatch, unexpected modals, or a missing save-as-draft control with a diagnostic screenshot and per-line entry status; mark a run unconfirmed on mid-run death with retry up to 3; record completion only when snapshots confirm every line, with one completion Audit entry per item
    - _Requirements: 4.5, 4.25, 4.26, 4.27, 4.28, 4.29, 4.30, 4.31, 4.32, 4.33, 4.34, 4.35, 4.36, 4.38, 4.39, 12.15_
  - [ ] 9.5 Quick-Copy + CSV fallback when the Navigator is disabled or absent
    - Provide a structured Quick-Copy view and a CSV export of every approved item that holds no completed entry in its target system
    - _Requirements: 4.37_
  - [ ] 9.6 Resource-booking extraction + directory hydration + mapping proposals
    - Drive the Resourcing Dashboard to extract active Resource_Bookings (codes as leading-zero strings) and Net Available Hours; hydrate the project directory; enter pasted-screenshot values only after user confirmation; on user assignment/correction propose a Project_Mapping rule applied to routing only once accepted, placing the manifest update in the Review_Queue
    - _Requirements: 4.6, 4.7, 20.4, 20.6, 20.7, 20.8_
  - [ ] 9.7 Timesheet_Assistant: draft assembly, math, reconciliation
    - Produce one Timesheet_Draft per period within 15 minutes from bookings, attended calendar events, approved Meeting_Notes, and adjustments using `atom-core` rounding/day-totals/overlap-split; populate UDFs with the source precedence and mark missing ones; mark `Unassigned` on zero/multiple codes; flag booking overage and daily-target deviations; display Net Available Hours; record per-line source refs
    - _Requirements: 7.1, 7.2, 7.3, 7.4, 7.5, 7.6, 7.7, 7.8, 7.9, 7.10, 7.11, 7.12_
  - [ ] 9.8 Timesheet approval → dispatch + `Time/` files + deadline Nudge
    - Reject approval of a draft with Unassigned or missing-UDF lines and identify each; dispatch a fully-complete draft as one Navigator_Job carrying the selected mode; keep drafts with unconfirmed lines in the Review_Queue; raise one high-priority Nudge within the 24-hour closing window; write `Time/` `.md` and `.csv` with per-line entry status and update it within 60 seconds of the job outcome
    - _Requirements: 7.13, 7.14, 7.15, 7.16, 7.17, 7.18_
  - [ ]* 9.9 Integration test — Navigator read-back and duplicate inspection on a Projector-like fixture
    - _Requirements: 4.25, 4.31, 4.32, 4.38_
  - [ ] 9.10 Checkpoint — timesheets and Navigator
    - Ensure all tests pass, ask the user if questions arise.

- [ ] 10. Slice D — Expenses
  - [ ] 10.1 Receipt_Extractor: multimodal extraction + validation
    - Accept JPEG/PNG/HEIC images and PDF e-receipts up to 10 MB and reject other formats/sizes with the supported-formats error; extract merchant, transaction date, total, currency, itemized tax, and a closed-list category within 30 seconds via the AI orchestrator; record a 0.0–1.0 confidence per field (0.0 for any not extracted)
    - Gated on Spike-A (expense portal accessibility)
    - _Requirements: 9.1, 9.2, 9.3_
  - [ ] 10.2 Expense_Assistant: confidence gating, coincidence proposals, currency
    - Mark fields below 0.8 confidence or an empty category for mandatory confirmation; place complete drafts in the Review_Queue and incomplete ones marked incomplete; propose project code / billable / reimbursable / justification / attendees from a coinciding event, note, or booking using the location → time → booking precedence; convert to the Claim_Currency at the transaction-date rate
    - _Requirements: 9.4, 9.5, 9.6, 9.7, 9.8, 9.9_
  - [ ] 10.3 Duplicate detection + report grouping
    - Flag a suspected duplicate via `atom-core::merchants_match` against the queue and claims submitted in the prior 90 days on merchant, date, and amount+currency; group drafts into an Expense_Report (each draft in at most one report) and treat report Approval as approval of each contained draft
    - _Requirements: 9.10, 9.11_
  - [ ] 10.4 Expense approval → Navigator_Job + `Expenses/` files + PDF-receipt emails
    - On Approval of a fully-confirmed draft or report, queue one Navigator_Job that enters claim fields and uploads the receipt, withholding it for any draft with a field still marked for confirmation; write the `Expenses/` report file plus a receipt copy with entry status updated within 60 seconds of the job outcome; detect PDF-receipt emails via the Mail_Agent and place the resulting Expense_Draft in the queue
    - _Requirements: 9.12, 9.13, 9.14, 9.15_
  - [ ]* 10.5 Unit tests — format/size rejection and duplicate-rule edge cases
    - _Requirements: 9.2, 9.10_
  - [ ] 10.6 Checkpoint — expenses
    - Ensure all tests pass, ask the user if questions arise.

- [ ] 11. Slice E — Calendar reminders + notification delivery
  - [ ] 11.1 Calendar_Agent: watch channels, refresh, stale-data age
    - Maintain primary-calendar watch channels delivering to an HTTPS webhook and renew them before the ~7-day expiry; expose free/busy to the Draft_Composer; show a stale-data indicator with the data age after 60 minutes without a successful refresh
    - _Requirements: 8.9_
  - [ ] 11.2 Lead-time + RSVP Nudges + meeting prep
    - Raise exactly one lead-time Urgent_Nudge per non-excluded occurrence (Lead_Time 5–120, default 10) and one RSVP Nudge within 24 hours including the adjacency-window events; enrich with agenda, join link, matched client/project, and the latest linked Meeting_Note; close or update Nudges on event move, cancellation, decline, or accept
    - _Requirements: 8.1, 8.2, 8.3, 8.4, 8.5, 8.6, 8.7, 8.8, 8.10_
  - [ ] 11.3 Delivery engine: push, in-app fallback, throttle, snooze
    - Push each delivered Nudge to every signed-in client (APNs on iOS) and the paired companion; fall back to the in-app list when the OS denies notification permission; deliver in descending Nudge_Rank; enforce the hourly maximum (1–20, default 6) counting each non-urgent Nudge once per clock hour; re-raise a snoozed Nudge within 60 seconds of its interval; clear/update across devices within 15 seconds
    - _Requirements: 13.1, 13.2, 13.3, 13.7, 13.9, 13.10, 13.11, 13.12_
  - [ ] 11.4 Quiet_Hours + focus suppression + urgent bypass + private previews
    - Withhold non-urgent Nudges during Quiet_Hours and focus suppression and begin delivering withheld open Nudges within 5 minutes when the condition ends, subject to the hourly max; deliver an Urgent_Nudge within 60 seconds regardless; limit the screen-sharing desktop's OS notification to the Nudge type; limit OS and companion previews to type/category when private previews are enabled
    - Gated on Spike-E (screen-share detection)
    - Blocked on: screen-share detection unevenness (OI-4)
    - _Requirements: 13.4, 13.5, 13.6, 13.8, 13.13, 3.29, 3.30_
  - [ ]* 11.5 Unit test — RSVP adjacency-window selection
    - _Requirements: 8.6_
  - [ ]* 11.6 Integration test — APNs delivery + Calendar watch-channel renewal
    - _Requirements: 13.1, 8.9_
  - [ ] 11.7 Checkpoint — calendar and delivery
    - Ensure all tests pass, ask the user if questions arise.

- [ ] 12. Slice F — Companion firmware (ESP32-S3)
  - [ ] 12.1 Boot/OTA/rollback + secure element + flash encryption
    - Gate boot with Secure Boot v2 (RSA-3072) and additionally verify the Ed25519/ECDSA-P-256 OTA manifest signature before activation; use dual OTA partitions with a post-update health window and rollback, blocking a thrice-rolled-back version; run crypto through PSA Crypto on Mbed TLS 4.1+; encrypt flash with XTS-AES-256 holding only the enumerated items; reject version/board-rev downgrades; hold confirmed updates during an active capture
    - Gated on Spike-B (flash layout) and Spike-H (ESP-IDF/Mbed TLS pin)
    - Blocked on: ESP-IDF release bundling Mbed TLS 4.1 LTS (OI-1)
    - _Requirements: 1.4, 1.5, 1.13, 1.16, 1.17, 1.20, 3.19, 3.20, 3.21, 3.22, 3.23, 23.1, 23.10, 23.11_
  - [ ] 12.2 Connectivity: Wi-Fi + BLE bridge selection + mTLS + certificate lifecycle
    - Route directly over Wi-Fi or through a BLE bridge in the fixed order (desktops before mobile, then lowest device id), taking a route within 30 seconds and failing over within 60 seconds else rendering Offline; validate the service CA before transmitting, otherwise buffer audio and show Error; rotate the Device_Certificate on a newly generated key at ≤30 days; handle concurrent-use re-pairing and the 60-request / 60-second rate limit
    - Blocked on: iOS background BLE bridge viability (OI-5)
    - _Requirements: 1.9, 1.19, 3.24, 3.25, 22.4, 22.5, 22.19, 22.20, 22.17_
  - [ ] 12.3 Pairing lifecycle + credential loss response
    - Perform LESC Numeric Comparison pairing (value shown on the touchscreen) with AES-256-GCM BLE payloads; transfer the Wi-Fi credential and Vault_Wrapping_Key only after the service accepts pairing; enforce at most 4 companions per account and 1 account per companion with disclosure-free limit errors; require a unique companion name; revoke within 10 seconds on unpair/lost-stolen and wipe on a revoked-cert error; limit behaviour when unpaired/factory-reset; report provisioning failure
    - Blocked on: number of companions and Nudge fan-out (OI-15); companion touchscreen approvals staying prohibited (OI-16)
    - _Requirements: 3.26, 3.27, 3.28, 22.1, 22.2, 22.3, 22.6, 22.7, 22.8, 22.9, 22.10, 22.11, 22.12, 22.14, 22.15, 22.16, 14.13_
  - [ ] 12.4 Avatar renderer + Face_State machine + on-screen Status_Colour
    - Render the animated Atom_Avatar (≥30 fps) and all 8 Face_States with distinct static depictions, concurrent badges, and the split colour field while recording and the Navigator both hold; wash the Status_Colour over the Atom_Avatar (one distinct colour per Face_State) paired with the non-colour static depiction so the 8 states are distinguishable without colour; implement the precedence and protected overlays mirroring `atom-core`; update the display depiction and Status_Colour within 300 ms; support brightness, dark variant, and reduced-motion settings; report a display fault to the service; meet the contrast ratios
    - _Requirements: 24.1, 24.2, 24.3, 24.4, 24.5, 24.6, 24.7, 24.8, 24.9, 24.10, 24.11, 24.12, 24.13, 24.14, 24.15, 24.16, 24.17, 24.18, 24.19, 24.20, 19.1, 19.2, 19.3, 19.4, 19.5, 19.6, 19.7_
  - [ ]* 12.5 Contract-vector test — firmware Face_State vs `atom-core` (Property 21)
    - Run the cross-language contract vectors emitted by `atom-core` against the C Face_State machine to keep the two in agreement
    - _Requirements: 24.3, 24.4, 24.12_
  - [ ] 12.6 Nudge headers + chime + encoder/touch actions
    - Display each delivered Nudge header within 2 seconds (type/sender/subject, or type+category badge under private previews) held in volatile memory; play the retro chime once at the configured volume unless Quiet_Hours or chime mute is active; map the rotary encoder and touchscreen to cycle/acknowledge/snooze and the hold action list (snooze, chime mute, mic mute); send actions to the service within 5 seconds with no Approval recorded
    - _Requirements: 19.8, 19.9, 19.10, 19.11, 19.12, 19.13, 13.14_
  - [ ] 12.7 Companion capture: consent, recording, standalone Opus, mute, Stop_Button
    - Show the recording-consent notice on the record button within 1 second with a 15-second timeout/decline cancel and require a second separate confirmation; start desktop dual-channel capture when the paired desktop qualifies, else capture standalone 16 kHz Opus mono to flash; handle pause/resume/stop and mic mute; hold ≥90 minutes, stream chunks and delete each on service confirmation, and end-and-retain on buffer full with alerts; capture audio only while recording; show Error when capture cannot start; process the Stop_Button kill-switch independently of the touchscreen and service
    - _Requirements: 3.11, 5.3, 5.14, 5.16, 5.22, 19.14, 19.15, 19.16, 19.17, 19.18, 19.19, 19.20, 19.21, 19.22, 19.23, 19.24, 19.25, 19.26, 19.32, 19.33_
  - [ ] 12.8 Companion_Action_Set enforcement + health/OTA reporting + offline behaviour
    - Deny any request outside the Companion_Action_Set and any approval-bearing request with specific errors, and record the companion device id and name on triggered Audit entries; record acknowledge/snooze/cycle as Nudge state changes with no Approval; send a health report at least every 60 seconds with the full status set; record offline after 5 minutes and raise/close the 24-hour-offline Nudge; keep capture controls, the Stop_Button, and delivered headers working offline; upload buffered audio in creation order and erase each chunk only after the service confirms
    - Blocked on: offline-buffered companion audio vs the transcription-delivery SLA (OI-2)
    - _Requirements: 19.27, 19.28, 19.29, 19.30, 19.31, 22.13, 22.18, 23.2, 23.3, 23.4, 23.5, 23.6, 23.7, 23.8, 23.9, 15.7, 15.11, 12.10_
  - [ ]* 12.9 Hardware-in-the-loop tests — Secure Boot/OTA/rollback, flash ciphertext, Stop under 200 ms offline, Face_State within 300 ms
    - _Requirements: 3.21, 23.1, 19.25, 24.9_
  - [ ] 12.10 Checkpoint — companion firmware
    - Ensure all tests pass, ask the user if questions arise.

- [ ] 13. Slice G — Offline resilience
  - [ ] 13.1 Offline viewing/editing + sync-age banner
    - While offline, let the user view and edit the last-synced Review_Queue items and Meeting_Notes and view/acknowledge/snooze Nudges, persisting each edit/acknowledgement/snooze as a queued action across restarts; show a banner within 30 seconds of disconnect stating the minutes since the last sync, updated at least every 60 seconds
    - _Requirements: 15.1, 15.2_
  - [ ] 13.2 Encrypted offline capture + receipt queue + 500 MB floor
    - Record active-capture audio encrypted to device storage while free storage is at least 500 MB and end the capture with an alert when it drops below; accept offline receipts (format/size validated) as queued Receipt_Extractor jobs; queue transcription requests on capture end and show an awaiting-transcription indication
    - _Requirements: 15.4, 15.5, 15.6, 15.8_
  - [ ] 13.3 Offline approvals + at-most-once drain + conflict surfacing
    - Queue offline approvals recording the UTC time, bound Draft_Version, and mode, persisted across restarts; on reconnect, begin uploading/processing queued captures, edits, and actions in creation order within 30 seconds, giving each effect at most once via `atom-core::give_effect` including retained re-sends; surface a sync-conflict item when the target changed more recently; apply the delayed-Navigator_Job expiry rule
    - _Requirements: 15.3, 15.9, 15.10, 15.12, 15.13, 15.14_
  - [ ]* 13.4 Property test — Property 19 hardened (offline at-most-once end to end)
    - Harden the Property 19 suite over the real offline queue and drain, including lost-result re-sends across restarts
    - Feature: atom-assistant, Property 19; minimum 100 cases
    - _Requirements: 15.10_
  - [ ] 13.5 Checkpoint — offline resilience
    - Ensure all tests pass, ask the user if questions arise.

- [ ] 14. Slice H — Privacy, retention, deletion, and audit export
  - [ ] 14.1 Meeting-audio retention timers + propagated deletion
    - Retain each meeting audio recording for the configurable Meeting audio retention period (24-hour days from capture end, using the live value) and permanently delete every copy — service, client storage, and companion flash including awaiting-upload — within 24 hours of expiry; purge a Meeting_Note, its Transcript, and audio on confirmed deletion and propagate to clients within 30 seconds
    - _Requirements: 16.2, 16.3, 16.4, 16.5, 16.6_
  - [ ] 14.2 Private-events handling (ignore / record)
    - Under ignore, derive no hours from a Private event and exclude it from the overlap split; under record, log it as a per-day non-billable `Unassigned` Timecard_Line holding only start/end minutes; write no Private-event data beyond start/end into any draft or Kiro file
    - Blocked on: whether private-event "record" time routes to a configured internal non-billable code so timesheets approve without a weekly manual assignment (OI-10)
    - _Requirements: 16.8, 16.9, 16.10, 16.11_
  - [ ] 14.3 Account-deletion saga + Navigator cancellation + device wipe
    - Run the resumable ordered saga: cancel any queued/running Navigator_Job; revoke each Google grant (retrying at least every 15 minutes); purge each token on Google confirmation/invalid or after 23 hours; cryptographically erase all other account state once the vault holds no token; send the deletion-receipt email then erase it; wipe each client and companion within 10 seconds and refuse later uploads
    - _Requirements: 16.12, 16.13, 16.14, 16.16_
  - [ ] 14.4 Audit_Log summary entries + export (CSV + Verification_Snapshots)
    - Append no-content sync-cycle and AI-generation summary entries; retain entries 24 months while the account exists; export up to 100,000 entries by UTC date range (optionally narrowed) as RFC-4180 CSV via `atom-core::csv_encode_row`; optionally write a decrypted Verification_Snapshot bundle only after a warning naming the unencrypted destination
    - _Requirements: 12.11, 12.12, 12.13, 12.17, 12.18, 12.19, 12.20, 12.21_
  - [ ]* 14.5 Integration test — Token_Vault revocation ordering during account deletion
    - _Requirements: 16.12_
  - [ ]* 14.6 Unit tests — private-events ignore/record branches
    - _Requirements: 16.8, 16.9_
  - [ ] 14.7 Checkpoint — privacy, retention, deletion
    - Ensure all tests pass, ask the user if questions arise.

- [ ] 15. Slice I — Accessibility and visual identity
  - [ ] 15.1 Atom_Avatar asset pipeline + variants + animation
    - Produce the single scalable source avatar (a glossy rounded face form with two expressive eyes, no mouth or orbits) and render the app icon at every required size 16–1024 with light/dark and iOS tinted variants; guarantee the two eyes stay individually countable and the face form distinguishable from its background at 16px with 3:1 non-text contrast; switch variant with the OS appearance within 2 seconds; animate the eyes and face colour at ≥24 fps with distinct expressions for Navigator > recording > AI, falling back to a static indicator under reduce-motion and returning to static within 1 second
    - _Requirements: 17.1, 17.2, 17.3, 17.4, 17.5, 17.6, 17.7, 17.8, 17.9, 17.10_
  - [ ] 15.2 Accessibility: screen readers, keyboard, focus, contrast, scaling
    - Expose accessible name/role/state for every control to Narrator/NVDA/VoiceOver; make every desktop function keyboard-operable including Review_Queue hotkeys (no single-key) and the countdown actions; implement the `Escape` emergency-halt semantics; meet text-contrast ratios and pair every colour-coded status with a text/icon label; keep content operable at 200% text scaling; draw a ≥2px focus indicator; announce new Nudges/item-state changes within 2 seconds; move focus to the countdown's cancel action with an announcement
    - _Requirements: 18.1, 18.2, 18.3, 18.5, 18.6, 18.9, 18.10, 18.11, 18.12_
  - [ ] 15.3 Accessible Transcript viewer
    - Present the Transcript as selectable, copyable text across segment boundaries via keyboard; offer a case-insensitive find (1–200 chars) that announces the match count and moves focus to each match; present each segment with its speaker label and a timestamp link that moves focus to the segment, focusing the cited segment when opened via a citation
    - _Requirements: 18.7_
  - [ ]* 15.4 Automated accessibility checks + WCAG 2.2 AA wiring
    - Wire automated accessibility checks across every screen including the countdown and active-automation indicator, leaving hooks for the required manual screen-reader pass
    - _Requirements: 18.8_
  - [ ] 15.5 Checkpoint — accessibility and visual identity
    - Ensure all tests pass, ask the user if questions arise.

## Notes

- Sub-tasks marked with `*` are optional test tasks (property, unit, integration, hardware-in-the-loop, and automated-accessibility) and can be skipped for a faster MVP; top-level tasks and core implementation sub-tasks are never optional.
- The central invariant is load-bearing: Phase 1 proves it (Properties 18 and 19), and every effectful slice (A Kiro writes, B sends, C/D Navigator entries) routes through the server-side approval gate built in task 2.3.
- The shared-core property suite (tasks 3.3–3.23) certifies Properties 1–17, 20, 21, 23, and 24 once for every platform (KTD-1); Property 22 is proven in Slice B (8.5); Properties 18/19 in Phase 1 (2.5/2.6) with 19 hardened in Slice G (13.4).
- Property tests use `proptest` at a minimum of 100 cases each, tagged **Feature: atom-assistant, Property {n}** and referencing the requirement clause they validate.
- Gated-on-spike tasks: 5.1 and 8.1 (Spike-F); 9.1, 9.9, 10.1 (Spike-A); 9.2 (Spike-G); 9.3, 11.4 (Spike-E); 7.10 (Spike-D); 12.1 (Spike-B, Spike-H); companion bridging in 12.2 (Spike-C).
- Tasks carrying an unresolved user decision keep a `Blocked on:` bullet: OAuth Internal vs External (5.1, 8.1); Projector on macOS (1.1, 9.1); private-event routing (14.2); Intel Macs without Secure Enclave (4.1); companion count/fan-out (12.3); ESP-IDF/Mbed TLS pin (1.8, 12.1); Vault_Key recovery (4.3); offline companion audio SLA (12.8); Kiro IDE git-ignored read and hook-bypass residual (7.10); sync offset drift (6.1); full-screen overlays (9.1); companion touchscreen approvals (12.3); iOS background BLE bridge (1.3, 12.2).

## Requirement Coverage

Every requirement is implemented by at least one task (criterion-level citations appear on the tasks):

- Req 1 (install/update/companion bootstrap): 7.2, 7.3, 5.1, 12.1, 12.2; Spike 1.3
- Req 2 (Google OAuth scope control): 5.1, 5.2, 5.3; Spike 1.6
- Req 3 (hardware-backed + zero-knowledge crypto): 2.2, 4.1–4.6, 5.4, 7.10, 7.12, 11.4, 12.1–12.3, 12.7
- Req 4 (UI_Navigator): 9.1–9.6, 9.9; Spikes 1.1, 1.7
- Req 5 (capture/transcription): 7.4, 7.5, 7.6, 12.7; Spike 1.2
- Req 6 (meeting notes/action items): 3.2, 3.22, 7.7, 7.8, 7.9, 7.12
- Req 7 (timesheets): 3.10, 9.7, 9.8
- Req 8 (calendar reminders): 11.1, 11.2, 11.5, 11.6
- Req 9 (expenses): 3.12, 10.1–10.5
- Req 10 (email/chat triage): 3.8, 8.1, 8.2, 8.3
- Req 11 (draft composition): 8.4, 8.5, 8.6, 8.7
- Req 12 (review queue/gate/audit): 2.3, 2.4, 7.1, 7.12, 8.4, 8.7, 9.4, 12.8, 14.4
- Req 13 (delivery/throttle/quiet hours): 11.3, 11.4, 12.6
- Req 14 (sync): 3.16, 6.1, 6.2, 6.3, 6.5, 12.3
- Req 15 (offline resilience): 2.1, 13.1–13.4, 12.7, 12.8
- Req 16 (privacy/retention/zero-training/deletion): 4.6, 7.12, 14.1–14.6
- Req 17 (visual identity): 15.1
- Req 18 (accessibility): 9.2, 15.2, 15.3, 15.4
- Req 19 (companion duties): 12.4, 12.6, 12.7, 12.8, 12.9
- Req 20 (schedule/bookings/project mapping): 3.4, 6.4, 7.7, 9.6
- Req 21 (Kiro workspace provisioning): 3.4, 3.14, 3.18, 7.10, 7.11, 7.12, 7.13; Spike 1.4
- Req 22 (companion pairing/credential lifecycle): 12.2, 12.3, 12.8
- Req 23 (companion firmware/health/offline): 12.1, 12.8, 12.9
- Req 24 (companion display states): 3.20, 12.4, 12.5

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1.1", "1.2", "1.3", "1.4", "1.5", "1.6", "1.7", "1.8"] },
    { "id": 1, "tasks": ["2.1", "2.2"] },
    { "id": 2, "tasks": ["2.3", "2.4"] },
    { "id": 3, "tasks": ["2.5", "2.6"] },
    { "id": 4, "tasks": ["2.7"] },
    { "id": 5, "tasks": ["3.1"] },
    { "id": 6, "tasks": ["3.2", "3.4", "3.6", "3.8", "3.10", "3.12", "3.14", "3.16", "3.18", "3.20", "3.22"] },
    { "id": 7, "tasks": ["3.3", "3.5", "3.7", "3.9", "3.11", "3.13", "3.15", "3.17", "3.19", "3.21", "3.23"] },
    { "id": 8, "tasks": ["3.24"] },
    { "id": 9, "tasks": ["4.1", "4.5", "4.6"] },
    { "id": 10, "tasks": ["4.3"] },
    { "id": 11, "tasks": ["4.2", "4.4"] },
    { "id": 12, "tasks": ["4.7"] },
    { "id": 13, "tasks": ["4.8"] },
    { "id": 14, "tasks": ["5.1"] },
    { "id": 15, "tasks": ["5.2", "5.4"] },
    { "id": 16, "tasks": ["5.3"] },
    { "id": 17, "tasks": ["5.5"] },
    { "id": 18, "tasks": ["5.6"] },
    { "id": 19, "tasks": ["6.1", "6.4"] },
    { "id": 20, "tasks": ["6.2", "6.3"] },
    { "id": 21, "tasks": ["6.5"] },
    { "id": 22, "tasks": ["6.6"] },
    { "id": 23, "tasks": ["7.1"] },
    { "id": 24, "tasks": ["7.2", "7.4", "7.7", "7.10"] },
    { "id": 25, "tasks": ["7.3", "7.5", "7.11", "7.13"] },
    { "id": 26, "tasks": ["7.8", "7.12"] },
    { "id": 27, "tasks": ["7.6", "7.9", "7.14"] },
    { "id": 28, "tasks": ["7.15"] },
    { "id": 29, "tasks": ["8.1"] },
    { "id": 30, "tasks": ["8.2", "8.4"] },
    { "id": 31, "tasks": ["8.3", "8.5", "8.6", "8.7"] },
    { "id": 32, "tasks": ["8.8"] },
    { "id": 33, "tasks": ["8.9"] },
    { "id": 34, "tasks": ["9.1"] },
    { "id": 35, "tasks": ["9.2", "9.3", "9.6"] },
    { "id": 36, "tasks": ["9.4", "9.7"] },
    { "id": 37, "tasks": ["9.5", "9.8", "9.9"] },
    { "id": 38, "tasks": ["9.10"] },
    { "id": 39, "tasks": ["10.1"] },
    { "id": 40, "tasks": ["10.2"] },
    { "id": 41, "tasks": ["10.3"] },
    { "id": 42, "tasks": ["10.4", "10.5"] },
    { "id": 43, "tasks": ["10.6"] },
    { "id": 44, "tasks": ["11.1"] },
    { "id": 45, "tasks": ["11.2"] },
    { "id": 46, "tasks": ["11.3", "11.5"] },
    { "id": 47, "tasks": ["11.4", "11.6"] },
    { "id": 48, "tasks": ["11.7"] },
    { "id": 49, "tasks": ["12.1"] },
    { "id": 50, "tasks": ["12.2", "12.4"] },
    { "id": 51, "tasks": ["12.3", "12.5", "12.6"] },
    { "id": 52, "tasks": ["12.7"] },
    { "id": 53, "tasks": ["12.8", "12.9"] },
    { "id": 54, "tasks": ["12.10"] },
    { "id": 55, "tasks": ["13.1", "13.2", "13.3"] },
    { "id": 56, "tasks": ["13.4"] },
    { "id": 57, "tasks": ["13.5"] },
    { "id": 58, "tasks": ["14.1", "14.2", "14.3", "14.4"] },
    { "id": 59, "tasks": ["14.5", "14.6"] },
    { "id": 60, "tasks": ["14.7"] },
    { "id": 61, "tasks": ["15.1", "15.2", "15.3"] },
    { "id": 62, "tasks": ["15.4"] },
    { "id": 63, "tasks": ["15.5"] }
  ]
}
```
