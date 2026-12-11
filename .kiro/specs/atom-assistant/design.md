# Design Document

## Overview

Atom is a single-user, company-focused AI assistant delivered as four cooperating parts:

- **Atom_Desktop** — a Windows (11 22H2+, x64/ARM64) and macOS (14.2+, Apple Silicon/Intel) application that hosts dual-channel audio capture, the UI_Navigator computer-use agent, and the local `.kiro/.local/` Kiro_Workspace.
- **Atom_Mobile** — an iOS 17+ application for in-person capture, the Review_Queue, and Nudges.
- **Atom_Companion** — an ESP32-S3 desk device (ESP-IDF v6.x firmware) that shows the Atom_Avatar, surfaces Nudges, captures standalone audio, and acts as a physical UI_Navigator kill-switch.
- **Atom_Service** — a cloud backend that runs the continuous Google Workspace agents (Calendar_Agent, Mail_Agent, Chat_Agent), the Nudge_Engine, zero-retention AI orchestration, the HSM-backed Token_Vault, and encrypted cross-device synchronization.

The whole product turns on one invariant: **nothing is sent, entered into an external application, or written into the Kiro_Workspace without an Approval bound to exactly one Draft_Version, and any edit of that content revokes the Approval** (Requirements 11, 12, 15). Every design decision below protects that gate and the confidentiality guarantees around it (zero-knowledge Vault_Artifacts, zero-retention AI, hardware-backed keys).

This document is organized so the tasks phase can follow it directly. It records the technology choices the requirements left open (with rationale and reversal triggers), the architecture and component interfaces traced to requirement numbers, the data models, pseudocode for the shared deterministic core, the security and synchronization architecture, formal correctness properties for property-based testing, error handling, a testing strategy, a dependency-ordered build plan, the decision log, and the open issues and requirement conflicts found while designing.

### Design principles

1. **One shared deterministic core, many thin shells.** All deterministic domain logic lives in a single library (the *Atom Core*) reused by every Atom_Client and the Atom_Service. The platform shells and the backend own only I/O, OS integration, and orchestration. Correctness properties are tested once against the core and therefore behave identically on every platform (per the task's strong preference). The companion firmware is a separate codebase but mirrors the core's Face_State precedence and framing rules.
2. **The approval gate is server-enforced, not just UI-enforced.** The Atom_Service refuses any send / Navigator_Job / Kiro_Workspace write whose target Draft_Version holds no bound Approval, so a compromised or buggy client cannot bypass it (Req 11.14, 12.7, 6.19).
3. **Confidential data is opaque to the server at rest.** User artifacts are envelope-encrypted under per-artifact keys wrapped by the user-owned Vault_Key; the service holds only the encrypt-only Vault_Wrapping_Key and processes plaintext only transiently, in attested memory, then zeroizes it (Req 3.9–3.16).
4. **Untrusted content is data, never instructions.** Everything read from email, chat, calendar, receipts, and captured screens is treated as data; recipients, actions, and routing are computed structurally, never from model output (Req 12.8, 11.3).

## Key Technology Decisions

The requirements name no application framework, cloud provider, speech-to-text provider, or LLM provider. The choices below satisfy the stated platform and security constraints. Each is written so the user can overturn it: choice, rationale, main alternative, and the trigger that should make us switch. Version- and vendor-specific claims are cited.

### KTD-1 — Shared core language: Rust

- **Choice.** Implement the Atom Core as a Rust library (`atom-core`), compiled to every client platform and the backend, and exercised by property-based tests.
- **Rationale.** Rust compiles natively to Windows x64/ARM64, macOS Apple Silicon/Intel, iOS arm64, Linux (backend), and WebAssembly (for fast headless test runs); it has mature property-testing (`proptest`, `quickcheck`); it gives explicit, auditable memory zeroization via the `zeroize` crate, which the service needs for Req 3.14; and it exposes a stable C ABI for binding into Swift and .NET. A single core keeps Note_Serializer, YAML, CSV, timesheet math, Nudge_Rank, merchant normalization, slug sanitization, sync resolution, action-tracker merge, and Face_State precedence byte-for-byte identical across platforms.
- **Alternative.** A C++ core (comparable portability, weaker memory-safety and test ergonomics) or a TypeScript core (easiest to share, but cannot run natively inside Swift/.NET without a JS runtime and cannot give the zeroization/perf guarantees).
- **Switch trigger.** The team lacks Rust capacity, or a mandatory platform SDK has no workable Rust binding — then fall back to a C++ core behind the same C ABI.

### KTD-2 — Client UI shells: native per platform

- **Choice.** Windows shell in C#/.NET 8+ with WinUI 3 (Windows App SDK); macOS and iOS shells in Swift with SwiftUI plus AppKit/UIKit where needed. Each shell binds `atom-core` through FFI (UniFFI for Swift, a C-ABI + `csbindgen`-style interop for .NET).
- **Rationale.** The feature set is dominated by deep OS integration that cross-platform UI toolkits either cannot reach or reach only through brittle native plugins: WASAPI loopback and Core Audio process taps / ScreenCaptureKit; UI Automation and the AX API; single-window screen capture; always-on-top overlays on every display; system-wide `Escape` capture while automating; physical-versus-synthetic input detection; TPM 2.0 / Secure Enclave non-exportable keys; Windows Hello / Touch ID / Face ID; and a BLE central with LESC pairing. Native SDKs expose all of these first-hand, and the riskiest code (capture, automation, crypto) stays on the best-supported path.
- **Alternative.** A single cross-platform UI framework (Flutter, .NET MAUI, or Tauri) would cut UI duplication but turn every OS-integration feature into a custom plugin, concentrating risk exactly where the product is hardest.
- **Switch trigger.** If maintaining three UI shells outweighs the integration cost, adopt a cross-platform framework for low-integration screens (settings, Review_Queue) while keeping native modules for capture, automation, and crypto.

### KTD-3 — Cloud provider: Google Cloud Platform (GCP)

- **Choice.** Host the Atom_Service on GCP.
- **Rationale.** Gmail and Chat change delivery is *mandatory* through Google Cloud Pub/Sub — Gmail via [`users.watch`](https://developers.google.com/workspace/gmail/api/guides/push) publishing to a Pub/Sub topic, and Chat via the [Google Workspace Events API](https://developers.google.com/workspace/events) delivering to a Pub/Sub topic — while Google Calendar [push channels](https://developers.google.com/workspace/calendar/api/guides/push) POST to an HTTPS webhook. Running the backend on GCP keeps those consumers in-project and in-region. GCP also provides Cloud HSM (FIPS 140-2 Level 3) for the Token_Vault, Confidential VMs / Confidential Space for attested, memory-encrypted compute backing the transient-plaintext zeroization guarantee (Req 3.13–3.14), and Cloud KMS for envelope keys.
- **Alternative.** AWS (Nitro Enclaves + CloudHSM + KMS) gives an equal confidential-compute and HSM story, but Gmail/Chat still require a Pub/Sub topic on GCP, adding a cross-cloud ingestion hop.
- **Switch trigger.** The org standardizes on AWS or Azure — then keep a thin GCP ingestion project for Pub/Sub and run the remainder on the standard cloud.

### KTD-4 — Google OAuth client type: Internal

- **Choice.** Register Atom as an **Internal** OAuth app within the consultancy's own Google Workspace organization.
- **Rationale.** Gmail restricted scopes (`gmail.readonly`, `gmail.send`) and the Chat scopes normally force Google's [restricted-scope verification](https://developers.google.com/identity/protocols/oauth2/production-readiness/restricted-scope-verification) plus an annual CASA security assessment for **External** apps. An **Internal** app, usable only by accounts in the same Workspace org, is exempt from that verification path and shows no unverified-app warning to its users ([Google: configure OAuth consent](https://developers.google.com/workspace/guides/configure-oauth-consent)). Atom is explicitly single-user inside the consultancy, so Internal fits and removes a multi-week approval dependency. Workspace admin policy can still block a scope, which Req 2 already models as an ungranted cause.
- **Alternative.** An **External** app — required only to serve Google accounts outside the org, at the cost of brand verification, restricted-scope verification, and CASA.
- **Switch trigger.** Atom is to be sold to or used by other organizations.

### KTD-5 — Speech-to-text: Deepgram (ZDR) with on-device Whisper fallback

- **Choice.** Primary STT is Deepgram (Nova, British English) called with zero data retention; the fallback and the Req 16.1 on-device path is a bundled `whisper.cpp` model on the Atom_Desktop and Atom_Mobile.
- **Rationale.** Deepgram documents true zero data retention — with [`mip_opt_out=true`](https://developers.deepgram.com/reference/regional-endpoints) (or account-wide ZDR) it stores no audio, transcripts, or synthesized audio — and offers a [self-hosted deployment](https://deepgram.com/learn/announcing-deepgram-on-prem-speech-understanding) where audio never leaves our environment, which satisfies Req 16.1. Cloud STT meets the Req 5.13 reference conditions (≥16 kHz British English, SNR ≥15 dB) for the 10% WER target; the on-device model covers offline capture (Req 15.4) and the Req 16.1 on-device alternative.
- **Alternative.** AssemblyAI, Speechmatics, Azure Speech, or self-hosted Whisper at scale.
- **Switch trigger.** Measured WER on the Req 5.13 reference sample exceeds 10%, or Deepgram's ZDR terms change.

### KTD-6 — LLM: Anthropic Claude (ZDR) primary, Vertex AI Gemini alternative

- **Choice.** Primary LLM is Anthropic Claude under a zero-data-retention agreement; the in-cloud alternative is Vertex AI Gemini configured for ZDR. The Req 16.1 zero-data-retention endpoint allow-list is the single enforcement point for both.
- **Rationale.** Anthropic's commercial terms state it does not train on API inputs or outputs, and its [ZDR agreements](https://platform.claude.com/docs/en/manage-claude/api-and-data-retention) keep customer content unstored at rest once the API response returns — the cleanest contractual match to Atom's zero-retention promise. Vertex AI Gemini keeps data within GCP and [won't train on your data](https://cloud.google.com/vertex-ai/generative-ai/docs/data-governance), but reaching true ZDR requires disabling caching, opting out of abuse-monitoring, setting the opt-out store parameter, and avoiding retention-bearing grounding features and the global-endpoint residency trap — more moving parts to get wrong.
- **Alternative.** Vertex AI Gemini (above), or OpenAI under a ZDR agreement.
- **Switch trigger.** Contractual ZDR terms change, or British-English drafting quality/latency clearly favors the other.

### KTD-7 — Companion audio codec: Opus (speech, ~12–16 kbps)

- **Choice.** Encode standalone companion capture as Opus mono at 16 kHz, ~12–16 kbps, buffered in a dedicated flash-encrypted partition.
- **Rationale.** Opus is the open standard for low-bitrate speech, is available on ESP32-S3, and keeps 90 minutes near 8–11 MB, which fits the 16 MB flash budget beside two OTA app images and NVS (decision R6). Raw 16 kHz PCM (~173 MB/90 min) cannot fit (Req 19.20, 3.21).
- **Alternative.** Speex/ADPCM (simpler, worse quality per bit) or AAC (licensing, heavier).
- **Switch trigger.** Opus encode CPU/RAM on the ESP32-S3 proves too costly, or the WER spike (Spike-B) shows the bitrate must rise beyond the flash budget.

### Confirmed platform facts (verified)

- **Windows system-audio capture** uses WASAPI loopback; **macOS 14.2+** uses the public [Core Audio process-tap API](https://www.recall.ai/blog/core-audio-taps) (`AudioHardwareCreateProcessTap` / `CATapDescription`), with ScreenCaptureKit as the pre-14.2 path — consistent with the macOS 14.2 floor (Req 1.2, 5.4).
- **ESP-IDF v6.0** moves to Mbed TLS v4.0 with PSA Crypto as the primary interface per Espressif's [v6.0 migration guide](https://docs.espressif.com/projects/esp-idf/en/latest/esp32s3/migration-guides/release-6.x/6.0/security.html). Req 3.22 mandates **Mbed TLS 4.1 LTS or later**, so the firmware must pin an ESP-IDF v6.x release that bundles 4.1+ (see Open Issue OI-1).
- **ESP32-S3 Secure Boot v2** uses RSA-3072 RSA-PSS with SHA-256 fixed in ROM (no ECDSA/Ed25519 option); the Atom_Security_Profile Ed25519/ECDSA-P-256 signature applies *additionally* to OTA manifests (decision R12, Req 3.19–3.20).

## Architecture

### System context

```mermaid
graph TB
  subgraph "User devices"
    WIN["Atom_Desktop (Windows)\nUI_Navigator, capture, Kiro_Workspace"]
    MAC["Atom_Desktop (macOS)\nUI_Navigator, capture, Kiro_Workspace"]
    IOS["Atom_Mobile (iOS)\ncapture, queue, nudges"]
    ESP["Atom_Companion (ESP32-S3)\nface, nudges, capture, kill-switch"]
  end
  subgraph "Atom_Service (GCP)"
    API["mTLS API gateway\n(Device_Certificate auth)"]
    AGENTS["Workspace agents\nCalendar / Mail / Chat"]
    NUDGE["Nudge_Engine"]
    SYNC["Sync_Engine"]
    AIORCH["AI orchestrator\n(ZDR gate)"]
    VAULT["Token_Vault (Cloud HSM)"]
    STORE["Per-account encrypted store\n(ciphertext only)"]
    CONF["Confidential processing\n(transient plaintext, zeroized)"]
  end
  subgraph "External"
    GW["Google Workspace\nCalendar / Gmail / Chat"]
    PS["Google Cloud Pub/Sub"]
    STT["Deepgram STT (ZDR)"]
    LLM["Anthropic Claude (ZDR)"]
    APNS["APNs"]
    EXT["Projector PSA / expense portal\n(driven by UI_Navigator)"]
  end

  WIN <-->|mTLS/TLS1.3| API
  MAC <-->|mTLS/TLS1.3| API
  IOS <-->|mTLS/TLS1.3| API
  ESP <-->|mTLS direct or BLE bridge| API
  ESP -.BLE LESC.-> WIN
  ESP -.BLE LESC.-> MAC
  ESP -.BLE LESC.-> IOS

  GW -->|watch| PS --> AGENTS
  GW -->|calendar push webhook| AGENTS
  AGENTS --> VAULT
  AIORCH --> STT
  AIORCH --> LLM
  NUDGE --> APNS --> IOS
  API --> SYNC --> STORE
  CONF --- AIORCH
  WIN -->|drives| EXT
  MAC -->|drives| EXT
```

Key boundaries:

- Every IP connection in the diagram is TLS 1.3 with the Atom_Security_Profile cipher suite and mutual-TLS device authentication (Req 3.1–3.4). The companion reaches the service either directly over Wi-Fi or through a paired client's BLE bridge (Req 1.9).
- Google Workspace changes arrive by push only (Gmail/Chat through Pub/Sub, Calendar through a watch webhook); the agents never poll on a timer for freshness (they renew watch channels before expiry).
- The AI orchestrator is the only path to external STT/LLM, and it refuses any destination not on the ZDR allow-list (Req 16.1, 16.15).
- Plaintext user content exists on the service only inside the confidential-processing boundary and only for one zero-retention request, after which its buffers are zeroized (Req 3.13–3.14).

### The Atom Core (shared library)

```mermaid
graph LR
  subgraph "atom-core (Rust)"
    NS["Note_Serializer"]
    YM["Manifest YAML codec"]
    CSV["CSV codec"]
    TS["Timesheet math\n(round, overlap split)"]
    NR["Nudge_Rank comparator"]
    MN["Merchant normalize + dup"]
    SLUG["Slug sanitizer"]
    SYNCR["Sync conflict resolver"]
    ATM["Action-tracker merge"]
    FS["Face_State precedence"]
    IDK["Idempotency / at-most-once"]
    MODEL["Canonical domain types"]
  end
  WINff["Windows shell (.NET)"] --> MODEL
  MACff["macOS/iOS shell (Swift)"] --> MODEL
  SVCff["Atom_Service (Rust)"] --> MODEL
  FW["Companion firmware (C, separate)\nmirrors FS rules"] -.contract tests.-> FS
```

The core is pure: it performs no I/O, holds no clock of its own (callers pass timestamps and time zones), and is deterministic given its inputs. This is what lets a single property-based test suite certify behavior for all platforms. The companion firmware re-implements only the Face_State precedence and "never hide recording / `PRESS TO STOP`" rules in C; a shared cross-language contract-test vector set (generated from the core) keeps the two in agreement.

### Atom_Service internal architecture

```mermaid
graph TB
  GWH["Calendar watch webhook"] --> ING["Ingestion workers"]
  PSUB["Pub/Sub (Gmail, Chat)"] --> ING
  ING --> AGT["Workspace agents\n(Calendar/Mail/Chat)"]
  AGT --> NE["Nudge_Engine"]
  AGT --> RQ["Review_Queue service"]
  NE --> DEL["Delivery (APNs + companion events)"]
  RQ --> GATE["Approval gate\n(server-enforced)"]
  GATE --> SENDER["Mail/Chat senders"]
  GATE --> NAVQ["Navigator_Job queue\n(per Designated_Workstation)"]
  GATE --> AUD["Audit_Log (append-only, WORM)"]
  SE["Sync_Engine"] --> ST["Encrypted state store"]
  AIO["AI orchestrator (ZDR gate)"] --> CP["Confidential processing"]
  TV["Token_Vault (Cloud HSM)"] --- AGT
  ALL["All inbound"] --> MTLS["mTLS + Device_Certificate\nrevocation / rate-limit check"]
```

The approval gate sits between the Review_Queue and every effectful subsystem (senders, Navigator queue, Kiro_Workspace writes). No effect path exists that does not pass through it, which is how the central invariant is enforced server-side rather than trusting clients.

### End-to-end approval-gate sequence (the walking skeleton)

```mermaid
sequenceDiagram
  participant C as Atom_Client
  participant RQ as Review_Queue svc
  participant G as Approval gate
  participant S as Sender / Navigator / Workspace writer
  participant A as Audit_Log

  C->>RQ: create draft (Draft_Version v1), no Approval
  C->>RQ: edit -> Draft_Version v2 (revokes any Approval)
  C->>G: approve(itemId, draftId, versionId=v2)
  G->>G: verify Approval binds to exactly v2
  A-->>A: append approve entry (item, type, version, device, UTC)
  C->>S: effect request(versionId=v2)
  S->>G: is there an Approval bound to v2?
  alt bound Approval exists
    G-->>S: yes
    S->>S: perform send / entry / write using v2 content only
    A-->>A: append effect entry (+ Verification_Snapshot ref for Navigator)
  else no bound Approval (edited, revoked, or never approved)
    G-->>S: no
    S-->>C: blocked; item stays in Review_Queue
  end
```

This sequence is the first thing built (Build Plan step 1). It proves the invariant of Req 11.10–11.14, 12.7, and 6.19 before any workflow is layered on.

### Deployment topology

- **Windows / macOS**: single desktop process plus privileged helper components for audio capture, the UI_Navigator input driver, and the low-level input hooks (so the main UI can restart without dropping a capture or an automation run). One desktop per account may be the Designated_Workstation (Req 21.3).
- **iOS**: one app with background audio and BLE background modes; APNs for Nudge delivery (Req 13.1).
- **Companion**: ESP-IDF app with dual OTA partitions, a dedicated encrypted audio-buffer partition, NVS for settings/counters, and a factory partition (Req 1.13, 3.21, 23).
- **Backend**: ingestion workers (Pub/Sub consumers + Calendar webhook), long-running agent workers, the stateless mTLS API, the Sync_Engine, the AI orchestrator with a confidential-processing pool, Cloud HSM (Token_Vault), and an append-only Audit_Log store with WORM retention.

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

## Data Models

All domain types are defined once in `atom-core` and shared. Types are shown in Rust-like form; `projector_code` is **always** a string to preserve leading zeros (Req 20.5, 21.20).

### Meeting notes and transcripts

```
struct MeetingNote {
  client_slug: Unmatched<String>,        // "" when unmatched (Req 6.2/6.9)
  projector_code: Unmatched<String>,     // quoted string, leading zeros kept
  meeting_date: Date,                    // ISO YYYY-MM-DD, home tz (Req 6.9)
  calendar_event_id: String,             // "" when unlinked
  executive_summary: String,             // <=200 tokens (Req 6.1)
  partial_source: bool,                  // Req 6.8
  decisions: Vec<Decision>,              // may be empty
  action_items: Vec<ActionItem>,         // may be empty
  free_text: String,                     // verbatim unmapped body (Req 6.13)
}
struct Decision { text: String, ts: TranscriptOffset }          // Req 6.4
struct ActionItem {
  id: StableActionId, text: String, ts: TranscriptOffset,
  owner: String, due: DueDate                                   // Unset{needs_confirm} | Date (Req 6.6/6.7)
}
struct Transcript {
  segments: Vec<Segment>, partial: bool,                        // Req 5.18
}
struct Segment { start: TranscriptOffset, speaker: SpeakerLabel, text: String }  // Req 5.10/5.11
```

`TranscriptOffset` is elapsed seconds-or-finer from recording start, excluding paused intervals (Req 5.10). Meeting_Note **equality** (used by the round-trip properties) compares every frontmatter value, `projector_code` as an identical string, element content, and entries with identical fields in identical order (Req 6.11).

### Timesheets and expenses

```
struct TimesheetDraft { period: Period, lines: Vec<TimecardLine>, approval: Option<Approval> }
struct TimecardLine {
  projector_code: String,                // zero-padded; or Unassigned (Req 7.10, 20.9)
  role: String, task_or_leave: String, work_location: String,
  udfs: Map<String, Udf>,                // Udf = Value | Missing (Req 7.5)
  narrative: String,
  unrounded_minutes: u32,                 // summed before one rounding (Req 7.4)
  rounded_hours: Hours,
  sources: Vec<SourceRef>,               // type + id (Req 7.9)
  assignment: Assigned | Unassigned,
}
struct ExpenseDraft {
  merchant: Field<String>, date: Field<Date>, amount: Field<Money>, currency: Field<Ccy>,
  tax: Field<Money>, category: Option<Category>,                // closed list (Req 9.1)
  billable: bool, reimbursable_or_card: Flag, project_code: Option<String>,
  attendees: Vec<String>, confidences: Map<FieldName, f32>,     // 0.0..=1.0 (Req 9.3)
  converted_amount: Option<Money>,                              // to Claim_Currency (Req 9.7)
  flags: { incomplete: bool, suspected_duplicate: bool },       // Req 9.6/9.10
}
struct ExpenseReport { drafts: Vec<ExpenseDraftId> }            // each draft in <=1 report (Req 9.11)
enum Increment { Q=15, H=30, TQ=45, One=60 }                    // minutes (Req 7.4)
```

A `Field<T>` carries a value plus a `needs_confirmation` bit set when confidence <0.8 or the category is empty (Req 9.4).

### Nudges

```
struct Nudge {
  id: NudgeId, kind: NudgeKind, category: Category,
  attrs: NudgeAttrs,                      // frozen at raise time (Req 10.7)
  state: Open | Snoozed{until} | Withheld | Closed{reason},
  reference_time: Timestamp,              // earliest pending msg, or first raise (Req 10.8)
}
struct NudgeAttrs {
  urgent: bool, high_priority: bool, vip: bool,
  sender_mark: High | None | Low,         // Req 10.9
  deadline: Option<Timestamp>,            // Req 10.7
  direct_question: bool,                  // Req 10.7
}
```

`nudge_rank_cmp` reads only `NudgeAttrs`, `reference_time`, and `id` — never live data (Req 10.9).

### Drafts, approvals, review queue, audit

```
struct Draft { id: DraftId, channel: Email | Chat, versions: Vec<DraftVersion> }
struct DraftVersion { id: VersionId, recipients: Vec<Address>, body: String, slots: Vec<CalendarSlot>, tone: Option<Tone> }
struct Approval { item: ItemId, draft: DraftId, version: VersionId, mode: Option<SubmitMode>, device: DeviceId, utc: Timestamp }
enum ReviewItem { TimesheetDraft, ExpenseDraft, ExpenseReport, MeetingNote, ReplyDraft, FollowupDraft,
                  OnboardingProposal, BookingProposal, ManifestUpdate, SyncConflict }  // Req 12.1
struct AuditEntry {                       // append-only (Req 12.9-12.16)
  seq: u64, kind: AuditKind, item: Option<ItemId>, version: Option<VersionId>,
  mode: Option<SubmitMode>, device: DeviceId, companion: Option<CompanionName>,
  target_system: Option<String>, content_hash: Option<Sha384>, snapshot_refs: Vec<SnapshotRef>,
  utc: Timestamp,                         // holds no message/content/PII (Req 12.11/12.13/12.15)
}
```

### Sync envelope and offline queue

```
struct SyncItem<T> { id: ItemId, value: T, corrected_edit_ts: Timestamp, origin: DeviceId, deleted: bool }
struct Change { item: ItemId, value: Bytes, corrected_edit_ts: Timestamp, origin: DeviceId, reinstates_approval: bool }
struct QueuedAction { key: IdempotencyKey, kind: ActionKind, version: Option<VersionId>,
                      mode: Option<SubmitMode>, corrected_create_ts: Timestamp }  // Req 15.3/15.10
```

`corrected_edit_ts` is the device clock corrected by its measured offset from the Atom_Service clock at the last completed sync cycle (Req 14.5). `IdempotencyKey` is stable across restarts so re-sent actions take effect at most once (Req 15.10/15.13).

### Project directory, mappings, manifests

```
struct ProjectDirectoryEntry { client: String, engagement: String, projector_code: String,  // zero-padded (Req 20.3/20.5)
  role: String, tasks: Vec<String>, leave_codes: Vec<String>, weekly_booked: Hours }
struct ProjectMapping { signals: Vec<Signal>, projector_code: String, role: String, task: String, work_location: String }
struct ClientManifest { schema_version, client_name, client_slug, status, created_at,
  account_stakeholders{sponsor{name,email}, main_contact{name,email}},
  platform{install_type: Cloud|AoK|Hybrid, appian_version, dev_url, test_url, prod_url},
  routing_signals{email_domains: Vec<String>, client_keywords: Vec<String>} }             // Req 21.18
struct ProjectManifest { schema_version, engagement_name, projector_code: String,          // Req 21.19
  default_role, default_work_location, booked_weekly_hours: f64, billable: bool, status, created_at,
  delivery_team{tdm{name,email}, dev_lead{name,email}}, environment_overrides?, calendar_keywords: Vec<String> }
```

Manifest precedence on disagreement: Resourcing-Dashboard extraction > manifests > pasted screenshot (Req 20.10).

### Companion and Face_State

```
enum FaceState { UiNavigatorActive, MeetingRecording, Error, Offline, NudgePending, ThinkingSyncing, QuietHours, Idle }  // precedence order (Req 24.3)
struct FaceConditions { navigator_active, recording_or_paused, error, offline, nudge_open, ai_or_sync, quiet_hours: bool }
struct OverlaySet { recording_halo: bool, elapsed_time: bool, press_to_stop: bool, badges: Vec<FaceState> }  // Req 24.4/24.5
struct CompanionCert { device_id: DeviceId, not_after: Timestamp, action_set: CompanionActionSet }  // Req 22.5
```

### Storage models

- **Vault_Artifact at rest** (service and client): `{ ciphertext: AES-256-GCM, wrapped_key: WrappedByVaultKeyOrWrappingKey, aad }` (Req 3.10/3.11/3.12).
- **Other service state** (Review_Queue, Nudge, Audit): AES-256-GCM at rest with service-managed keys, which is *not* zero-knowledge but holds no Vault_Artifact plaintext (Req 3.15).
- **Kiro_Workspace files**: UTF-8 Markdown/CSV plaintext protected by host full-disk encryption — the explicit exception to Vault_Artifact encryption (Req 3.16, 21.4).
- **Companion flash**: XTS-AES-256 encrypted; holds only the items enumerated in Req 3.23 (cert+key, Wi-Fi credential, Vault_Wrapping_Key, service CA, settings, firmware images, rollback/blocked records, wrapped audio buffer).

## Key Algorithms (shared core)

Pseudocode for the deterministic functions the correctness properties test. All are pure.

### Note_Serializer (Req 6.9–6.15)

The serializer emits a canonical document: frontmatter (exactly the four keys, in order) then fixed body sections in a fixed order, each introduced by a unique machine marker. The parser is the inverse: it reads frontmatter strictly, then walks the body, routing recognized sections to their element and everything else, verbatim and in order, to `free_text`.

```
fn serialize_note(n):
  out  = "---\n"
  out += "client_slug: "    + yaml_quote(n.client_slug_or_empty())    + "\n"
  out += "projector_code: " + yaml_quote(n.projector_code_or_empty()) + "\n"   // always quoted
  out += "meeting_date: "   + iso_date(n.meeting_date)                + "\n"   // unquoted
  out += "calendar_event_id: " + yaml_quote(n.calendar_event_id)      + "\n"
  out += "---\n"
  out += section(SUMMARY, n.executive_summary)
  if n.partial_source: out += marker(PARTIAL)
  out += list_section(DECISIONS, n.decisions, |d| emit_entry(d.text, d.ts))
  out += list_section(ACTIONS,  n.action_items, |a| emit_action(a))   // text, ts, owner, due|unset+flag
  out += section(FREE_TEXT, n.free_text)                             // verbatim, last
  return out

fn parse_note(md):
  (fm, body, body_start_line) = split_frontmatter(md)                // Req 6.15: exact delimiters
  keys = [("client_slug", STRING), ("projector_code", QUOTED_STRING),
          ("meeting_date", UNQUOTED_DATE), ("calendar_event_id", STRING)]
  for i, (name, ty) in enumerate(keys):
     line = fm.line(i)                                               // 1-based within input
     if not line.matches(name, ty):
        return Err(NoteParseError{ line: i+1 (offset by delimiter), expected: describe(name, ty) })
  if fm.has_extra_lines(): return Err(... first offending line ...)
  note = empty_note(fm)
  cursor = body_start_line
  free = ""
  while cursor < end:
     if body.at(cursor).is_section_marker(m):
        (content, cursor) = read_until_next_marker(body, cursor)
        assign_section(note, m, content)                            // verbatim text into element
     else:
        (text, cursor) = read_until_next_marker(body, cursor)
        free += text                                                // unmapped -> free_text, in order
  note.free_text = note.free_text_section ++ free                   // Req 6.13
  return Ok(note)
```

Design guarantees: `serialize_note` is canonical, so `parse(serialize(n)) == n` and `serialize(parse(serialize(n)))` is character-identical; conforming-frontmatter user edits keep body text verbatim and funnel unmapped content to `free_text`; non-conforming frontmatter is rejected with the first bad 1-based line and the expected token (Req 6.11–6.15).

### projector_code YAML emit/read (Req 20.5, 21.17–21.22)

```
fn yaml_quote(s): return "\"" + escape(s) + "\""           // every string value quoted (Req 21.17/21.20)
fn read_projector_code(node):
  if not node.is_double_or_single_quoted_scalar():
     return Err(ManifestError{ file, line: node.line })     // reject unquoted "00001234" (Req 21.22, 6.15)
  return Ok(node.raw_string())                              // identical bytes incl. leading zeros
```

### CSV codec (Req 12.18/12.19)

```
fn csv_encode_field(f):
  if f contains any of {',', '"', '\n', '\r'}: return '"' + f.replace('"', '""') + '"'
  else: return f
fn csv_encode_row(fields): return join(map(csv_encode_field, fields), ",") + "\r\n"
// csv_parse is the RFC-4180 inverse: parse(encode(row)) == row for all fields
```

### Timesheet rounding and overlap split (Req 7.4/7.7/7.8, 16.9)

```
fn round_line_hours(unrounded_minutes, inc):                 // inc in {15,30,45,60}
  q = unrounded_minutes / inc                                // rational
  rounded_units = floor(q + 1/2)                             // exact half -> up
  return hours(rounded_units * inc)

fn day_total(lines): return sum(l.rounded_hours for l in lines)   // sum of rounded lines (Req 7.4)

fn split_overlap(interval_len_minutes, events):              // events sorted by (start, id)
  n = len(events)
  base = interval_len_minutes / n           // integer division
  rem  = interval_len_minutes % n
  shares = [ base for _ in events ]
  for k in 0..rem: shares[k] += 1            // remainder one each in ascending (start,id)
  return zip(events, shares)                 // sum(shares) == interval_len_minutes exactly
```

Each calendar minute, including minutes inside a split interval, is attributed to at most one Timecard_Line by construction: the assembler consumes each minute once and never reuses it across lines (Req 7.8).

### Nudge_Rank comparator (Req 10.8/10.9)

```
fn tier(a): return (a.urgent||a.high_priority) ? 0 : 1       // urgent/high before others
fn nudge_rank_cmp(a, b):                                     // returns a before b when < 0
  by tier(a) vs tier(b)
  then vip: true before false
  then sender_mark: High(0) < None(1) < Low(2)
  then deadline: Some(earliest) before Some(later) before None
  then direct_question: true before false
  then reference_time ascending
  then id ascending                                          // unique -> total order
```

Because the final key is the unique `id`, the comparator is a strict total order over any set of open Nudges, computed solely from recorded attributes.

### Merchant normalization and duplicate rule (Req 9.10)

```
fn normalize_merchant(name):
  s = lowercase(name)
  s = strip_punctuation(s)
  s = collapse_whitespace(s)                 // single spaces between words
  s = remove_legal_suffixes(s)               // ltd, limited, inc, llc, plc, gmbh, ...
  return trim(s)
fn merchants_match(a, b):
  return levenshtein(normalize_merchant(a), normalize_merchant(b)) <= 2
```

### Slug sanitization and collision resolution (Req 21.16/21.24/21.40)

```
fn sanitize_slug(input, fallback):           // fallback = "client" | "project" | "meeting" | "expense-report"
  s = replace_runs_of_disallowed_with_single_dash(input)   // keep [A-Za-z0-9_-]
  s = strip_leading_trailing(s, {'.','-','_'})
  if len(s) > 64: s = strip_trailing(first_64(s), {'.','-','_'})
  if s == "" or s in {".", ".."} or is_absolute(s) or is_windows_reserved(s): s = fallback
  return s                                    // single path component, 1..=64, resolves inside Clients/

fn resolve_collision(slug, taken):
  if slug not in taken: return slug
  for i in 2..:
     suffix = "-" + i
     base = (len(slug)+len(suffix) > 64) ? first(slug, 64-len(suffix)) : slug
     cand = base + suffix
     if cand not in taken: return cand        // deterministic smallest i>=2
```

### Sync conflict resolution (Req 14.5–14.7, 15.10)

```
fn resolve_conflict(changes):                 // all target the same item
  winner = max(changes, key = (c.corrected_edit_ts, invert(c.origin)))
                                              // latest ts; tie -> lowest device id
  return winner

fn is_reinstatement_blocked(change, item):
  if item.user_deleted: return true           // never resurrect a confirmed deletion (Req 14.7)
  if change.reinstates_approval and item.approval_revoked: return true
  return false
```

`resolve_conflict` is independent of arrival order (it is a max over a set), so every device converges to the same winner (Req 14.15). `is_reinstatement_blocked` guarantees no revoked Approval is ever reinstated and no confirmed deletion resurrected.

### Action-tracker merge (Req 21.31/21.32)

```
fn merge_actions(on_disk, incoming):
  out = on_disk.clone()                        // preserve every checkbox + text edit (Req 21.32)
  for a in incoming:
     if a.id in on_disk.deleted_ids: continue  // never re-add a user-deleted action
     if a.id in on_disk.by_id:
        keep on_disk entry's checkbox state and user text; update only non-user metadata
     else:
        out.append(a)                          // new action
  return out
```

### At-most-once queued actions (Req 15.10)

```
fn give_effect(action, ledger):                // ledger persists applied IdempotencyKeys
  if ledger.contains(action.key): return AlreadyApplied   // dedupe re-sends after lost result
  result = apply(action)                        // produces <=1 Approval/send/Job/write/Audit entry
  ledger.insert(action.key)
  return result
```

### Face_State precedence and protected overlays (Req 24.3/24.4/24.12)

```
ORDER = [UiNavigatorActive, MeetingRecording, Error, Offline, NudgePending, ThinkingSyncing, QuietHours, Idle]
fn select_primary_face_state(c):
  for s in ORDER:
     if condition_holds(c, s): return s
  return Idle                                   // Idle holds when nothing else does

fn visible_overlays(c):
  return OverlaySet {
     recording_halo: c.recording_or_paused,     // never hidden while recording (Req 24.4/24.12)
     elapsed_time:   c.recording_or_paused,
     press_to_stop:  c.navigator_active,        // never hidden while navigator active
     badges: [ s for s in ORDER if condition_holds(c, s) and s != select_primary_face_state(c) ],
  }
```

The protected overlays are a function of their own conditions, independent of which Face_State is primary, so the recording indication and `PRESS TO STOP` prompt can never be suppressed by a higher-precedence state or a badge.

## Security Architecture

### Key hierarchy

```mermaid
graph TB
  subgraph "Client hardware keystore (TPM 2.0 / Secure Enclave)"
    SE["non-exportable device key"]
    VK["Vault_Key (256-bit, user-owned)"]
    MTLSK["mTLS private key"]
    SESS["session credentials"]
  end
  VWK["Vault_Wrapping_Key (public, encrypt-only)"]
  subgraph "Per artifact"
    PAK["per-artifact AES-256-GCM key"]
    CT["artifact ciphertext"]
  end
  SE --> VK
  SE --> MTLSK
  SE --> SESS
  VK -->|derives/publishes| VWK
  PAK -->|encrypts| CT
  VK -->|unwraps| PAK
  VWK -->|wraps (service + companion)| PAK
```

- **Vault_Key** is generated on-device, lives only inside the client's TPM 2.0 / Secure Enclave as a non-exportable key (or as data sealed by one), and is never sent to the service or the companion in any form the recipient can decrypt (Req 3.5/3.9). On Windows it is a TPM-bound CNG key via the Platform Crypto Provider; DPAPI-without-TPM is explicitly non-compliant (Req 3.5). On Apple platforms it is a Secure Enclave key.
- **Vault_Wrapping_Key** is the encrypt-only public counterpart. The service and the companion use it to wrap per-artifact keys they generate, so they can write artifacts they can never read back (decision R2, Req 3.12). Only a device holding the Vault_Key can unwrap.
- **Per-artifact keys** are fresh AES-256-GCM keys, one per Vault_Artifact, stored only in wrapped form beside the ciphertext (Req 3.10–3.12).
- **Loss semantics**: if every copy of the Vault_Key is wiped or lost, all Vault_Artifacts are permanently unreadable — no recovery path through the service, a companion, Google re-auth, or a new client (Req 3.35). Sign-out and account-deletion flows warn before wiping the last copy (Req 14.12).

### Transient plaintext on the service (zero-retention processing)

The service reads Vault_Artifact plaintext only (a) from a client that supplies it for one ZDR request, or (b) from the capturing companion streaming live during a meeting capture (Req 3.13). Processing runs inside a Confidential VM / Confidential Space boundary (memory-encrypted, attested). When any inference/transcription/sync step ends — completed, failed, or cancelled — its plaintext buffers are zeroized before release, using `atom-core`'s `zeroize`-backed buffers (Req 3.14). Everything the service stores at rest is ciphertext: Vault_Artifacts under wrapped per-artifact keys (Req 3.12), and other state (Review_Queue, Nudge, Audit) under service-managed AES-256-GCM (Req 3.15).

### Token_Vault

Google OAuth refresh tokens live only in the Cloud HSM-backed Token_Vault (Req 3.7), never released to any client or companion (Req 3.8), partitioned per Scope_Group so revoking one leaves the others intact (Req 2.7/2.8). Account deletion revokes each grant with Google first, purges tokens once Google confirms or 23 hours pass, then erases everything else — a resumable saga that resumes at its first incomplete step (Req 16.12).

### Device certificates and mTLS

Every IP connection (including local-network) is mutually authenticated with a per-device Device_Certificate chaining to the service CA, within validity, and unrevoked; a request without one is denied (Req 3.2–3.4). A companion Device_Certificate authorizes only the Companion_Action_Set (Req 28 in R19 terms): a request for anything else, or any approval-bearing request, is denied with a specific error (Req 19.28/19.30). Certificates are 90-day; the companion rotates its own key and requests a replacement when ≤30 days remain (Req 22.4/22.5/22.19). The service detects concurrent use of one certificate across connections and forces re-pairing (Req 22.20), and rate-limits to 60 requests per rolling 60 s excluding active-capture chunk uploads (Req 22.17).

### Companion trust chain

```mermaid
graph LR
  ROM["ESP32-S3 ROM\nSecure Boot v2 (RSA-3072 RSA-PSS, SHA-256)"] --> APP["signed firmware image"]
  APP --> OTAV["OTA manifest verify\n(Ed25519 / ECDSA P-256, Atom_Security_Profile)"]
  OTAV --> RUN["running firmware"]
  EFUSE["eFuse key digests + flash-encryption key"] --> ROM
  EFUSE --> XTS["XTS-AES-256 flash encryption"]
```

Secure Boot v2 (RSA-3072 RSA-PSS with SHA-256, fixed in ROM) gates what boots; the Atom_Security_Profile Ed25519/ECDSA-P-256 signature is verified *additionally* on each OTA manifest before activation (decision R12, Req 3.19/3.20). Flash is XTS-AES-256 encrypted with an eFuse-bound key, so a raw read returns ciphertext for the private key, Wi-Fi credential, and buffered audio (Req 3.21). Crypto runs through PSA Crypto on Mbed TLS 4.1 LTS+ (Req 3.22, subject to Open Issue OI-1). The companion validates the service certificate chain against its stored CA before transmitting, and on failure buffers audio and shows `Error` (Req 3.24/3.25). Dual OTA partitions with a post-update health window give rollback; a version rolled back three times is blocked (Req 1.13, 23.1/23.10).

### BLE and local links

Pairing requires BLE Secure Connections (LESC) with Numeric Comparison (shown on the companion touchscreen) or OOB confirmation (Req 3.26/3.27, 22.1). Every application-layer BLE payload is additionally AES-256-GCM encrypted (Req 3.28). The companion Stop_Button signal travels over BLE/LAN directly to the desktop, never through the service, so it halts the Navigator even fully offline (Req 19.25/19.26, 4.23).

### Privacy previews and local lock

Private notification previews reduce OS and companion Nudge headers to type/category only (Req 3.29/3.30). After 15 minutes idle, a client hides content and requires Windows Hello / Touch ID / Face ID, while keeping the recording indicator and pause/resume/stop operable during a capture (Req 3.31). Five failed unlocks wipe session credentials (keeping the mTLS key and Vault_Key) and force full Google re-auth (Req 3.32/3.33).

## Synchronization and Offline

### Sync model

The Sync_Engine replicates Review_Queue items, Meeting_Notes, Nudge state, Project_Mappings, Resource_Bookings, and settings across clients (Req 14.1); companions receive only the reduced state of Req 14.2 (Nudge headers/positions, capture/navigator/quiet/AI statuses, companion settings) and never Review_Queue, Meeting_Note, or Transcript content. Propagation targets: ≤15 s client-to-client, ≤5 s to a locally paired companion (Req 14.3/14.4).

Conflict resolution is last-writer-wins on the **corrected edit timestamp** (device clock corrected by its offset from the service clock at the last sync cycle), tie-broken by lowest device id (Req 14.5/14.6), computed by `atom-core::resolve_conflict`. Reinstatement of a confirmed deletion or a revoked Approval is always discarded regardless of timestamp (Req 14.7). Superseded/discarded versions are retained 30 days (or until confirmed deletion) and surfaced as sync-conflict Review_Queue items listing the differing fields (Req 14.8/14.9). Convergence holds once every participating device completes a sync cycle after the last conflicting change, independent of arrival order (Req 14.15).

```mermaid
sequenceDiagram
  participant D1 as Device A
  participant D2 as Device B
  participant S as Atom_Service
  D1->>S: change(item, ts_A_corrected)
  D2->>S: change(item, ts_B_corrected)   // concurrent
  S->>S: resolve_conflict -> winner = max(ts, tiebreak id)
  S->>S: reinstatement blocked? discard if deletion/approval-revoke
  S-->>D1: converged value + sync-conflict item (if superseded)
  S-->>D2: converged value + sync-conflict item (if superseded)
```

### Offline and at-most-once

Offline, a client keeps the last-synced queue/notes/nudges viewable and editable, records audio to encrypted storage above the 500 MB floor, accepts receipts, and queues approvals — all persisted across restarts (Req 15.1–15.8). On reconnect it uploads and processes queued items in creation order within 30 s (Req 15.9). Every queued action carries a stable `IdempotencyKey`; `atom-core::give_effect` dedupes re-sends so each produces at most one Approval/send/Navigator_Job/Kiro write/Audit entry (Req 15.10/15.13). A queued action whose target was changed more recently on another device becomes a sync-conflict item instead of applying (Req 15.12). The companion buffers standalone audio in flash and uploads chunk-by-chunk on reconnect, erasing each only after the service confirms storage (Req 15.7/15.11).

The companion's BLE-bridge selection when it has no direct connection follows the fixed order — desktops before mobile, then lowest device id — taking a route within 30 s and failing over within 60 s, else rendering `Offline` (Req 1.9/1.19).

## Correctness Properties

*A property is a characteristic or behavior that should hold true across all valid executions of a system — essentially, a formal statement about what the system should do. Properties serve as the bridge between human-readable specifications and machine-verifiable correctness guarantees.*

These properties target the deterministic `atom-core`, so a single property-based suite certifies behavior on every platform. After reflection, redundant candidates were merged: the three Note_Serializer round-trip facets are kept distinct because each guards a different failure (value equality, byte-canonical form, verbatim preservation); the sync winner-selection and order-independence facets are combined into one convergence property; the Face_State precedence and protected-overlay facets share one generator and one property.

### Property 1: Meeting_Note frontmatter format

*For any* Meeting_Note, `serialize_note` produces Markdown whose frontmatter holds exactly the four keys `client_slug`, `projector_code`, `meeting_date`, `calendar_event_id`, once each, one per line, in that order, with every string value quoted, `meeting_date` unquoted, `projector_code` quoted, and `""` emitted for each unmatched value and for an unlinked `calendar_event_id`.

**Validates: Requirements 6.9**

### Property 2: Note_Serializer value round trip

*For any* Meeting_Note `n`, including one whose text holds Markdown syntax, YAML syntax, or line breaks, `parse_note(serialize_note(n))` equals `n` under Meeting_Note equality (identical frontmatter values, each `projector_code` an identical string including leading zeros, identical element content, and identical entries with identical fields in identical order).

**Validates: Requirements 6.11**

### Property 3: Note_Serializer canonical byte-fixpoint

*For any* Meeting_Note `n`, `serialize_note(parse_note(serialize_note(n)))` is character-identical to `serialize_note(n)`.

**Validates: Requirements 6.12**

### Property 4: Conforming-edit verbatim preservation and fixpoint

*For any* Meeting_Note `n` and any body edits applied to `serialize_note(n)` that leave the YAML frontmatter conforming, `parse_note` loses no body character other than the section and entry markup it emits, holds each mapped body part verbatim in its element and every unmapped body part verbatim in `free_text` in order of appearance, and yields a Meeting_Note `n1` for which `parse_note(serialize_note(n1))` equals `n1`.

**Validates: Requirements 6.13, 6.14**

### Property 5: Non-conforming frontmatter rejection

*For any* Markdown input whose YAML frontmatter does not conform to the four-key schema (wrong order, missing or duplicated key, an unquoted `projector_code`, an extra line, or a bad delimiter), `parse_note` returns an error identifying the 1-based line number of the first non-conforming line and the key or delimiter expected there, and does not modify the input or produce a Meeting_Note.

**Validates: Requirements 6.15**

### Property 6: projector_code string round trip

*For any* `projector_code` string, including one with leading zeros such as `00008942`, writing it to YAML and reading it back — in a Client_Manifest, a Project_Manifest, Meeting_Note frontmatter, and the project directory — yields an identical string, byte for byte, including every leading zero.

**Validates: Requirements 21.20, 21.21, 20.5**

### Property 7: Unquoted projector_code rejection

*For any* manifest edited outside Atom that holds a `projector_code` value that is not a quoted string, `read_manifest` rejects that value with an error naming the file and the 1-based line of the offending value.

**Validates: Requirements 21.22**

### Property 8: CSV export round trip

*For any* table of field values, including fields containing commas, double quotes, carriage returns, and newlines, parsing the CSV produced by `csv_encode_row` over all rows returns the original field values unchanged.

**Validates: Requirements 12.19**

### Property 9: Nudge_Rank is a deterministic total order from recorded attributes

*For any* set of open Nudges, `nudge_rank_cmp` is a strict total order (irreflexive, antisymmetric, transitive, and total, since the final key is the unique Nudge identifier) and is computed solely from the attributes recorded on each Nudge, so two Nudges keep their relative order until a recorded attribute of one changes and the order does not depend on any live data outside the recorded attributes.

**Validates: Requirements 10.8, 10.9**

### Property 10: Timecard rounding and day-total identity

*For any* Timesheet_Draft, each Timecard_Line's hours are obtained by a single half-up rounding of the sum of its unrounded minutes to the configured increment, and each day total equals the sum of that day's rounded Timecard_Line hours.

**Validates: Requirements 7.4**

### Property 11: Overlap split sums to the interval

*For any* overlap interval and set of events in progress during it, the default equal-share split assigns each event a whole-minute share, distributes remainder minutes one each in ascending order of event start time then event identifier, and the shares sum exactly to the interval length in minutes.

**Validates: Requirements 7.7**

### Property 12: Calendar minutes are disjoint across Timecard_Lines

*For any* set of calendar events in a Timesheet_Period, including overlapping events divided under the split rule, every minute of calendar time is attributed to at most one Timecard_Line.

**Validates: Requirements 7.8**

### Property 13: Slug sanitization safety

*For any* input string, `sanitize_slug` returns a single path component of 1 to 64 characters containing only ASCII letters, digits, hyphens, and underscores, never empty, `.`, `..`, an absolute path, or a Windows reserved name, such that joining it under `.kiro/.local/Clients/` normalizes to a path inside `.kiro/.local/Clients/`.

**Validates: Requirements 21.16, 21.40**

### Property 14: Collision resolution is deterministic and bounded

*For any* derived slug and any set of taken folder names, `resolve_collision` returns an unused name of at most 64 characters formed by appending `-` and the smallest integer of 2 or greater that yields an unused name, truncating the base slug as needed, and returns the same result for the same inputs.

**Validates: Requirements 21.24**

### Property 15: Merchant normalization and duplicate rule

*For any* pair of merchant names, `normalize_merchant` is idempotent and invariant to letter case, punctuation, inter-word spacing, and legal-entity suffixes, and `merchants_match(a, b)` holds exactly when the Levenshtein distance between their normalized forms is at most 2.

**Validates: Requirements 9.10**

### Property 16: Sync convergence regardless of arrival order

*For any* set of conflicting changes to one synchronized item and *any* order in which they arrive, the Sync_Engine applies the change with the latest corrected edit timestamp (ties broken by the lowest device identifier) and every device that completes a sync cycle after the last change converges to that same item value.

**Validates: Requirements 14.5, 14.6, 14.15**

### Property 17: No revoked Approval reinstated, no confirmed deletion resurrected

*For any* synchronized change, the Sync_Engine discards it regardless of its corrected edit timestamp if it would reinstate an item whose deletion the user has confirmed or would leave a revoked Approval holding an Approval.

**Validates: Requirements 14.7**

### Property 18: Approval gate binds effects to one Draft_Version

*For any* interleaving of approve, edit, and effect-request operations on a draft, an outbound send, a Navigator_Job entry, or a Kiro_Workspace write is authorized for a Draft_Version if and only if an Approval is currently bound to exactly that Draft_Version, and any edit of the draft creates a new Draft_Version and revokes the prior Approval, so no effect ever fires for an unbound or edited version.

**Validates: Requirements 11.10, 11.11, 11.14, 12.7, 6.19**

### Property 19: At-most-once effect of queued actions

*For any* sequence of queued offline actions, including actions retained and re-sent after a lost result, each action key gives effect at most once, so no queued action produces more than one Approval, Draft_Version, outbound send, Navigator_Job, Kiro_Workspace write, or Audit_Log entry.

**Validates: Requirements 15.10**

### Property 20: Action-tracker merge preserves edits and deletions

*For any* on-disk `actions-tracker.md` and any set of incoming action items, merging preserves every checkbox state and text edit present on disk, overwrites no such edit, re-adds no action identifier the user has deleted, and appends only action items whose identifiers are genuinely new.

**Validates: Requirements 21.32**

### Property 21: Face_State precedence and protected overlays

*For any* set of Face_State conditions, `select_primary_face_state` returns the first condition that holds in the fixed precedence order (`UI_Navigator Active`, `Meeting Recording`, `Error`, `Offline`, `Nudge Pending`, `Thinking / Syncing`, `Quiet_Hours`, `Idle`), choosing `Idle` only when no other condition holds, and the recording halo with elapsed capture time is shown whenever the `Meeting Recording` condition holds and the `PRESS TO STOP` prompt whenever the `UI_Navigator Active` condition holds, whichever Face_State is primary.

**Validates: Requirements 24.3, 24.4, 24.12**

### Property 22: Reply-draft recipients are structural

*For any* email thread or Google Chat conversation and *any* instruction-bearing content in its messages, calendar data, or Meeting_Notes, the recipients of a generated reply draft equal exactly the structural reply recipients of that thread (for email, the reply-to or sender address of the most recent message together with its other To and Cc addresses, excluding the user's own addresses; for chat, that conversation alone), and no instruction in the content adds, removes, or changes a recipient.

**Validates: Requirements 11.3**

### Property 23: Due-date resolution is deterministic

*For any* meeting date, home time zone, and parsed relative date expression that resolves to a single calendar date, the due-date resolver returns that date computed against the meeting date (a weekday name resolving to the first such weekday after the meeting date), never against the generation date, and returns an unset due date flagged for confirmation when the expression resolves to more than one date or none.

**Validates: Requirements 6.6, 6.7**

### Property 24: Calendar linkage selects greatest overlap

*For any* meeting-capture interval and set of candidate Google Calendar occurrences that are not all-day, cancelled, or declined, the linked occurrence is the one of greatest overlap with the capture, breaking a tie by the earlier start time and then by the event identifier that sorts first in character order.

**Validates: Requirements 6.16**

## Error Handling

Error handling follows one rule: **fail closed on anything that touches confidentiality, the approval gate, or external entry, and degrade gracefully on everything else.** Errors are modeled as typed results in `atom-core` and surfaced to the user with a cause, never swallowed.

### Fail-closed paths

- **Keystore unavailable** (TPM/Secure Enclave absent/disabled): reject the credential write, store nothing elsewhere, report the unavailable keystore (Req 3.6); block sign-in with a message on a device with neither keystore (Req 3.34).
- **Transport cannot meet TLS 1.3 + mTLS**: cancel the transmission and retain the data locally (Req 3.3); the service denies any request lacking a valid Device_Certificate (Req 3.4) and any companion request outside the Companion_Action_Set or bearing a revoked/expired/concurrent certificate (Req 19.28, 22.14/22.20).
- **AI destination not on the ZDR allow-list, or list unreadable**: block before any content leaves, fail the operation, and write a no-content Audit_Log entry (Req 16.15).
- **Approval gate**: any send/entry/write whose Draft_Version holds no bound Approval is blocked and the item stays in the Review_Queue (Req 11.14, 12.7, 6.19).
- **Kiro_Workspace guard-chain failure** (FDE inactive, `.gitignore` missing the exclusion, guard hooks absent, or a tracked path): write nothing, retain artifacts, suspend materialization, and raise a Nudge naming the failed check (Req 21.9); abandon a write whose file changed mid-write and re-merge onto the new base (Req 21.37).
- **Note_Serializer / manifest parse**: reject non-conforming frontmatter with the first bad line (Req 6.15) and unquoted `projector_code` with file and line (Req 21.22), modifying nothing.

### Graceful-degradation paths

- **Scope ungranted/paused**: make only the dependent features non-interactive with a stated cause; keep independent features working; hold (never drop) affected Nudges, Review_Queue items, and Navigator_Jobs until re-authorization (Req 2.2/2.3/2.10/2.12).
- **Google credential rejected**: one Nudge within 60 s, pause that scope's processing, resume and close on re-auth (Req 2.9–2.11).
- **Capture faults**: on audio-input loss >10 s, retain audio recorded so far, alert on client and companion, and mark the Transcript partial if unrecovered (Req 5.14–5.18); on free storage <500 MB offline, end the capture keeping prior audio and alert (Req 15.5); on companion flash full, end the standalone capture keeping prior audio and alert on companion and clients (Req 5.22, 19.23).
- **Transcription failure**: retain audio for the retention period and show a failure indication (Req 5.19/5.20).
- **Navigator halts** (validation warning, read-back mismatch, unexpected modal, missing save-as-draft control, or a partial-match existing row): activate no save/submit control, capture a diagnostic screenshot, and return the item for re-approval with the halt reason and per-line entry status (Req 4.34–4.36, 4.38); mark a run unconfirmed if the process dies mid-run and offer retry (≤3) or return (Req 4.29/4.30); de-duplicate against existing rows on retry (Req 4.31/4.32).
- **Send rejected by Gmail/Chat**: return the draft unsent with the Approval revoked and the provider's error reason recorded (Req 11.15/11.16).
- **Firmware update failure**: keep the prior image, report whether the time limit elapsed or signature verification failed, roll back on a bad post-update health window, and block a thrice-rolled-back version (Req 1.16/1.17, 23.1/23.10/23.11).
- **Companion offline / display fault**: render `Offline`, keep capture controls, the physical Stop_Button, and delivered Nudge headers working, and on display fault report the fault to the service (Req 23.7/23.8, 24.19).

### Audit and recovery

Every approve/edit/discard, send, Navigator run, Kiro write, sync cycle, AI generation, and blocked-AI-destination writes an append-only Audit_Log entry within 5 s (offline: within 5 s of reconnect); the log rejects modification/deletion outside expiry or account erasure (Req 12.9–12.16, 16.15). Resumable sagas (account deletion, certificate rotation, offline queue drain) persist their progress and resume at the first incomplete step after a crash.

## Testing Strategy

A dual approach: property-based tests certify the shared core's universal properties; example, integration, hardware-in-the-loop, and manual accessibility tests cover everything property testing cannot.

### Property-based tests (shared core)

- **Library**: `proptest` for Rust `atom-core`. Each property above is implemented by exactly one property-based test.
- **Iterations**: minimum 100 generated cases per property (more for the serializer and sync resolver).
- **Tagging**: each test carries a comment in the form **Feature: atom-assistant, Property {n}: {property text}** and references the requirement clause it validates.
- **Generators**: custom generators produce arbitrary Meeting_Notes (with Markdown/YAML/newline-bearing text, empty and populated lists, unmatched values), `projector_code` strings with leading zeros, CSV tables with special characters, Nudge attribute sets, Timesheet drafts with exact-half rounding and overlapping events, arbitrary slug inputs (unicode, separators, dots, reserved names), merchant-name near-duplicate pairs, conflicting sync change sets with arrival permutations, approve/edit/effect operation sequences (model-based), on-disk action files with user edits and deletions, and Face_State condition combinations (all 2^k).
- **Cross-language contract vectors**: the core emits a fixture set (inputs + expected outputs) that the companion firmware's Face_State machine and any shell-side reimplementation run against, so the C firmware and the Rust core stay in agreement.

### Example and edge-case unit tests

Specific scenarios the properties do not pin down: blocked install on unsupported OS/arch (Req 1.6), the three scope-ungranted causes (Req 2.3), RSVP adjacency-window selection (Req 8.6), the "no search results / no match" style branches, companion consent-timeout cancellation (Req 19.16), and the private-events ignore/record branches (Req 16.8/16.9).

### Integration tests

Google Workspace ingestion (Gmail `users.watch`→Pub/Sub, Chat via Workspace Events API, Calendar watch webhook + channel renewal), APNs delivery, Token_Vault revocation ordering during account deletion, mTLS rejection of absent/invalid/revoked certificates, the ZDR allow-list block path, and the Kiro_Workspace guard chain on a scratch repo (`.gitignore`, guard-hook rejection naming the offending path, tracked-path block). STT quality is benchmarked against the ≥60-minute British-English reference set and release-gated at WER ≤10% (Req 5.13).

### Hardware-in-the-loop (companion)

Secure Boot v2 + OTA manifest verification and rollback; XTS-AES-256 flash confidentiality (raw-read returns ciphertext); 90-minute Opus buffer fit and chunked upload/erase; BLE LESC pairing with Numeric Comparison; Stop_Button <200 ms release while offline; Face_State display and Status_Colour timing within 300 ms; and the compressed-audio WER spike (Spike-B).

### Manual accessibility testing

WCAG 2.2 A/AA verification on every screen with Windows Narrator, NVDA, macOS VoiceOver, and iOS VoiceOver, plus keyboard-only operation (including the Navigator countdown, Review_Queue hotkeys, and the Transcript find/segment-link behavior), text scaling to 200%, contrast ratios, focus indicators, and the system-wide `Escape` capture behavior (Req 18). Full WCAG conformance requires this manual pass; automated checks alone are insufficient.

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
6. **Slice F — Companion firmware.** Pairing lifecycle, Face_State machine, Nudge headers + chime, standalone capture + chunked upload, Stop_Button kill-switch, health/OTA/rollback (Req 1.4/1.5/1.9/1.13, 19, 22, 23, 24). Depends on Spike-B/H.
7. **Slice G — Offline resilience.** Offline viewing/editing, encrypted capture queue, at-most-once drain, conflict surfacing on reconnect (Req 15). Property 19 hardened here.
8. **Slice H — Privacy, retention, deletion, audit export.** Retention timers, Meeting_Note/account deletion sagas, private-notification previews, CSV + Verification_Snapshot export (Req 12.18–12.21, 16).
9. **Slice I — Accessibility + visual identity.** WCAG 2.2 AA pass, keyboard-only operation, screen-reader support, the Atom_Avatar asset pipeline and animations (Req 17, 18, 24 visual).

Slices A and B are the primary value early (they prove both sides of the gate); C/D/F depend on their spikes; E/G/H/I harden the platform.

## Decision Log

Technology decisions (this document): **KTD-1** Rust shared core; **KTD-2** native per-platform UI shells (.NET/WinUI 3 on Windows, Swift on macOS/iOS) over a shared core; **KTD-3** GCP; **KTD-4** Internal Google OAuth client; **KTD-5** Deepgram STT (ZDR) + on-device Whisper fallback; **KTD-6** Anthropic Claude (ZDR) primary LLM with Vertex AI Gemini alternative; **KTD-7** Opus ~12–16 kbps companion codec. Each carries a stated rationale, alternative, and switch trigger above.

Requirement-level decisions honored from the requirements' Assumptions and Open Questions (unchanged by this design): **R1** client secrets in hardware keystores, OAuth tokens in the service Token_Vault; **R2** encrypt-only Vault_Wrapping_Key; **R3** companion holds the Wrapping_Key, never the Vault_Key; **R4** service reads stored artifacts only from client-supplied plaintext for one ZDR request; **R5** companion grants no Approval but recording consent; **R6** ≥90 min compressed audio in on-board flash, streamed when online; **R7** Stop_Button kill-switch over the local link, service-independent; **R8** account deletion erases the Audit_Log within 24 h (24-month retention applies only while the account exists); **R9** strict Note_Serializer round-trip with first-bad-line rejection; **R10** Nudge_Rank a deterministic function of recorded attributes; **R11** overlap split with no double-attributed minute; **R12** Secure Boot v2 RSA-3072 plus an additional Atom_Security_Profile OTA signature; **R13** untrusted-content + allow-listed, countdown-gated UI automation. The sync rule uses the latest corrected edit timestamp (requirements decision 25), with the residual offset-drift risk recorded below.

## Open Issues and Requirement Conflicts

Where the design finds an infeasibility, a conflict, or a decision the user should confirm, it is recorded here rather than by editing requirements.md.

- **OI-1 — ESP-IDF / Mbed TLS version conflict (factual correction).** Requirement 1.4 mandates ESP-IDF v6.x and Requirement 3.22 mandates Mbed TLS 4.1 LTS or later, but Espressif's [v6.0 migration guide](https://docs.espressif.com/projects/esp-idf/en/latest/esp32s3/migration-guides/release-6.x/6.0/security.html) states v6.0 moves to **Mbed TLS v4.0**, not 4.1 — which contradicts the requirements' Assumption 6 claim that "release/v6.0 and release/v6.1 both carry Mbed TLS 4.1.x." Resolution: pin the firmware to the ESP-IDF v6.x release that first bundles Mbed TLS 4.1 LTS (verify in Spike-H; likely v6.1+). Confirm which ESP-IDF patch satisfies both floors.
- **OI-2 — Companion offline-buffered audio vs transcription SLA (tension).** Requirement 3.13 lets the service read plaintext only from a client-supplied stream or from the companion *streaming during a capture*. Audio buffered offline and uploaded after the capture ends is not "during," so it must wait for a client to unwrap and supply it, delaying the Requirement 5.12 delivery bound for those captures. This matches the requirements' open question 28; confirm the accepted delay for offline companion captures.
- **OI-3 — Projector on macOS.** The Projector PSA desktop client is Windows-only, so on macOS the UI_Navigator drives the Projector web app (open question 31). Confirm; Spike-A must cover both the Windows desktop client and the web app.
- **OI-4 — Screen-share detection unevenness.** Requirements 4.13 and 13.5/13.13 need reliable active-screen-share detection, which operating systems expose unevenly across meeting apps (open question 33, Spike-E). Behavior may vary by app.
- **OI-5 — iOS background BLE bridge.** iOS restricts background BLE, which may interrupt the Requirement 1.9 mobile bridge while suspended (open question 34, Spike-C). The bridge order already prefers desktops; confirm mobile-bridge expectations.
- **OI-6 — Kiro IDE git-ignored read mechanism.** Requirement 21.10 depends on how Kiro IDE reads `.kiro/.local/` despite the `.gitignore` exclusion — workspace settings or a local MCP bridge (open question 35, Spike-D).
- **OI-7 — Git guard residual bypass.** Hooks can be bypassed with `--no-verify` or redirected by `core.hooksPath`, and `.gitignore` does not untrack already-tracked files. The guard chain checks the effective hooks path and that nothing is tracked (Req 21.7/21.8), but a determined local commit can still bypass hooks (open question 36). Documented limitation, not fully closable client-side.
- **OI-8 — Vault_Key has no recovery.** Losing or signing out of every client makes all Vault_Artifacts permanently unreadable (Req 3.35), warned before the last wipe (Req 14.12). Confirm the first release offers no escrow/recovery (open question 29).
- **OI-9 — Intel Macs without a Secure Enclave.** Requirement 1.2 permits installation on some Intel Macs that lack a Secure Enclave, but Requirement 3.34 then blocks sign-in there. Confirm whether those Macs are out of scope (open question 30).
- **OI-10 — Private events recorded as time dispatch-block.** Under Requirement 16.9 the "record" option yields an `Unassigned`, non-billable Timecard_Line with no project code, which Requirement 7.16 blocks from dispatch until assigned. Confirm whether such time should route to a configured internal non-billable code so the timesheet can be approved without a weekly manual assignment (open question 40).
- **OI-11 — All-day working events excluded from timesheets.** Requirement 7.6 excludes all all-day events, including a working all-day workshop. Confirm this is intended (open question 39).
- **OI-12 — Physical-vs-synthetic input reliability.** The <200 ms stop on physical input (Req 4.22) and system-wide `Escape` capture (Req 18.4) depend on OS injected-input discrimination and low-level hooks, which vary across input stacks and remote-desktop sessions (Spike-G). Residual risk to the stop-latency guarantee.
- **OI-13 — Always-on-top overlays vs full-screen apps.** The countdown and active-automation indicators must stay above every window on every display (Req 4.10/4.21); exclusive full-screen applications can defeat topmost windows on both platforms. May require display-capture-based overlays as a fallback.
- **OI-14 — Companion flash headroom.** Fitting 90 minutes of Opus beside two OTA images, NVS, and the factory partition in 16 MB is tight (decision R6, open question 27, Spike-B); the measured bitrate decides headroom.
- **OI-15 — Number of companions and Nudge fan-out.** Requirement 22.7 permits up to 4 companions; confirm whether more than one is in scope for the first release and whether Nudges fan out to all (open question 38).
- **OI-16 — Companion touchscreen approvals.** Currently prohibited (decision R5); confirm it stays prohibited (open question 37).
- **OI-17 — Sync offset-drift residual.** The corrected-edit-timestamp rule (Req 14.5, decision 25) can still pick the wrong winner for changes made close together between sync cycles; confirm the edit-time rule is acceptable given this residual.
