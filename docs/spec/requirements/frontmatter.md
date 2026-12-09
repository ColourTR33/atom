# Requirements Document

## Introduction

Atom is a personal, company-focused AI assistant that reduces the administrative load of knowledge work. Atom runs as an installable application on Windows, macOS, and iPhone, pairs with a physical ESP32-S3 desk companion, connects to the user's Google Workspace account, visually navigates enterprise desktop/web software (such as Projector PSA) on the user's behalf, and materializes approved client deliverables directly into a Git-isolated local Kiro workspace (`.kiro/.local/Clients/`).

Atom handles six recurring workflows:

1. Filling in timesheets from actual work signals and scheduled Projector resource bookings.
2. Capturing and transcribing meetings (online and in-person) into structured, actionable notes.
3. Reminding the user about calendar commitments with preparation context.
4. Completing expense reports from photographed or PDF receipts.
5. Prodding the user about email and Google Chat messages awaiting a reply, and pre-drafting context-aware responses.
6. Provisioning and feeding structured local client workspaces (`ClientManifest.yaml` and per-SoW `ProjectManifest.yaml`) so Kiro IDE has up-to-date project context without leaking confidential data to GitHub.

Atom drafts responses, timesheets, notes, and expense claims on the user's behalf, and operates external UI screens via a computer-use agent, **but never sends or submits anything without explicit user approval**: every outbound action passes through a unified review queue and produces an auditable record.

Atom presents itself through a single visual identity—a glossy, minimalist face: a soft rounded form bearing two expressive eyes on a dark field—used as the application icon, in-app avatar, and animated face on the physical ESP32-S3 companion.

This document covers the first release for a single user (the account owner). Team or multi-tenant deployment is out of scope. The Atom_Companion has no voice interface in this release. Where a measurable target appears without a confirmed source, or where this document resolves a conflict between source requirements, the value or decision is recorded in the Assumptions and Open Questions section.

## Glossary

- **Atom**: The complete product, comprising every Atom_Client, the Atom_Companion, and the Atom_Service.
- **Atom_Client**: The Atom software application installed on a user computing device (Atom_Desktop or Atom_Mobile).
- **Atom_Desktop**: The Atom_Client build for Windows and macOS, which hosts local dual-channel audio capture, the UI_Navigator, and local `.kiro/.local/` workspace synchronization.
- **Atom_Mobile**: The Atom_Client build for iPhone.
- **Atom_Companion**: The physical ESP32-S3 desk hardware device running Atom firmware, equipped with at least 8 MB of PSRAM, at least 16 MB of flash, a portrait 368 by 448 colour AMOLED touchscreen display, an I2S digital microphone, an audio chime output, and a physical user button (the board GPIO0/BOOT button), with no removable storage. An Atom_Companion is not an Atom_Client: it runs no Atom_Client build, holds no Vault_Key, and requests of the Atom_Service only the actions of the Companion_Action_Set. A requirement written against the Atom_Client binds the Atom_Companion only where that requirement names the Atom_Companion.
- **Atom_Service**: The cloud-hosted backend component that stores the user account, runs continuous workspace monitoring (Calendar_Agent, Mail_Agent, Chat_Agent, Nudge_Engine), zero-retention AI orchestration, and encrypted state synchronization.
- **Atom_Security_Profile**: The cryptographic standard enforced across Atom: `TLS 1.3` (`ECDHE` with `X25519` or `P-256`, `AES-256-GCM`, and `SHA-384`), mutual TLS (mTLS) device authentication, `AES-256-GCM` client-side envelope encryption for stored user artifacts, `XTS-AES-256` hardware flash encryption on the Atom_Companion, and `Ed25519` or `ECDSA P-256` signatures with `SHA-384` digests on Atom_Client update packages and Atom_Companion OTA manifests. The Atom_Companion boot chain uses ESP32-S3 Secure Boot v2, whose `RSA-3072` `RSA-PSS` signatures with `SHA-256` digests are fixed in the chip ROM; the profile signature applies to the Atom_Companion in addition to Secure Boot v2.
- **Vault_Key**: A user-owned 256-bit master key generated on-device and stored exclusively in the hardware-backed keystores of the user's Atom_Clients, with which an Atom_Client wraps and unwraps the per-artifact `AES-256-GCM` keys of Vault_Artifacts, so stored user content remains zero-knowledge at rest on the Atom_Service.
- **Vault_Wrapping_Key**: The public, encrypt-only counterpart of the Vault_Key, with which the Atom_Service and the Atom_Companion wrap per-artifact `AES-256-GCM` keys. Only a device holding the Vault_Key can unwrap a key wrapped with the Vault_Wrapping_Key.
- **Vault_Artifact**: A stored Transcript, Meeting_Note, meeting audio recording, receipt file, Verification_Snapshot, or UI_Navigator diagnostic screenshot, encrypted under its own `AES-256-GCM` key wrapped by the Vault_Key or the Vault_Wrapping_Key.
- **Account_Manager**: The component that performs sign-in, device pairing, Google OAuth authorization, scope grants, local biometric lock, and credential revocation.
- **Credential_Store**: The hardware-backed encrypted keystore on each Atom_Client that holds the session credentials, the mTLS private key, and the Vault_Key of that Atom_Client.
- **Token_Vault**: The encrypted, hardware-security-module-backed store of the Atom_Service that holds the Google OAuth refresh tokens that the Calendar_Agent, the Mail_Agent, the Chat_Agent, and the Nudge_Engine require.
- **Device_Certificate**: The device-unique mTLS client certificate issued to one Atom_Client or one Atom_Companion, which identifies that device to the Atom_Service and to paired devices. A Device_Certificate issued to an Atom_Companion (a companion Device_Certificate) authorizes only the Companion_Action_Set.
- **Scope_Group**: A named bundle of Google Workspace permissions requested as an independent unit (`Calendar`, `Mail`, `Chat`).
- **Scope_Group grant state**: Whether Atom holds user consent and a usable Google credential for one Scope_Group. A Scope_Group is granted while the user has consented to that Scope_Group and the Token_Vault holds a credential for it that Google accepts, and ungranted while the user has not consented, has declined consent, or has revoked consent for that Scope_Group, or while Google Workspace administrator policy blocks that Scope_Group.
- **Calendar_Agent**: The Atom_Service component that monitors Google Calendar events and free/busy availability.
- **Mail_Agent**: The Atom_Service component that monitors Gmail threads, detects PDF/email receipts, and dispatches approved outbound email.
- **Chat_Agent**: The Atom_Service component that monitors Google Chat messages/mentions and dispatches approved outbound chat messages.
- **UI_Navigator**: The multimodal computer-use agent running on the Atom_Desktop that inspects application windows (via OS Accessibility APIs and screen vision) and drives mouse/keyboard input to read schedules or populate entries in the Timesheet_System and Expense_System.
- **Navigator_Job**: One queued UI_Navigator execution that enters one approved Timesheet_Draft, Expense_Draft, or Expense_Report into its target application.
- **Navigator_Allow_List**: The user-configured list of target applications and web origins within which the UI_Navigator is permitted to operate.
- **Designated_Workstation**: The single Atom_Desktop, on the user's corporate workstation, that the user designates to hold the Kiro_Workspace and to run Navigator_Jobs.
- **Verification_Snapshot**: An encrypted screenshot of the target application window captured by the UI_Navigator immediately after populating an external application screen, proving the entered cells match the approved draft.
- **Timesheet_System**: The external application of record for resourcing and timesheets (primarily Projector PSA).
- **Expense_System**: The external application of record for expense reports (Projector PSA or corporate web expense portals).
- **Resource_Booking**: A scheduled project allocation (Project Code, Project Name, Role, Status, and weekly booked hours/leave) extracted from the Timesheet_System resourcing dashboard.
- **Project_Mapping**: A learned or configured rule (hydrated from `ClientManifest.yaml` and `ProjectManifest.yaml`) linking client email domains, attendees, calendar keywords, or merchants to a specific Client, Projector Code, Role, Task, and Work Location.
- **Kiro_Workspace**: The Git-ignored local directory tree (`.kiro/.local/Clients/`) on the Designated_Workstation where the Atom_Desktop provisions client folders and materializes approved Markdown/CSV artifacts for Kiro IDE consumption.
- **Client_Template**: The tracked, sanitized directory skeleton from which the Atom_Desktop provisions client folders in the Kiro_Workspace.
- **Client_Manifest**: The `ClientManifest.yaml` file at the root of a client folder storing account-level metadata, stakeholders (`sponsor`, `main_contact`), Appian platform architecture (`Cloud` | `AoK` | `Hybrid`), environment URLs, and email domains.
- **Project_Manifest**: The `ProjectManifest.yaml` file inside `SoW/<Project_Slug>/` storing engagement-specific Projector codes, roles, booked weekly hours, delivery leads (`tdm`, `dev_lead`), and SoW calendar keywords.
- **Nudge**: A single actionable prompt raised to the user about one item needing attention.
- **Nudge_Engine**: The Atom_Service component that evaluates incoming signals, raises, ranks, throttles, and closes Nudges.
- **Nudge_Rank**: The deterministic total ordering of open Nudges defined in Requirement 10, computed solely from attributes recorded on each Nudge. A higher Nudge_Rank is a position closer to the start of that ordering.
- **Quiet_Hours**: A user-configured daily schedule during which non-urgent Nudges are held silently.
- **Urgent_Nudge**: A Nudge matching a user-defined urgent rule or an imminent meeting start reminder that bypasses Quiet_Hours and hourly throttling.
- **Lead_Time**: The user-configured interval before the start time of a Google Calendar event occurrence at which the Nudge_Engine raises a Nudge for that occurrence.
- **Working_Hours**: The user-configured working days, the daily start and end times within those days, and the daily target hours, used to count elapsed response windows and to compare attributed Timecard_Line hours against target hours.
- **Transcription_Engine**: The component that captures meeting audio on the Atom_Desktop, the Atom_Mobile, or the Atom_Companion and produces a timestamped Transcript.
- **Transcript**: A timestamped, speaker-attributed text record of captured meeting audio.
- **Meeting audio retention period**: The user-configured number of whole days, from 1 to 90 inclusive and 14 days until the user sets a different value, for which Atom retains raw meeting audio.
- **Meeting_Note**: A structured record derived from a Transcript, containing an executive summary, timestamp-cited decisions, timestamp-cited action items, and a free-text element holding user-added content that maps to no other element.
- **Note_Generator**: The AI component that produces a Meeting_Note from a Transcript.
- **Note_Serializer**: The component that exports a Meeting_Note to Markdown with YAML frontmatter and parses user-edited Markdown back into a Meeting_Note.
- **Timesheet_Assistant**: The component that reconciles Resource_Bookings, calendar activity, and Meeting_Notes into a Timesheet_Draft and hands approved drafts to the UI_Navigator.
- **Timesheet_Period**: The reporting interval used by the Timesheet_System (defaulting to one week).
- **Timecard_Line**: A daily hour entry (in 0.25-hour increments) attributed to a specific Project Code, Role, Task/Leave type, Work Location, User-Defined Fields (UDFs), and narrative description within a Timesheet_Draft.
- **Timesheet_Draft**: A proposed set of Timecard_Lines for one Timesheet_Period, pending user Approval.
- **Expense_Assistant**: The component that assembles Expense_Drafts into Expense_Reports and hands approved claims to the UI_Navigator.
- **Receipt_Extractor**: The multimodal component that extracts structured expense fields from photographed receipts or PDF e-receipts.
- **Expense_Draft**: A proposed expense claim line (merchant, date, amount, currency, tax, expense category, billable flag, reimbursable/corporate-card flag, project code, and attendees), pending user Approval.
- **Expense_Report**: A parent grouping of Expense_Drafts that mirrors the report structure of the Expense_System.
- **Claim_Currency**: The currency in which the configured Expense_System accepts expense claims.
- **Draft_Composer**: The AI component that generates context-grounded, style-matched reply text for an email or chat thread.
- **Tone_Override**: A user-selected writing tone that the Draft_Composer applies to a generated draft on top of the style learned from the user's sent messages.
- **Draft_Version**: One revision of the content of a draft. Each user edit of a draft creates a new Draft_Version, and an Approval binds to exactly one Draft_Version.
- **Review_Queue**: The unified cross-device list of all items awaiting user Approval, edit, or discard.
- **Approval**: An explicit user confirmation of one specific Review_Queue item or of one recording-consent notice (specifying `Save as Draft` or `Final Submit` where the item is entered by the UI_Navigator).
- **Audit_Log**: The append-only record of state mutations, sync cycles, AI generations, user Approvals, local workspace file materializations, and external UI_Navigator executions.
- **Sync_Engine**: The component that synchronizes encrypted state across all Atom_Clients and the Atom_Companion via the Atom_Service.
- **Atom_Avatar**: Atom's single visual identity: a glossy, rounded "squircle" face form bearing two expressive eyes (no mouth, no orbits) on a dark field, used as the application icon, the in-app avatar, and the animated face on the Atom_Companion. Its expression is carried by each eye's vertical openness and tilt, the pair's gaze offset, and a face colour.
- **Companion_Pairing**: The process that binds one Atom_Companion to one user account over Bluetooth Low Energy (BLE) and provisions to that Atom_Companion the Wi-Fi network credential, the companion Device_Certificate, and the Vault_Wrapping_Key.
- **Companion_Action_Set**: The fixed set of actions that an Atom_Companion is authorized to request, enumerated in Requirement 19 criterion 27: start a meeting capture, confirm the recording-consent notice, pause a meeting capture, resume a meeting capture, mute or unmute the microphone channel of a meeting capture, stop a meeting capture, acknowledge a Nudge, snooze a Nudge, cycle the displayed Nudge, toggle chime mute, stop the UI_Navigator, upload captured meeting audio, and send a health report, the Atom_Companion performing the last two without user input.
- **Stop_Button**: The Atom_Companion's physical user button (the board GPIO0/BOOT button) that serves as the UI_Navigator stop input independent of the touchscreen; a full-screen touch on the display is an equivalent stop input.
- **Face_State**: One of the eight named visual states of the Atom_Avatar on the Atom_Companion, listed in the precedence order of Requirement 24 criterion 3: `UI_Navigator Active`, `Meeting Recording`, `Error`, `Offline`, `Nudge Pending`, `Thinking / Syncing`, `Quiet_Hours`, and `Idle`. Exactly one Face_State is primary at a time, and the `Meeting Recording` indication (the recording halo and the elapsed capture time) and the `PRESS TO STOP` prompt are never hidden while their conditions hold, whichever other Face_State also holds (Requirement 24 criteria 3, 4, 12, and 20).
- **Status_Colour**: The single colour the Atom_Companion washes over the Atom_Avatar on its display to signal the primary Face_State, one distinct colour per Face_State, drawn from the shared Face_State model (Requirement 24 criteria 6 and 7).

## Requirements

