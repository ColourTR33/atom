## Components and Interfaces

Components are grouped by tier. Each names the requirements it satisfies. Interfaces are shown in neutral signatures; the shared-core ones are the Rust `atom-core` API, bound into each shell.

### Shared core (`atom-core`) — deterministic, no I/O

Traces: Req 6.9–6.15, 7.4/7.7/7.8, 9.10, 10.8/10.9, 14.5–14.7/14.15, 15.10, 21.16/21.24/21.32/21.40, 20.5, 24.3/24.4/24.12.

```
// Note serialization (Req 6.9-6.15)
fn serialize_note(note: &MeetingNote) -> String
fn parse_note(md: &str) -> Result<MeetingNote, NoteParseError>   // {line_1based, expected}

// Manifest + projector_code (Req 20.5, 21.17-21.22)
fn write_manifest(m: &Manifest) -> String                        // every string quoted
fn read_manifest(yaml: &str) -> Result<Manifest, ManifestError>  // reject unquoted projector_code (file,line)

// CSV (Req 12.18/12.19)
fn csv_encode_row(fields: &[String]) -> String
fn csv_parse(text: &str) -> Vec<Vec<String>>                     // round-trips commas/quotes/newlines

// Timesheet (Req 7.4/7.7/7.8, 16.9)
fn round_line_hours(unrounded_minutes: u32, increment: Increment) -> Hours  // half-up
fn day_total(lines: &[TimecardLine]) -> Hours                    // sum of rounded lines
fn split_overlap(interval: Interval, events: &[EventId]) -> Vec<(EventId, Minutes)>  // equal share, sums to length

// Nudge ranking (Req 10.8/10.9)
fn nudge_rank_cmp(a: &NudgeAttrs, b: &NudgeAttrs) -> Ordering     // deterministic total order

// Merchant + duplicates (Req 9.10)
fn normalize_merchant(name: &str) -> String
fn merchants_match(a: &str, b: &str) -> bool                      // edit distance <= 2 on normalized

// Slug (Req 21.16/21.24/21.40)
fn sanitize_slug(input: &str, fallback: Fallback) -> String      // <=64, never empty/./../reserved
fn resolve_collision(slug: &str, taken: &Set<String>) -> String  // append -2, -3, ... deterministically

// Sync resolution (Req 14.5-14.7, 15.10)
fn resolve_conflict(changes: &[Change]) -> Resolution            // latest corrected ts; tiebreak device id
fn is_reinstatement_blocked(change: &Change, item: &ItemState) -> bool

// Action-tracker merge (Req 21.32)
fn merge_actions(on_disk: &ActionsFile, incoming: &[ActionItem]) -> ActionsFile

// Face_State (Req 24.3/24.4/24.12)
fn select_primary_face_state(conds: &FaceConditions) -> FaceState
fn visible_overlays(conds: &FaceConditions) -> OverlaySet        // recording halo + PRESS TO STOP never hidden
```

The core also owns the canonical domain types (Data Models section) and their equality definitions (e.g., Meeting_Note equality per Req 6.11), and an idempotency helper that derives a stable action key so queued offline actions take effect at most once (Req 15.10).

### Account and credential components

**Account_Manager** (client) — Req 2 (all), 3.31–3.34, 22.1–22.9. Sign-in, Google OAuth per-Scope_Group consent (separate read and send requests, Req 2.1/2.5), scope grant-state tracking with the three causes (Req 2.3), revocation (Req 2.7/2.8), re-authorization resumption (Req 2.11), biometric/OS-credential inactivity lock (Req 3.31) and failed-unlock wipe (Req 3.32/3.33), keystore-absent block (Req 3.34), and companion pairing (Req 22).

```
grant_scope(group) ; revoke_scope(group) ; enable_send(group)
scope_state(group) -> Granted | Ungranted{cause} | Paused
pair_companion(ble_peer) -> Result<CompanionId, PairError>  // LESC numeric comparison, limits
```

**Credential_Store** (client) — Req 3.5/3.6. Holds session credentials, mTLS private key, and the Vault_Key only as non-exportable TPM 2.0 / Secure Enclave keys (or data sealed by them). On Windows this is a Platform Crypto Provider (TPM-bound) key via CNG; DPAPI-without-TPM is explicitly rejected. On Apple platforms it is a Secure Enclave key in the Keychain. Writes fail closed if the keystore is absent/disabled (Req 3.6).

**Token_Vault** (service) — Req 3.7/3.8, 2.7, 16.12. Cloud HSM-backed store of Google OAuth refresh tokens, never released to any client or companion, purged on revocation within 10 s (Req 2.7) and during account deletion in the mandated order (Req 16.12).

### Workspace agents and Nudge_Engine (service)

**Calendar_Agent** — Req 8, 20 inputs, 16.8–16.11 (private events). Maintains watch channels on the primary calendar, renews them before the ~7-day expiry, computes lead-time and RSVP Nudges, closes/updates Nudges on event moves/cancellations, exposes free/busy to the Draft_Composer, and surfaces stale-data age (Req 8.9).

**Mail_Agent** — Req 10 (email), 9.14 (PDF receipts), 11.12/11.15/11.16 (send). Consumes Gmail Pub/Sub `historyId` watermarks, fetches changed threads, applies the exclusion rules (Req 10.3), detects user replies to close Nudges (Req 10.12), and dispatches approved email sends through the gate.

**Chat_Agent** — Req 10 (chat), 11.13/11.15/11.16 (send). Subscribes via the Workspace Events API, applies exclusions (app/webhook/@all), closes Nudges on user replies (Req 10.13), and dispatches approved chat sends through the gate.

**Nudge_Engine** — Req 8, 10, 13, 2.9, 21.14, 22.20, 23.6. Raises/ranks/throttles/closes all Nudges; computes delivery under Quiet_Hours, focus suppression, and the hourly maximum; records Nudge attributes (VIP, sender mark, deadline, direct question) once at raise time and never recomputes them (Req 10.7). Ranking uses `atom-core::nudge_rank_cmp`.

```
raise(nudge) ; snooze(id, interval) ; close(id, reason)
deliver_batch(now, quiet, focus, hourly_count) -> Vec<Delivery>
rank(open: &[Nudge]) -> Vec<NudgeId>   // descending Nudge_Rank
```

### Capture and notes

**Transcription_Engine** — Req 5, 15.4–15.6. Platform capture drivers (WASAPI loopback + mic on Windows; Core Audio process taps / ScreenCaptureKit + mic on macOS; device mic on iOS; I2S mono on companion), consent gating (Req 5.1/5.2), dual-channel online capture (Req 5.4), pause/resume/stop with markers (Req 5.17), partial-transcript marking (Req 5.18), custom-vocabulary seeding capped at 500×100 (Req 5.9), and delivery to the Note_Generator. Offline, it records to encrypted device storage above the 500 MB floor (Req 15.4/15.5).

**Note_Generator** — Req 6.1–6.8, 6.16–6.17. Produces the Meeting_Note from a Transcript via the AI orchestrator, resolves due dates against the meeting date/home time zone (Req 6.6/6.7), sets `client_slug`/`projector_code` from Project_Mapping (Req 6.2), and links the calendar occurrence of greatest overlap (Req 6.16). Serialization is delegated to `atom-core::serialize_note`.

### Timesheets and expenses

**Timesheet_Assistant** — Req 7, 16.8–16.10, 20.6–20.10. Reconciles Resource_Bookings, calendar events, and approved Meeting_Notes into one Timesheet_Draft per period; uses `atom-core` for rounding, day totals, and overlap splitting; marks `Unassigned` and missing UDFs; blocks dispatch of incomplete drafts (Req 7.16); writes `Time/` files with entry status (Req 7.17/7.18).

**Receipt_Extractor** — Req 9.1–9.4, 9.14, 15.8. Multimodal extraction via the AI orchestrator with per-field confidence; format/size validation (Req 9.2).

**Expense_Assistant** — Req 9.4–9.13, 9.15. Confidence gating (Req 9.4), coincidence-based proposals (Req 9.8/9.9), duplicate detection via `atom-core::merchants_match` (Req 9.10), report grouping (Req 9.11), and Navigator_Job dispatch for fully-confirmed drafts (Req 9.12/9.13).

### UI_Navigator (Atom_Desktop)

Traces: Req 4 (all), 18.4, 13.5/13.13 (screen-share interplay), 19.25/19.26 (companion stop).

Two drivers behind one interface: a **desktop-app driver** (Windows UI Automation for the Projector PSA Windows client) and a **web driver** (a controlled, allow-listed browser context for web targets and for Projector on macOS, per Open Issue OI-6). Both combine the accessibility tree with multimodal screen vision (Req 4.1). Shared Navigator logic handles the allow-list guard (Req 4.2/4.3), the countdown overlay (Req 4.10), read-back verification with character-exact text match (Req 4.25), save-as-draft vs final-submit (Req 4.26/4.27), Verification_Snapshots (Req 4.28), duplicate inspection on retry (Req 4.31/4.32/4.38), and the stop pathways.

```
enqueue_job(job) ; run_next()
on_stop_input(source)        // physical pointer/Esc/companion -> release <=200ms, halt "stopped by user"
countdown(seconds|explicit)  // cancel / defer(15min..24h) / start
```

**Stop pathways and input hygiene.** A privileged input helper installs a low-level keyboard hook (Windows `WH_KEYBOARD_LL`; macOS `CGEventTap` with Accessibility permission) that captures `Escape` system-wide **only** while the Navigator holds input control (Req 18.4), and a pointer monitor that distinguishes physical from synthetic input (Windows: the injected-input flags on low-level hooks; macOS: the event source/user-data tag on `CGEvent`) so Navigator-generated motion never self-stops and physical motion >5 px/500 ms does (Req 4.22). The companion Stop_Button path arrives over BLE/LAN and bypasses the service for a <200 ms release (Req 4.23, 19.25). All screen-vision and snapshots are clipped to the target window or the permitted file dialog, masking password/MFA fields (Req 4.4/4.20).

### Draft composition and the Review_Queue

**Draft_Composer** — Req 11. Generates British-English replies from ≤50 messages, free/busy, and approved Meeting_Notes supplied as plaintext for one ZDR request (Req 11.1/11.2, 3.13); computes recipients **structurally** from the thread, never from content (Req 11.3); proposes only future, in-Working_Hours, free slots (Req 11.4); applies learned style and Tone_Override (Req 11.5/11.6); records citations (Req 11.8).

**Review_Queue + Approval gate** — Req 12, 6.18/6.19, 11.9–11.17, 7.15/7.16, 9.12/9.13, 21.25/21.33/21.34. The queue is the single cross-device list (Req 12.1), presents approve/edit/discard (Req 12.3), binds each Approval to exactly one `(draftId, versionId)` (Req 11.10), revokes on edit (Req 11.11), and marks in-progress items read-only (Req 12.6). The **gate** is server-side: it is the only producer of send requests, Navigator_Jobs, and Kiro_Workspace write authorizations, and each is emitted only against a Draft_Version that still holds its Approval (Req 12.7).

```
approve(itemId, versionId, mode?: SaveAsDraft|FinalSubmit) -> Approval
edit(itemId, newContent) -> DraftVersion   // revokes bound Approval
authorize_effect(versionId) -> Authorized | Blocked   // gate check, server-side
```

### Audit_Log (service)

Traces: Req 12.9–12.20, 22.13/22.18, 16.15. Append-only WORM store; rejects modify/delete except expiry or account erasure (Req 12.16); 24-month retention (Req 12.17); sync-cycle and AI-generation summary entries that hold no content (Req 12.11–12.13); CSV export with RFC-4180 encoding via `atom-core::csv_encode_row` (Req 12.18/12.19) and an explicit unencrypted-Verification_Snapshot bundle behind a warning (Req 12.20/12.21).

### Kiro_Workspace provisioner (Designated_Workstation)

Traces: Req 21 (all), 3.16, 20.3–20.10, 6 (note files), 7.17/7.18, 9.15, 16.7/16.11. Pre-write guard chain (Req 21.5–21.9): re-verify FileVault/BitLocker active, `.gitignore` excludes `.kiro/.local/`, `pre-commit`/`pre-push` guard hooks installed under the effective hooks path, and nothing under `.kiro/.local/` tracked — fail closed and Nudge on any failure. Writes are temp-file + atomic rename (Req 21.26) with change-detection via SHA-384 hashing and a read-modify-rename race guard (Req 21.35/21.37). Slugs and paths go through `atom-core::sanitize_slug`/`resolve_collision` and are re-checked to resolve inside `.kiro/.local/Clients/` (Req 21.16/21.40). Action items merge through `atom-core::merge_actions` (Req 21.31/21.32).

### AI orchestrator / ZDR gate (service + client)

Traces: Req 16.1, 16.15, 3.13/3.14. Every inference request — STT, vision, LLM — is checked against the configured zero-data-retention endpoint allow-list before any content leaves; a non-allow-listed destination (or an unreadable list) blocks the request, fails the operation, and writes a no-content Audit_Log entry (Req 16.15). On the service, inference runs inside the confidential-processing boundary; plaintext buffers are zeroized when the step ends in any outcome (Req 3.14).

### Companion firmware subsystems (ESP32-S3)

Traces: Req 1.4/1.5/1.9/1.13/1.16/1.19/1.20, 3.11/3.19–3.28, 5 (companion capture), 19 (all), 22, 23, 24 (all). Subsystems: boot/OTA (Secure Boot v2 + OTA manifest verify + rollback), secure element/flash (PSA Crypto on Mbed TLS, XTS-AES-256 flash, wrapped audio buffer), connectivity (Wi-Fi + BLE bridge selection, mTLS, cert renewal/rate-limit/concurrent-use handling), capture (I2S mono, Opus, chunked upload), input (touchscreen controls plus the physical Stop_Button kill-switch, the board GPIO0/BOOT button), and display (Atom_Avatar renderer + Face_State machine + on-screen Status_Colour). The Face_State machine mirrors `atom-core::select_primary_face_state` via shared contract vectors.

#### Atom_Avatar idle layout (presentation only)

The Atom_Avatar renderer composites the avatar - face body, backlight aura, and eyes as a single unit - at screen centre for every active Face_State. In **Idle** it eases that unit into a lower-left "corner-peek": on the 368x448 panel the unit is offset by roughly (-110 px, +148 px) so the avatar rests tucked into the bottom-left corner, partly off-screen, with the eyes glancing back toward the room. Any non-Idle condition slides the unit back to centre at full size. This mirrors the browser preview (`firmware/face/preview/companion.html`) and the C firmware (`firmware/device/src/main.cpp`). It is a presentation flourish layered on top of - and does not alter - the canonical Face_State model in `firmware/face/face-model.mjs`; `select_primary_face_state` is unchanged. The offset is eased rather than snapped, and the renderer's partial-redraw "eye band" tracks the offset so the fast path still covers the eyes.

