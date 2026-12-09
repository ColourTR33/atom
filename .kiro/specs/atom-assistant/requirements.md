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
- **Atom_Companion**: The physical ESP32-S3 desk hardware device running Atom firmware, equipped with at least 8 MB of PSRAM, at least 16 MB of flash, a portrait 368 by 448 colour AMOLED touchscreen display, an I2S digital microphone, and an audio chime output, with no removable storage. An Atom_Companion is not an Atom_Client: it runs no Atom_Client build, holds no Vault_Key, and requests of the Atom_Service only the actions of the Companion_Action_Set. A requirement written against the Atom_Client binds the Atom_Companion only where that requirement names the Atom_Companion.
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
- **Stop_Button**: The dedicated push button on the Atom_Companion, separate from the record button, that serves as the UI_Navigator stop input.
- **Face_State**: One of the eight named visual states of the Atom_Avatar on the Atom_Companion, listed in the precedence order of Requirement 24 criterion 3: `UI_Navigator Active`, `Meeting Recording`, `Error`, `Offline`, `Nudge Pending`, `Thinking / Syncing`, `Quiet_Hours`, and `Idle`. Exactly one Face_State is primary at a time, and the `Meeting Recording` indication (the recording halo and the elapsed capture time) and the `PRESS TO STOP` prompt are never hidden while their conditions hold, whichever other Face_State also holds (Requirement 24 criteria 3, 4, 12, and 20).
- **Status_Colour**: The single colour the Atom_Companion washes over the Atom_Avatar on its display to signal the primary Face_State, one distinct colour per Face_State, drawn from the shared Face_State model (Requirement 24 criteria 6 and 7).

## Requirements

### Requirement 1: Cross-Platform Client and ESP32 Companion Installation and Update

**User Story:** As a user, I want Atom running on my Windows PC, my Mac, my iPhone, and my physical ESP32-S3 desk companion, so that my assistant is available across every screen and physically present on my desk.

#### Acceptance Criteria

1. THE Atom_Desktop SHALL install and run on Windows 11 version 22H2 and later on x64 and ARM64 processors
2. THE Atom_Desktop SHALL install and run on macOS 14.2 and later on Apple Silicon and Intel processors
3. THE Atom_Mobile SHALL install and run on iOS 17 and later
4. THE Atom_Companion SHALL run firmware built on `ESP-IDF` v6.x
5. THE Atom_Companion SHALL run on ESP32-S3 hardware equipped with at least 8 MB of PSRAM, at least 16 MB of flash, a portrait 368 by 448 colour AMOLED touchscreen display, an I2S digital microphone, and an audio chime output
6. IF an installation of the Atom_Desktop is attempted on an operating system version or processor architecture other than those stated in criteria 1 and 2, THEN THE Atom_Desktop SHALL stop the installation and display a message that states the supported operating system versions and processor architectures
7. WHEN a user launches an Atom_Client for the first time, THE Atom_Client SHALL display the sign-in screen within 5 seconds of launch
8. THE Atom_Client SHALL discover and pair an Atom_Companion over BLE through Companion_Pairing under Requirement 22
9. WHILE the Atom_Companion has no direct Atom_Service connection over Wi-Fi, including where `802.1X` authentication or client isolation blocks direct cloud access, THE Atom_Companion SHALL route synchronization, Nudge delivery, and its Companion_Action_Set requests to the Atom_Service, each request bearing its companion Device_Certificate, over the BLE link secured under Requirement 3 through the first reachable paired, signed-in Atom_Client in this bridge order: Atom_Desktops before the Atom_Mobile, then the lowest device identifier in ascending sort order, taking that route within 30 seconds of the direct connection dropping or failing, or of that Atom_Client becoming reachable over BLE, including the Atom_Mobile returning to the foreground
10. WHILE an Atom_Client is running and network connectivity is available, THE Atom_Client SHALL check for an available Atom_Client update and an available Atom_Companion firmware update at least once every 24 hours
11. WHEN an Atom_Client update or an Atom_Companion firmware update becomes available, THE Atom_Client SHALL display a notification that states the available version identifier within 60 seconds of detecting that update
12. WHEN the user explicitly confirms an available Atom_Desktop update, THE Atom_Desktop SHALL apply that update only after verifying both its `Ed25519` or `ECDSA P-256` signature under the Atom_Security_Profile and its platform code signature (Authenticode on Windows, Apple code signing and notarization on macOS), with neither verification accepted in place of the other
13. WHEN the user explicitly confirms an available Atom_Companion firmware update on an Atom_Client, THE Atom_Companion SHALL write that firmware image to its inactive OTA partition, once no hold under criterion 20 applies, while retaining the previously installed firmware image for the post-update rollback of Requirement 23
14. IF an Atom_Desktop update fails to install or fails either verification of criterion 12, THEN THE Atom_Desktop SHALL continue to run the previously installed version with the locally stored user content and settings unchanged
15. IF an Atom_Desktop update fails to install or fails either verification of criterion 12, THEN THE Atom_Desktop SHALL display within 10 seconds of the failure a message that states whether the installation, the Atom_Security_Profile signature verification, or the platform code signature verification failed
16. IF writing a confirmed firmware image to the inactive OTA partition does not complete within 30 minutes of the Atom_Companion receiving the confirmation, excluding time held under criterion 20, or that image fails the OTA manifest signature verification of Requirement 3 criterion 20, THEN THE Atom_Companion SHALL continue running the previously installed firmware image without activating the new image
17. IF an Atom_Companion firmware update fails under criterion 16, THEN THE Atom_Client SHALL display, within 60 seconds of the Atom_Companion reporting that failure, the reported failure reason stating whether the 30-minute limit elapsed or the signature verification failed
18. WHEN an Atom_Client update or an Atom_Companion firmware update completes, THE Atom_Client SHALL display the installed version identifier
19. IF the bridging Atom_Client stops relaying, including where its BLE link drops, it loses network connectivity, or iOS suspends the Atom_Mobile in the background, THEN THE Atom_Companion SHALL, within 60 seconds of that Atom_Client stopping, route through the first remaining reachable Atom_Client in the bridge order of criterion 9 or, where no other paired, signed-in Atom_Client is reachable, render the `Offline` Face_State under the precedence of Requirement 24
20. WHILE a meeting capture confirmed on the Atom_Companion is active, including while paused, THE Atom_Companion SHALL hold each firmware update that the user has confirmed, writing and activating no firmware image

### Requirement 2: Google Account Authorization and Granular Scope Control

**User Story:** As a user, I want to grant Atom access to my Google Workspace data one area at a time, so that I stay in control of what my assistant can read and send.

#### Acceptance Criteria

1. WHEN the user initiates Google authorization, THE Account_Manager SHALL request OAuth consent for the `Calendar`, `Mail`, and `Chat` Scope_Groups in a separate consent request per Scope_Group, each covering only the read permissions of that Scope_Group and none of the send permissions of criterion 5
2. WHILE a Scope_Group is ungranted or paused under criterion 10, THE Atom_Client SHALL make every feature that requires any permission in that Scope_Group non-interactive, performing no action when that feature is activated through pointer, touch, keyboard, or assistive technology input
3. WHILE a Scope_Group is ungranted or paused under criterion 10, THE Atom_Client SHALL display on every feature that requires that Scope_Group the name of that Scope_Group and exactly one cause: blocked by Google Workspace administrator policy where the most recent Google response to a consent request or credential request for that Scope_Group reported that block, awaiting re-authorization where that Scope_Group is otherwise paused, and not granted by the user in every other case
4. WHILE a Scope_Group is ungranted for any cause, including Google Workspace administrator policy, or is paused under criterion 10, THE Atom_Client SHALL keep every feature that requires no permission in that Scope_Group interactive
5. WHEN the user enables outbound sending for the `Mail` or `Chat` Scope_Group, THE Account_Manager SHALL request the Google send permission for that Scope_Group alone, in a consent request separate from the read permission grant for that Scope_Group, enabling outbound sending only once the user grants that send permission and leaving the read grant of that Scope_Group unchanged by the outcome of that request
6. IF the user declines a consent request for the read permissions of a Scope_Group, or Google reports that Google Workspace administrator policy blocks those read permissions, THEN THE Account_Manager SHALL record that Scope_Group as ungranted without changing the grant state of any other Scope_Group
7. WHEN the user revokes a Scope_Group, THE Account_Manager SHALL purge every Google OAuth token of that Scope_Group from the Token_Vault within 10 seconds of the revocation request, after which Atom makes no Google Workspace request under that Scope_Group until the user grants that Scope_Group again
8. WHEN the user revokes a Scope_Group, THE Account_Manager SHALL retain in the Token_Vault the Google OAuth tokens of every other granted Scope_Group, leaving the grant state of every other Scope_Group unchanged
9. IF Google rejects the stored Google credential of a Scope_Group, including on its expiry, THEN THE Account_Manager SHALL raise exactly one Nudge for that Scope_Group within 60 seconds of the first such rejection, and no further Nudge under this criterion until re-authorization for that Scope_Group completes, stating the cause as a Google Workspace administrator policy block where Google reports that block and as re-authorization required for every other rejection
10. IF Google rejects the stored Google credential of a Scope_Group, including on its expiry, THEN THE Account_Manager SHALL mark that Scope_Group as paused until re-authorization for that Scope_Group completes, pausing within 60 seconds of that rejection every feature that requires that Scope_Group and the processing of that Scope_Group by the Calendar_Agent, the Mail_Agent, the Chat_Agent, and the Nudge_Engine, while their processing of every other granted Scope_Group continues
11. WHEN re-authorization for a paused Scope_Group completes, with the Token_Vault holding a credential for that Scope_Group that Google accepts, THE Account_Manager SHALL, within 10 seconds of that completion, restore every feature and agent processing paused under criterion 10, release every item held under criterion 12 to processing under its own requirements, and close the Nudge raised for that Scope_Group under criterion 9
12. WHILE a Scope_Group is paused under criterion 10, THE Atom_Service SHALL hold every open Nudge, Review_Queue item, and queued Navigator_Job that requires that Scope_Group, retaining each with its content, recorded attributes, and any bound Approval, and sending, starting, closing, or discarding none of them except where the user edits, closes, or discards that item or Requirement 4 criterion 14 returns that Navigator_Job for re-approval
13. WHEN the user grants a consent request for a Scope_Group, THE Account_Manager SHALL place the resulting Google OAuth refresh token in the Token_Vault without any Atom_Client or Atom_Companion receiving or storing a Google OAuth token for that Scope_Group

### Requirement 3: Hardware-Backed and Zero-Knowledge Cryptographic Security

**User Story:** As a user handling confidential corporate and client material, I want substantial, modern hardware-backed encryption protecting my credentials, recordings, screenshots, and devices, so that sensitive data cannot be exposed even if a device is lost or cloud storage is breached.

#### Acceptance Criteria

1. THE Atom SHALL transmit data over IP networks between Atom_Clients, the Atom_Companion, and the Atom_Service only over `TLS 1.3` sessions that use the key exchange, cipher, and hash of the Atom_Security_Profile
2. THE Atom SHALL authenticate every IP network connection between an Atom_Client, the Atom_Companion, and the Atom_Service, including local-network connections, with mTLS using the Device_Certificate of each connecting device
3. IF the Atom_Client cannot establish a connection that meets criteria 1 and 2 of this requirement, THEN THE Atom_Client SHALL cancel the transmission and retain the untransmitted data on the device
4. IF a request reaches the Atom_Service without a Device_Certificate that chains to the certificate authority of the Atom_Service, is within its validity period, and has not been revoked, THEN THE Atom_Service SHALL deny that request without processing it and return an authentication error
5. THE Credential_Store SHALL hold the session credentials, the mTLS private key, and the Vault_Key of each Atom_Client only as a non-exportable key inside, or as data encrypted under a non-exportable key inside, the TPM 2.0 or the Secure Enclave of that device, so that a stored copy moved to any other device cannot be decrypted there (for example, Apple Keychain with Secure Enclave on macOS and iOS, or a TPM 2.0-bound key on Windows; Windows DPAPI protection without TPM 2.0 binding does not satisfy this criterion)
6. IF the TPM 2.0 or Secure Enclave on which criterion 5 relies is absent, disabled, or not responding when a credential write is requested on an Atom_Client, THEN THE Credential_Store SHALL reject the credential write without storing that credential in any other location and report an error identifying the unavailable keystore
7. THE Atom_Service SHALL hold the Google OAuth refresh tokens of every granted Scope_Group only in the Token_Vault
8. THE Atom_Service SHALL withhold every Google OAuth token from every Atom_Companion
9. THE Atom_Client SHALL withhold the Vault_Key from every Atom_Companion and from the Atom_Service, sending it to neither, whether in plaintext or in any form that the recipient can decrypt
10. THE Atom_Client SHALL encrypt every Vault_Artifact with a per-artifact `AES-256-GCM` key wrapped by the Vault_Key before writing that Vault_Artifact to local storage or uploading it to the Atom_Service for storage, the only exceptions being the Kiro_Workspace files of criterion 16 and the plaintext it supplies for one zero-retention request under criterion 13
11. THE Atom_Companion SHALL encrypt meeting audio with a per-artifact `AES-256-GCM` key wrapped by the Vault_Wrapping_Key before writing any of that audio to flash, writing that per-artifact key to flash only in wrapped form alongside that audio
12. THE Atom_Service SHALL store every Vault_Artifact at rest, including meeting audio, Transcripts, and Meeting_Notes that it receives or produces as plaintext under criterion 13, only as `AES-256-GCM` ciphertext whose per-artifact key is wrapped by the Vault_Key or the Vault_Wrapping_Key, wrapping each per-artifact key that it generates with the Vault_Wrapping_Key
13. THE Atom_Service SHALL read Vault_Artifact content, including live meeting audio not yet stored as a Vault_Artifact, only from plaintext that an Atom_Client supplies, or that the capturing Atom_Companion streams during a meeting capture, over an mTLS session meeting criteria 1 and 2 for one zero-retention request, holding that plaintext only in memory until criterion 14 zeroizes it
14. WHEN an in-memory processing step of the Atom_Service on plaintext user content for AI inference, transcription, or synchronization ends, whether completed, failed, or cancelled, THE Atom_Service SHALL zeroize the plaintext memory buffers of that step before releasing them
15. THE Atom_Service SHALL encrypt every other stored item of user content, including Review_Queue items, Nudge state, and Audit_Log entries, at rest with `AES-256-GCM`
16. WHERE the user authorizes materialization into the Kiro_Workspace under Requirement 21, THE Atom_Desktop SHALL write the approved Markdown and CSV artifacts of Requirement 21 as plaintext files protected by host full-disk encryption in place of Vault_Artifact encryption
17. THE Atom_Service SHALL restrict read access and write access to user content to the account that owns that content
18. IF a request for user content originates from an account that does not own that content, THEN THE Atom_Service SHALL deny the request and return an error indicating that the content is not accessible to the requesting account
19. THE Atom_Companion SHALL boot only firmware images that pass ESP32-S3 Secure Boot v2 verification against the key digests held in its eFuses
20. THE Atom_Companion SHALL activate a downloaded firmware image only after verifying the `Ed25519` or `ECDSA P-256` OTA manifest signature of that image under the Atom_Security_Profile
21. THE Atom_Companion SHALL encrypt its flash with eFuse-backed `XTS-AES-256` flash encryption, so that a read of the flash performed without the device-unique flash encryption key returns ciphertext for its private key, its Wi-Fi network credential, and its buffered meeting audio
22. THE Atom_Companion SHALL perform cryptographic operations through `PSA Crypto` on `Mbed TLS` 4.1 LTS or a later release
23. THE Atom_Companion SHALL hold in flash only its companion Device_Certificate and private key, its Wi-Fi network credential, the Vault_Wrapping_Key, the certificate authority of the Atom_Service, its companion settings, its firmware images, its firmware rollback counts and blocked firmware version records of Requirement 23 criteria 1 and 10, and vault-encrypted buffered meeting audio
24. THE Atom_Companion SHALL validate the Atom_Service certificate chain against the certificate authority held in its flash before transmitting data to the Atom_Service
25. IF validation of the Atom_Service certificate chain fails, THEN THE Atom_Companion SHALL cancel the transmission, buffer the untransmitted audio of any active meeting capture in flash under criterion 11, and render the `Error` Face_State
26. WHEN an Atom_Client pairs with an Atom_Companion over BLE, THE Atom_Client SHALL require BLE Secure Connections (LESC) pairing with Numeric Comparison or Out-of-Band confirmation
27. WHILE Companion_Pairing is in progress, THE Atom_Companion SHALL display the Numeric Comparison value on its touchscreen
28. THE Atom SHALL encrypt every application-layer BLE payload between an Atom_Client and the Atom_Companion with `AES-256-GCM`
29. WHERE the user enables private notification previews, THE Atom_Client SHALL limit each operating system notification preview, including lock-screen banners, to the Nudge type, omitting sender names, subjects, and message content
30. WHERE the user enables private notification previews, THE Atom_Companion SHALL limit each displayed Nudge header to the Nudge type and category badge, omitting sender names, subjects, and message content, in place of the header content of Requirement 19 criterion 9
31. WHEN 15 consecutive minutes pass in which an Atom_Client receives no keyboard, pointer, or touch input from the user, THE Atom_Client SHALL hide all displayed user content and require local biometric or operating system credential unlock (Windows Hello, Touch ID, or Face ID) before displaying user content again, applying this lock during an active meeting capture without pausing or ending that capture and with the recording indicator and the pause, resume, and stop controls of Requirement 5 criteria 7 and 8 operable without unlock
32. IF five consecutive local unlock attempts on an Atom_Client fail, the fifth within 10 minutes of the first, counting as an attempt each unlock prompt that the operating system reports as failed and not counting a prompt the user cancels, THEN THE Account_Manager SHALL wipe the session credentials from the Credential_Store of that Atom_Client within 10 seconds of the fifth failure, retaining the mTLS private key and the Vault_Key of that Atom_Client
33. IF the failed-unlock condition of criterion 32 occurs on an Atom_Client, THEN THE Account_Manager SHALL require a full Google OAuth re-authentication, in which the user completes Google sign-in interactively on that Atom_Client, before restoring access to user content
34. IF an Atom_Client runs on a device that has neither an enabled TPM 2.0 nor a Secure Enclave, including an Intel Mac without a Secure Enclave on which Requirement 1 criterion 2 permits the Atom_Desktop to install and run, THEN THE Account_Manager SHALL replace the sign-in action on the sign-in screen of that Atom_Client with a message stating that sign-in requires a device with a TPM 2.0 or a Secure Enclave, sending no Google OAuth request and writing no credential
35. IF every copy of the Vault_Key of an account has been wiped or lost, THEN THE Atom SHALL leave each Vault_Artifact whose per-artifact key is wrapped by that Vault_Key or its Vault_Wrapping_Key permanently unreadable, offering no recovery path through the Atom_Service, an Atom_Companion, Google OAuth re-authentication, or sign-in on a new Atom_Client

### Requirement 4: Autonomous UI Navigation Agent (UI_Navigator)

**User Story:** As a user, I want Atom to visually navigate and populate my company's timesheet and expense applications (such as Projector PSA) like a careful human assistant after I approve a draft, so that I need zero corporate IT API integrations or manual re-typing.

#### Acceptance Criteria

1. THE UI_Navigator SHALL inspect and operate target desktop applications, including the Projector PSA Windows desktop client, and target web applications through operating system accessibility automation trees combined with multimodal screen vision
2. THE UI_Navigator SHALL operate only on target applications and web origins listed in the Navigator_Allow_List and, from the moment such a target application opens an operating system file dialog for the receipt upload of the expense claim being entered until that dialog closes, on that one file dialog
3. WHILE the UI_Navigator is controlling mouse or keyboard input, IF the foreground application or web origin falls outside the Navigator_Allow_List and is neither the file dialog permitted under criterion 2 nor a corporate SSO or MFA prompt that the target application presents under criterion 16, THEN THE UI_Navigator SHALL halt that run with the reached application or web origin recorded as the halt reason
4. THE UI_Navigator SHALL capture screen-vision images from the target application window or the file dialog permitted under criterion 2 alone, and Verification_Snapshots and diagnostic screenshots from the target application window alone
5. THE UI_Navigator SHALL perform only the input actions required to read Resource_Bookings or to enter the approved content of the current Navigator_Job, selecting in the file dialog of criterion 2 no file other than the receipt file of the expense claim being entered, and treating text read from the screen as data
6. WHEN a new Timesheet_Period begins or the user requests a booking refresh, THE UI_Navigator SHALL open the resource scheduling view of the Timesheet_System (the Projector `Resourcing Dashboard`), query the user's resource record, and extract every active Resource_Booking with its Project Name, Project Code, Role, Booking Status, Leave/Holiday rows, weekly booked hours, and `Net Available Hours`
7. WHEN the UI_Navigator extracts a Project Code, THE UI_Navigator SHALL record that code as a string that preserves its leading zeros
8. WHEN the user grants Approval for a Timesheet_Draft, an Expense_Draft, or an Expense_Report on any Atom_Client, including the Atom_Mobile, THE Atom_Service SHALL queue exactly one Navigator_Job for the Designated_Workstation, except where Requirement 7 criterion 16 or Requirement 9 criterion 13 withholds that Navigator_Job
9. WHILE a Navigator_Job is queued and not held under criterion 12 or criterion 13, the Designated_Workstation is online and unlocked, and no other Navigator_Job is running, THE UI_Navigator SHALL start the earliest-queued such Navigator_Job automatically, beginning with the countdown of criterion 10, within 60 seconds of those conditions first holding together
10. WHEN the UI_Navigator is about to take mouse and keyboard control, THE Atom_Desktop SHALL display above every other window on every connected display a countdown of the length set under Requirement 18 criterion 11 (10 seconds by default) that offers a cancel action and a defer action or, where that criterion requires an explicit start, a countdown with no time limit that offers the start action of that criterion beside those two actions
11. WHEN the user selects the cancel action during the countdown, THE UI_Navigator SHALL return the item to the Review_Queue for re-approval without taking input control
12. WHEN the user selects the defer action during the countdown, THE UI_Navigator SHALL hold the Navigator_Job until the user-selected deferral interval of 15 minutes to 24 hours inclusive elapses or criterion 14 returns the item to the Review_Queue, whichever occurs first
13. WHILE the Atom_Desktop is sharing its screen or recording a meeting capture, THE UI_Navigator SHALL hold every queued or paused Navigator_Job without taking input control
14. IF a queued Navigator_Job has not started within 24 hours of being queued, or the closing date and time of the Timesheet_Period of a Timesheet_Draft passes while the Navigator_Job for that Timesheet_Draft is queued and not started, THEN THE Atom_Service SHALL return the item to the Review_Queue for re-approval with the expired job and the bound reached recorded as the reason, a Navigator_Job counting as started once the UI_Navigator first takes input control for it
15. IF the target application of a Navigator_Job is closed, THEN THE UI_Navigator SHALL launch that application
16. IF the target application prompts for corporate SSO or MFA authentication, the screen of the Designated_Workstation locks, or the active operating system user session switches away from the session running the UI_Navigator during a Navigator_Job, THEN THE UI_Navigator SHALL pause the Navigator_Job, release mouse and keyboard control, and generate no further input until criterion 18 resumes it
17. IF the target application prompts for corporate SSO or MFA authentication, THEN THE Nudge_Engine SHALL raise a Nudge asking the user to complete sign-in
18. WHEN the user confirms on the Atom_Desktop that sign-in to the target application is complete, or, for a Navigator_Job paused by a screen lock or a session switch, the user unlocks or returns to the operating system user session in which it paused, THE UI_Navigator SHALL resume the paused Navigator_Job through the countdown of criterion 10
19. THE UI_Navigator SHALL leave the entry of every corporate SSO password and MFA code to the user
20. THE UI_Navigator SHALL read no value from any password field or MFA code field (a field presented for entry of a password or a one-time authentication code), capture no screen-vision image, Verification_Snapshot, or diagnostic screenshot in which a character entered in such a field appears unmasked, and store no corporate SSO password and no MFA code
21. WHILE the UI_Navigator is controlling mouse or keyboard input, THE Atom_Desktop SHALL display an active-automation indicator that stays on top of every other window on every connected display
22. WHILE the UI_Navigator is controlling mouse or keyboard input, WHEN the user presses the `Escape` key on a physical keyboard, presses a button of a physical pointing device, or moves a physical pointing device by a net displacement of more than 5 logical pixels within any 500-millisecond interval, THE UI_Navigator SHALL release mouse and keyboard control within 200 milliseconds of that input, treating neither input that the UI_Navigator generates nor smaller physical pointer movement as a stop input
23. WHILE the UI_Navigator is controlling mouse or keyboard input, WHEN the user presses the Stop_Button or another cancel input of Requirement 19 on a paired Atom_Companion, THE UI_Navigator SHALL release mouse and keyboard control within 200 milliseconds of that physical press, whether or not the Atom_Desktop or the Atom_Companion holds an Atom_Service connection
24. WHEN the UI_Navigator releases control after a stop input of criterion 22 or criterion 23, THE UI_Navigator SHALL halt the Navigator_Job with stopped by the user recorded as the halt reason, generating no further input in the target application, so that every value entered before that stop input stays in place and no save control or submit control is activated after that stop input
25. WHEN the UI_Navigator enters a value into a field of the target application, THE UI_Navigator SHALL read back that field value before entering the next value and record a read-back mismatch unless the read-back value denotes the same text, number, date, or selection as the approved draft value, with text values, including Project Codes, matching only character for character
26. WHERE the Approval of a Navigator_Job specifies `Save as Draft` or no submission mode, THE UI_Navigator SHALL activate the save-as-draft control of the target application, which saves the record in its unsubmitted draft mode, as the only save or submit control it activates for that Navigator_Job
27. WHERE the Approval of a Navigator_Job specifies `Final Submit`, THE UI_Navigator SHALL activate the final submission control of the target application, which sends the record into the approval workflow of that application, only after every approved value of that Navigator_Job has been entered with a matching read-back under criterion 25
28. WHEN the UI_Navigator saves or submits a record, THE UI_Navigator SHALL capture a Verification_Snapshot of the target application window
29. IF a running Navigator_Job ends before the UI_Navigator records its completion under criterion 39 or its halt, as when the Atom_Desktop process exits or the Designated_Workstation shuts down during the run, THEN THE UI_Navigator SHALL mark that Navigator_Job as unconfirmed when the Atom_Desktop next starts
30. WHILE a Navigator_Job is marked unconfirmed, THE Atom_Desktop SHALL offer for that Navigator_Job a retry action, available until 3 retry attempts have ended, and a return action that returns the item to the Review_Queue for re-approval
31. WHEN the UI_Navigator starts a retry of an unconfirmed Navigator_Job, or starts a Navigator_Job for an item whose earlier Navigator_Job ended unconfirmed or halted after entering one or more values, THE UI_Navigator SHALL inspect the existing rows of the target application for entries of each approved Timecard_Line or expense claim of that Navigator_Job before entering any value
32. IF the inspection of criterion 31 finds an existing row that equals an approved Timecard_Line on project code, date, Task or Leave code, and hours, or equals an approved expense claim on merchant name normalized as in Requirement 9 criterion 10, transaction date, amount, and currency, and that also equals that Timecard_Line or expense claim in every other approved field, THEN THE UI_Navigator SHALL leave that row unchanged and enter no duplicate Timecard_Line or expense claim for it
33. WHEN a Navigator_Job completes, THE Audit_Log SHALL hold exactly one completion entry for each approved item of that Navigator_Job regardless of the number of attempts
34. IF the UI_Navigator encounters a validation warning, a read-back mismatch under criterion 25, a modal dialog that is none of the file dialog of criterion 2, the SSO or MFA prompt of criterion 16, and a confirmation dialog opened by the control activated under criterion 26 or criterion 27, or, for a Navigator_Job under criterion 26, a target screen that offers no save-as-draft control, THEN THE UI_Navigator SHALL halt the Navigator_Job, activating no save control and no submit control after that encounter
35. WHEN the UI_Navigator halts a Navigator_Job, THE UI_Navigator SHALL capture a diagnostic screenshot of the target application window
36. WHEN the UI_Navigator halts a Navigator_Job, THE UI_Navigator SHALL return the item to the Review_Queue for re-approval with its approved content unchanged, the halt reason, the diagnostic screenshot, and, for each approved Timecard_Line or expense claim, whether the UI_Navigator had not entered it, had entered it without activating a save or submit control, or had activated a save or submit control for it
37. WHERE the user disables the UI_Navigator or no Designated_Workstation is available, THE Atom_Client SHALL provide a structured Quick-Copy view and a CSV export of every approved item that holds no completed entry in its target system
38. IF the inspection of criterion 31 finds an existing row that is no match under criterion 32 for any approved Timecard_Line or expense claim of that Navigator_Job but equals one of them on project code, date, and Task or Leave code, or on normalized merchant name and transaction date, THEN THE UI_Navigator SHALL halt the Navigator_Job before entering any value, leaving that row unchanged, with that row and each field in which it differs recorded as the halt reason
39. THE UI_Navigator SHALL record a Navigator_Job as completed, and its approved Timecard_Lines or expense claims as holding a completed entry in their target system, only after Verification_Snapshots captured for that Navigator_Job show every one of those Timecard_Lines or expense claims with its approved values

### Requirement 5: Dual-Mode Meeting Capture and Transcription

**User Story:** As a user, I want Atom to transcribe both my headset-based online calls and my in-person meetings—with one-touch control from my desktop, phone, or ESP32 companion—so that I stay present in every conversation.

#### Acceptance Criteria

1. WHEN the user starts a meeting capture on an Atom_Client, THE Atom_Client SHALL require Approval of the recording-consent notice on that same Atom_Client before recording any audio for that meeting capture
2. IF the user declines or dismisses the recording-consent notice, THEN THE Atom_Client SHALL cancel the meeting capture without recording any audio
3. WHEN the user grants Approval of the recording-consent notice, THE Transcription_Engine SHALL record the meeting audio at a sample rate of 16 kHz or above, recording no audio while that meeting capture is paused, and end that meeting capture at the first of: the user stopping it; its elapsed capture time, excluding paused intervals, reaching the maximum capture duration of 4 hours; or, in a standalone meeting capture on the Atom_Companion, the vault-encrypted on-board flash buffer, which holds at least 90 minutes of compressed 16 kHz mono audio, filling with audio not yet received by the Atom_Service
4. WHEN the user records an online call on the Atom_Desktop, THE Transcription_Engine SHALL capture local microphone input and system loopback audio as two separate channels (through CoreAudio process taps or ScreenCaptureKit on macOS and WASAPI loopback on Windows)
5. WHEN the user records a meeting on the Atom_Mobile, THE Transcription_Engine SHALL capture in-person room audio through the device microphone
6. WHILE the Atom_Mobile screen is locked during an active meeting capture that is not paused, THE Transcription_Engine SHALL continue recording audio
7. WHILE a meeting capture is active, THE Atom_Client SHALL display on every screen of the capturing Atom_Client a recording indicator that shows whether that capture is recording or paused and shows its elapsed capture time, excluding paused intervals, updated at least once every 5 seconds
8. WHILE a meeting capture is active, THE Atom_Client SHALL offer a pause control, a resume control, and a stop control for that meeting capture
9. WHEN a meeting capture starts, THE Transcription_Engine SHALL seed its custom vocabulary for that capture with at most 500 entries of at most 100 characters each, taken only from the Client_Manifest `client_name`, `sponsor` and `main_contact` names, and `client_keywords`, and the Project_Manifest `engagement_name`, `tdm` and `dev_lead` names, and `calendar_keywords`, of every client not archived through `Archive Client`, with name entries taking precedence over keyword entries when those sources hold more than 500 entries
10. THE Transcription_Engine SHALL record on every Transcript segment a start timestamp expressed as an elapsed offset from the start of the recording, excluding paused intervals, at a resolution of 1 second or finer
11. WHERE the user enables speaker labels, THE Transcription_Engine SHALL attribute every Transcript segment to exactly one speaker label, using an unidentified-speaker label where the speaker of a segment cannot be determined
12. WHILE network connectivity is available, WHEN a meeting capture ends, THE Transcription_Engine SHALL deliver the Transcript within 5 minutes for each complete or partial 60 minutes of recorded audio
13. THE Transcription_Engine SHALL produce a word error rate of 10 percent or lower, computed ignoring case and punctuation against a human-verified reference transcript, over a reference sample of at least 60 minutes of British English speech recorded at a sample rate of 16 kHz or above with a signal-to-noise ratio of 15 dB or higher; compressed room audio from the single I2S digital microphone of the Atom_Companion falls outside these reference conditions, so this target does not apply to it
14. IF the audio input becomes unavailable for more than 10 seconds during a meeting capture, or the flash buffer fills during a standalone meeting capture on the Atom_Companion, THEN THE Transcription_Engine SHALL retain all audio recorded before that event
15. IF the audio input becomes unavailable for more than 10 seconds during a meeting capture, THEN THE Atom_Client SHALL display an audio-input-lost alert
16. IF the audio input becomes unavailable for more than 10 seconds during a meeting capture, THEN THE Atom_Companion SHALL display an audio-input-lost alert
17. WHEN the user resumes or stops a paused meeting capture, or the audio input recovers after an interruption of more than 10 seconds, THE Transcription_Engine SHALL record on the Transcript, at the offset where that pause or interruption began, a marker that identifies it as a pause or an interruption and states its duration in whole seconds
18. IF the audio input has not recovered when the meeting capture ends, THEN THE Transcription_Engine SHALL mark the resulting Transcript as partial
19. IF the Transcription_Engine cannot produce a Transcript from the recorded audio of a meeting capture, THEN THE Transcription_Engine SHALL retain that recorded audio for the Meeting audio retention period
20. IF the Transcription_Engine cannot produce a Transcript from the recorded audio of a meeting capture, THEN THE Atom_Client SHALL display a transcription failure indication on that meeting capture
21. IF the user starts a meeting capture on an Atom_Client, or confirms on the Atom_Companion a meeting capture that records on an Atom_Desktop, while the Atom_Client that would record it has not been granted the microphone permission of its host operating system or, on an Atom_Desktop, the macOS or Windows system-audio capture permission that criterion 4 requires, THEN THE Atom_Client SHALL cancel that meeting capture without recording any audio and display, within 2 seconds of that input, a message naming each permission not granted
22. IF the flash buffer fills during a standalone meeting capture on the Atom_Companion, THEN THE Atom SHALL display an alert stating that the capture ended because the flash buffer filled, on the Atom_Companion within 2 seconds of the buffer filling and until the user dismisses it, and on every signed-in Atom_Client within 15 seconds of that Atom_Client and the Atom_Companion both having an Atom_Service connection

### Requirement 6: Structured Meeting Notes and Action Items

**User Story:** As a user, I want every transcript turned into a concise note with timestamped decisions and action items, so that I can act on a 60-minute meeting in two minutes.

#### Acceptance Criteria

1. WHEN the Transcription_Engine delivers a Transcript, THE Note_Generator SHALL produce within 5 minutes of that delivery a Meeting_Note containing an executive summary of no more than 200 words counted as whitespace-separated tokens, a decision list, and an action item list, with each list empty where the Transcript states no corresponding entry
2. WHEN the Note_Generator produces a Meeting_Note, THE Note_Generator SHALL record on that Meeting_Note the `client_slug` and the `projector_code` that Project_Mapping matches to the source meeting, marking each of these two values as unmatched where Project_Mapping matches no single value for it
3. WHEN the Note_Generator produces a Meeting_Note, THE Note_Generator SHALL place that Meeting_Note in the Review_Queue with no Approval recorded against it
4. THE Note_Generator SHALL record on every decision entry and every action item entry of a produced Meeting_Note a Transcript start timestamp that resolves to a segment of the source Transcript by equalling the start timestamp of that segment
5. WHEN the user selects the Transcript citation of a decision or action item, THE Atom_Client SHALL display the source Transcript scrolled so that the first segment whose start timestamp equals the cited timestamp lies within the visible area
6. WHEN the Note_Generator produces an action item that names the user as its owner, THE Note_Generator SHALL propose as its due date the earliest calendar date that the Transcript states for that action item, resolving each relative expression such as `next Friday` against the meeting date in the user's home time zone and never against the date of generation, with a weekday name resolving to the first date after the meeting date that falls on that weekday
7. IF an action item names the user as its owner and the Transcript states for that action item either no date expression or only date expressions that each resolve to more than one calendar date under criterion 6, such as `in a couple of weeks`, THEN THE Note_Generator SHALL leave the due date of that action item unset and flag it as requiring user confirmation
8. IF the source Transcript is marked partial, THEN THE Note_Generator SHALL mark the produced Meeting_Note as derived from a partial Transcript
9. WHEN a Meeting_Note is serialized, THE Note_Serializer SHALL produce Markdown opening with YAML frontmatter that holds exactly four keys, one per line in this order: `client_slug` as a string, `projector_code` as a quoted string, `meeting_date` as an unquoted ISO 8601 calendar date in `YYYY-MM-DD` form giving the date, in the home time zone configured under Requirement 20, on which the source meeting capture started, and `calendar_event_id` as a string, emitting every string value quoted and emitting the empty string `""` for each value marked unmatched and for `calendar_event_id` where no Google Calendar event is linked
10. WHEN a Meeting_Note is serialized, THE Note_Serializer SHALL represent in the Markdown body the executive summary, the partial-source indicator where criterion 8 marks the Meeting_Note, every decision entry with its text and Transcript timestamp, every action item entry with its text, Transcript timestamp, owner, and either its due date or its unset due date with the requiring-confirmation flag, every empty list as an empty list, and the free-text element, writing each Transcript timestamp at the full resolution recorded on its entry
11. WHEN the Note_Serializer parses Markdown that the Note_Serializer produced from any Meeting_Note, including one whose text holds Markdown syntax, YAML syntax, or line breaks, THE Note_Serializer SHALL produce a Meeting_Note equal to that Meeting_Note, with identical frontmatter values, each `projector_code` an identical string including its leading zeros, identical element content, and identical entries with identical fields in identical order, adding no entry and omitting no entry
12. WHEN the Note_Serializer serializes a Meeting_Note obtained by parsing Markdown that the Note_Serializer produced, THE Note_Serializer SHALL produce Markdown character-identical to the parsed Markdown
13. WHEN the Note_Serializer parses user-edited Markdown whose YAML frontmatter conforms to the Meeting_Note frontmatter schema, THE Note_Serializer SHALL lose no character of body content other than the section and entry markup that the Note_Serializer emits, holding the text of each body part that maps to a Meeting_Note element verbatim in that element and every body part that maps to no Meeting_Note element verbatim in the free-text element in its order of appearance in the body
14. WHEN the Note_Serializer parses user-edited Markdown whose YAML frontmatter conforms to the Meeting_Note frontmatter schema, whatever the body edits, THE Note_Serializer SHALL produce a Meeting_Note that serializing and then parsing again leaves equal, as defined in criterion 11, to the Meeting_Note first produced
15. IF the YAML frontmatter of Markdown input does not conform to the Meeting_Note frontmatter schema, which requires the four keys of criterion 9 once each, one per line, in the order and value type that criterion 9 gives them, with no other line between the frontmatter delimiters, so that an unquoted `projector_code` such as `00001234` does not conform, THEN THE Note_Serializer SHALL reject the input without producing a Meeting_Note and without modifying the input, returning an error that identifies the 1-based line number, counted from the first line of the input, of the first non-conforming line and the key or frontmatter delimiter expected at that line
16. WHEN the Note_Generator produces a Meeting_Note whose source meeting capture overlaps by more than 0 seconds, between capture start and capture end, one or more Google Calendar event occurrences that are not all-day events, not cancelled, and not declined by the user, THE Atom_Service SHALL link that Meeting_Note to the occurrence of greatest overlap, a tie going to the earlier start time and then to the event ID that sorts first in character order, by recording the event ID of that occurrence in `calendar_event_id`
17. THE Atom_Service SHALL link a Meeting_Note to a Google Calendar event without modifying that event
18. WHEN the user grants Approval for a Meeting_Note linked to a Google Calendar event, THE Atom_Client SHALL offer, for each of the `Mail` and `Chat` Scope_Groups that is granted, a one-click action that places in the Review_Queue, with no Approval recorded against it, a follow-up summary draft, as an email for `Mail` or a Google Chat message for `Chat`, holding the executive summary, the decisions, and the action items of the approved Meeting_Note
19. IF a send request names a Draft_Version of a follow-up summary draft to which no Approval is bound under Requirement 11, THEN THE Atom_Service SHALL block that send request and leave the draft unsent in the Review_Queue

### Requirement 7: Schedule-Aware Timesheet Drafting and Submission

**User Story:** As a consultant, I want my weekly timesheet accurately drafted from my Projector resource bookings, calendar meetings, and notes, so that Friday timesheets take under two minutes instead of half an hour.

#### Acceptance Criteria

1. WHEN a Timesheet_Period ends or the user requests a Timesheet_Draft for a Timesheet_Period, THE Timesheet_Assistant SHALL, within 15 minutes, produce the single Timesheet_Draft covering that Timesheet_Period, or update that Timesheet_Draft where it already exists and has never held an Approval
2. THE Timesheet_Assistant SHALL reconcile each Timesheet_Draft against the configured Working_Hours under criterion 12, the Project_Manifest defaults under criterion 5, and the extracted Resource_Bookings of that Timesheet_Period by flagging each booked project code whose total rounded Timecard_Line hours, calendar-derived hours included, exceed the booked hours of its Resource_Bookings, stating the excess in minutes and reducing no Timecard_Line hours to fit the booking
3. THE Timesheet_Assistant SHALL derive each Timecard_Line from Resource_Bookings, Google Calendar events the user organized or accepted, approved Meeting_Notes, and user-entered adjustments
4. THE Timesheet_Assistant SHALL round the hours of each Timecard_Line once, from the sum of its unrounded minutes, to the nearest multiple of the configured increment (0.25, 0.5, 0.75, or 1.0 hours; 0.25 hours until the user sets a different value), rounding a value exactly halfway between two multiples up, and state each day total as the sum of that day's rounded Timecard_Line hours
5. THE Timesheet_Assistant SHALL populate each Timecard_Line with a zero-padded `projector_code` string, the `default_role`, a Task or Leave code, the `default_work_location`, a narrative summary of that day's work, and a value for every UDF that the Timesheet_System requires for that Timecard_Line, taking each UDF value from the user's entry on that Timecard_Line, otherwise from the Project_Manifest default for that UDF, otherwise from the matched Resource_Booking, and marking as missing each required UDF that none of these sources supplies
6. IF a Google Calendar event within the Timesheet_Period was declined by the user, was cancelled, or is an all-day event, THEN THE Timesheet_Assistant SHALL derive no Timecard_Line hours from that event
7. IF two or more attended Google Calendar events (organized or accepted by the user and not excluded by criterion 6) overlap in time within the Timesheet_Period, THEN THE Timesheet_Assistant SHALL flag in the Timesheet_Draft each interval during which the same two or more of those events are in progress, apply to that interval by default a proportional split that gives each of those events an equal whole-minute share, assigning remainder minutes one each in ascending order of event start time and then event identifier so that the shares sum to the interval length, and offer a user-choice option that attributes the whole interval to the one event the user selects
8. THE Timesheet_Assistant SHALL attribute each minute of calendar time in a Timesheet_Period, including each minute of an interval divided under criterion 7, to no more than one Timecard_Line
9. THE Timesheet_Assistant SHALL record on every Timecard_Line the source type and the identifier of each Resource_Booking, Google Calendar event, approved Meeting_Note, or user-entered adjustment from which that Timecard_Line derives
10. IF Project_Mapping and the Resource_Bookings match no project code, or more than one project code, for a Timecard_Line, THEN THE Timesheet_Assistant SHALL mark that Timecard_Line as `Unassigned`
11. WHILE a Timesheet_Draft holds an `Unassigned` Timecard_Line, THE Atom_Client SHALL display the `Net Available Hours` extracted for that Timesheet_Period and, for each booked project code, its booked hours minus its total rounded Timecard_Line hours in that Timesheet_Draft
12. IF the day total of a configured working day, being the sum of that day's rounded Timecard_Line hours including booked Leave and public holidays, differs from the daily target hours of the Working_Hours by more than 30 minutes, THEN THE Timesheet_Assistant SHALL flag that day in the Timesheet_Draft with the difference in minutes, calculated as the day total minus the daily target
13. WHILE a Timesheet_Draft is not discarded and one or more of its Timecard_Lines holds no entry in the Timesheet_System confirmed by a Verification_Snapshot, THE Timesheet_Assistant SHALL keep that Timesheet_Draft in the Review_Queue
14. WHILE a Timesheet_Draft remains unapproved, WHEN the closing date and time of its Timesheet_Period falls within 24 hours, THE Nudge_Engine SHALL raise exactly one Nudge marked high priority for that Timesheet_Draft within 5 minutes of the later of that closing date and time entering the 24-hour window and the production of that Timesheet_Draft
15. WHEN the user grants Approval for a Timesheet_Draft that holds no `Unassigned` Timecard_Line and no Timecard_Line with a UDF marked missing under criterion 5, THE Timesheet_Assistant SHALL dispatch its approved Timecard_Lines to the UI_Navigator as one Navigator_Job carrying the `Save as Draft` or `Final Submit` mode selected in that Approval
16. IF the user selects the approve action for a Timesheet_Draft that holds one or more `Unassigned` Timecard_Lines or one or more Timecard_Lines with a UDF marked missing under criterion 5, THEN THE Timesheet_Assistant SHALL reject that Approval and withhold dispatch of that Timesheet_Draft, identifying each such Timecard_Line in the Review_Queue
17. WHEN the Atom_Desktop writes the `Time/` timesheet files of a Timesheet_Draft upon its Approval under Requirement 21 criterion 33, THE Atom_Desktop SHALL record in both files the entry status `Entered` on each Timecard_Line that a Verification_Snapshot has already confirmed and `Pending Entry` on every other Timecard_Line
18. WHEN the Navigator_Job of an approved Timesheet_Draft completes, halts, is marked unconfirmed, is cancelled during its countdown, or expires unstarted, THE Atom_Desktop SHALL, within 60 seconds of receiving that outcome, set the entry status in both `Time/` timesheet files to `Entered` on each Timecard_Line that a Verification_Snapshot confirms and, on each other Timecard_Line, to `Unconfirmed` where the Navigator_Job is marked unconfirmed or otherwise to `Entry Failed` with the halt reason, the cancellation, or the expiry recorded as its cause, removing no Timecard_Line from either file

### Requirement 8: Context-Rich Calendar Reminders

**User Story:** As a user, I want Atom to remind me of upcoming meetings alongside the agenda and our last meeting's notes, so that I arrive on time and prepared.

#### Acceptance Criteria

1. WHEN the start of a not-yet-started Google Calendar event occurrence that criterion 3 does not exclude comes within the configured Lead_Time, THE Nudge_Engine SHALL raise exactly one lead-time Urgent_Nudge for that occurrence, for delivery to every signed-in Atom_Client and the paired Atom_Companion, within 60 seconds of that start coming within the Lead_Time through the passage of time or, where a change saved in Google Calendar or a change to the Lead_Time brought that start within the Lead_Time, within 2 minutes of that change, raising one lead-time Urgent_Nudge for each occurrence of a recurring event and none for the series as a whole
2. THE Atom_Client SHALL allow the user to set the Lead_Time to any whole number of minutes from 5 to 120, defaulting to 10 minutes
3. IF a Google Calendar event occurrence is an all-day event, is an out-of-office, focus-time, or working-location entry, is marked to show the user as free, has been declined by the user, has been cancelled or deleted, or lies on a calendar other than the user's primary Google Calendar, THEN THE Nudge_Engine SHALL raise no lead-time Urgent_Nudge for that occurrence
4. WHERE the user enables meeting preparation, WHEN the Nudge_Engine raises a Nudge for a Google Calendar event occurrence, THE Nudge_Engine SHALL include in that Nudge the event description or agenda, the video join link, the client and project that Project_Mapping matches to the event, and the approved Meeting_Note whose meeting capture started latest among those linked to that event or to an earlier occurrence of that event, showing an unavailable indication for each of these elements that does not exist
5. WHILE the user has given no response to an invitation to a Google Calendar event occurrence, WHEN the start of that occurrence comes within the next 24 hours, THE Nudge_Engine SHALL raise exactly one RSVP Nudge for that occurrence within 5 minutes of that start coming within 24 hours or, for an invitation that reaches the user's Google Calendar less than 24 hours before that start, within 5 minutes of its arrival, raising one RSVP Nudge for each occurrence of a recurring event and none for the series as a whole
6. WHEN the Nudge_Engine raises an RSVP Nudge, THE Nudge_Engine SHALL include in that Nudge every other occurrence on the user's primary Google Calendar that is marked to show the user as busy, that the user has not declined, and that overlaps the invited occurrence, ends 30 minutes or less before the invited occurrence starts, or starts 30 minutes or less after the invited occurrence ends
7. WHEN a change saved in Google Calendar moves the start of a Google Calendar event occurrence to a different moment, including a time zone change that alters that moment, THE Nudge_Engine SHALL close, without any later raise or delivery, each open, snoozed, or withheld lead-time Urgent_Nudge for that occurrence whose new start is more than the configured Lead_Time away and each such RSVP Nudge whose new start is more than 24 hours away, update each remaining such Nudge to state the new start time and, for an RSVP Nudge, the events that criterion 6 selects for that new start, and apply these closures and updates on every signed-in Atom_Client and the paired Atom_Companion within 2 minutes of that change or, for a device offline at that moment, within 2 minutes of that device reconnecting
8. WHEN a Google Calendar event occurrence is cancelled or deleted, or the user declines that occurrence, THE Nudge_Engine SHALL close every open, snoozed, or withheld Nudge for that occurrence without any later raise or delivery of it, clearing each from every signed-in Atom_Client and the paired Atom_Companion within 2 minutes of that change being saved in Google Calendar or, for a device offline at that moment, within 2 minutes of that device reconnecting
9. IF the Calendar_Agent has completed no successful refresh of Google Calendar data for more than 60 minutes, THEN THE Atom_Client SHALL display, wherever it shows calendar data, a stale-data indicator stating the age of that data in whole minutes until the Calendar_Agent completes a successful refresh
10. WHEN the user accepts or tentatively accepts an invited Google Calendar event occurrence, THE Nudge_Engine SHALL close the RSVP Nudge for that occurrence without any later raise or delivery of it, clearing it from every signed-in Atom_Client and the paired Atom_Companion within 2 minutes of that response being saved in Google Calendar or, for a device offline at that moment, within 2 minutes of that device reconnecting

### Requirement 9: Expense Capture, Report Grouping, and UI Submission

**User Story:** As a user, I want Atom to turn paper receipt photos and email PDF receipts into complete, categorized expense reports ready for Projector or our expense portal, so claiming expenses takes seconds.

#### Acceptance Criteria

1. WHEN the user supplies a receipt of 10 megabytes or less, by capturing or uploading a JPEG, PNG, or HEIC image or by forwarding a PDF e-receipt, THE Receipt_Extractor SHALL, within 30 seconds, extract the merchant, the transaction date, the total amount, the currency, the itemized tax or VAT amount, and an expense category chosen from the closed list of expense categories that the configured Expense_System accepts, recording no expense category where none of that closed list applies
2. IF the user supplies a receipt in a format other than JPEG, PNG, HEIC, or PDF, or larger than 10 megabytes, THEN THE Receipt_Extractor SHALL reject the receipt, create no Expense_Draft from it, and return an error indicating the supported formats (JPEG, PNG, HEIC, PDF) and the 10-megabyte size limit
3. WHEN the Receipt_Extractor processes a receipt, THE Receipt_Extractor SHALL record a confidence value between 0.0 and 1.0 inclusive for every extracted field, recording 0.0 for any field it does not extract
4. IF the confidence value of a field of an Expense_Draft is below 0.8, or the expense category of an Expense_Draft holds no value, THEN THE Expense_Assistant SHALL mark that field for mandatory user confirmation
5. WHEN an Expense_Draft holds a value for the merchant, the transaction date, the total amount, and the currency, THE Expense_Assistant SHALL place the Expense_Draft in the Review_Queue
6. IF the merchant, the transaction date, the total amount, or the currency of an Expense_Draft holds no value, THEN THE Expense_Assistant SHALL place the Expense_Draft in the Review_Queue marked as incomplete
7. IF the extracted currency differs from the Claim_Currency, THEN THE Expense_Assistant SHALL record on the Expense_Draft the total amount converted to the Claim_Currency at the exchange rate for the transaction date
8. IF a Google Calendar event or an approved Meeting_Note starts within 4 hours of the extracted transaction time, falls on the extracted transaction date where no transaction time is extracted, or a Resource_Booking covers the extracted transaction date, THEN THE Expense_Assistant SHALL propose on the Expense_Draft the `projector_code`, the billable-to-client flag, the reimbursable or corporate-card flag, a business justification, and the attendees drawn from that coinciding signal
9. WHEN more than one signal coincides with a receipt under criterion 8, THE Expense_Assistant SHALL draw the proposal from the coinciding event or Meeting_Note whose location matches the extracted merchant location, then from the one closest in time to the transaction, then from the coinciding Resource_Booking
10. IF an Expense_Draft matches another Expense_Draft held in the Review_Queue, or an expense claim submitted to the Expense_System in the 90 days before the Expense_Draft enters the Review_Queue, on normalized merchant name, on transaction date, and on total amount in the same currency, THEN THE Expense_Assistant SHALL flag the Expense_Draft as a suspected duplicate, where the normalized merchant name is the merchant name converted to a single letter case, stripped of punctuation, reduced to single spaces between words, and stripped of legal-entity suffixes, and two normalized merchant names match when they are identical or differ by no more than 2 single-character insertions, deletions, or substitutions
11. THE Expense_Assistant SHALL allow the user to group pending and approved Expense_Drafts into an Expense_Report that mirrors the report structure of the Expense_System, with each Expense_Draft belonging to at most one Expense_Report, and SHALL treat an Approval granted for an Expense_Report as an Approval of each Expense_Draft it contains
12. WHEN the user grants Approval for an Expense_Draft that has no field marked for user confirmation, or for an Expense_Report, THE Expense_Assistant SHALL queue one Navigator_Job that, for that Expense_Draft or for each Expense_Draft of that Expense_Report that has no field marked for user confirmation, enters the claim fields and uploads the receipt file into the Expense_System
13. IF the user grants Approval for an Expense_Draft that holds a field marked for user confirmation, THEN THE Expense_Assistant SHALL withhold the Navigator_Job for that Expense_Draft
14. WHILE the `Mail` Scope_Group is granted, WHEN the Mail_Agent detects in the user's Gmail a not-yet-processed email that carries a PDF attachment of 10 megabytes or less and from which the Receipt_Extractor extracts a merchant, a transaction date, and a total amount, THE Mail_Agent SHALL place the resulting Expense_Draft in the Review_Queue, entering nothing into the Expense_System
15. WHEN the Atom_Desktop writes the `Expenses/` report file and the receipt copy of an Expense_Draft upon its Approval under Requirement 21 criterion 34, THE Atom_Desktop SHALL record in that report file the entry status `Entered` for each Expense_Draft that a Verification_Snapshot has already confirmed and `Pending Entry` for every other Expense_Draft, and SHALL, within 60 seconds of the Navigator_Job of that Expense_Draft completing, halting, being marked unconfirmed, being cancelled during its countdown, or expiring unstarted, set that status to `Entered` for each Expense_Draft a Verification_Snapshot confirms, to `Unconfirmed` where the Navigator_Job is marked unconfirmed, or otherwise to `Entry Failed` with the cause recorded, removing no Expense_Draft from the file

### Requirement 10: Working-Hours Email and Chat Triage Nudges

**User Story:** As a user, I want a smart prod when an important direct email or Google Chat message is genuinely waiting on me, so nothing slips through the cracks.

#### Acceptance Criteria

1. WHEN the configured email response window elapses for an email thread in which an incoming message not excluded under criterion 3 lists the user as a To recipient and no reply by the user (any message sent from the user's account other than one carrying an `Auto-Submitted` header with a value other than `no`) follows that message, counting that window in Working_Hours from the arrival of the most recent incoming message of that thread not excluded under criterion 3, in the home time zone configured under Requirement 20 and with every public holiday in the regional public holiday calendar configured under Requirement 20 counted as non-working time, THE Nudge_Engine SHALL raise exactly one Nudge for that email thread within 5 minutes of that window elapsing, raising no further Nudge for that thread while a Nudge for it is open, snoozed, or withheld
2. WHEN the configured chat response window elapses for a one-to-one Google Chat direct message to the user or an `@mention` of the user, not excluded under criterion 3, that no reply by the user in its conversation follows, counting that window in Working_Hours as in criterion 1 from the arrival of that message, THE Nudge_Engine SHALL raise exactly one Nudge for that conversation, being that direct message conversation or the space or group chat holding that `@mention`, within 5 minutes of that window elapsing, raising no further Nudge for that conversation while a Nudge for it is open, snoozed, or withheld
3. IF an incoming email carries a mailing-list or bulk marker (a `List-Id` or `List-Unsubscribe` header, or a `Precedence` header of `bulk`, `list`, or `junk`), an automated-sender marker (an `Auto-Submitted` header with a value other than `no`), or calendar invitation content (a `text/calendar` part or an `.ics` attachment), is sent from a Google Calendar notification address, or directs replies to a no-reply address (a `Reply-To` address or, where it has none, a `From` address whose local part contains `noreply` or `donotreply` once letter case and the characters `.`, `-`, and `_` are disregarded), or an incoming Google Chat message is posted by a Google Chat app or incoming webhook rather than by a person or mentions the user only through `@all`, THEN THE Nudge_Engine SHALL treat that message as excluded, raising no Nudge for it
4. WHERE the user enables Nudges for copied email, which stay disabled until the user enables them, THE Nudge_Engine SHALL raise Nudges for an incoming email that lists the user as a Cc recipient and not as a To recipient on the same terms as an email that lists the user as a To recipient
5. THE Atom_Client SHALL allow the user to mark any sender email address as high priority or low priority or clear that mark, and to set the email response window and the chat response window to any whole number of Working_Hours from 1 to 120, defaulting to 24 Working_Hours for email and 4 Working_Hours for chat, rejecting any other value while keeping the previous value, with each changed value applying to every response window not yet elapsed
6. WHEN the Nudge_Engine raises a Nudge under criterion 1, 2, or 4 (a communication Nudge) one of whose pending messages, being the incoming messages, not excluded under criterion 3 and, in a space or group chat, mentioning the user, that arrived in its thread or conversation after the most recent reply by the user there, was sent from an email address equal, compared case-insensitively, to the email address of the `sponsor` or `main_contact` in the Client_Manifest, or of the `tdm` or `dev_lead` in any Project_Manifest, of a client not archived through `Archive Client`, THE Nudge_Engine SHALL record that Nudge as VIP
7. WHEN the Nudge_Engine raises a communication Nudge, THE Nudge_Engine SHALL record on that Nudge, from AI analysis of its pending messages alone, the earliest explicit reply deadline they state and whether any of them asks the user a direct question, resolving each relative deadline against the arrival time of its message and taking each date-only deadline as the end of that date, both in the home time zone configured under Requirement 20, recording no deadline where that analysis detects none and no direct question where it detects none, recording neither where that analysis fails or has not completed when that Nudge is raised, taking no other recorded attribute from that analysis, and recomputing neither value while that Nudge exists, including when it is raised again after a snooze or a further message arrives in its thread or conversation
8. THE Nudge_Engine SHALL order open Nudges by Nudge_Rank, comparing in sequence: Urgent_Nudges before Nudges marked high priority before all other Nudges; then VIP Nudges before other Nudges; then Nudges recording a high-priority sender mark before Nudges recording no sender mark before Nudges recording a low-priority sender mark; then the earliest recorded deadline first, with Nudges recording no deadline after Nudges recording one; then Nudges recording a direct question before Nudges recording none; then the earliest reference time first, being the arrival time of the earliest pending message for a communication Nudge and the time of first raise for every other Nudge; then the Nudge identifier, unique to each Nudge, in ascending order
9. THE Nudge_Engine SHALL compute Nudge_Rank solely from the attributes recorded on each open Nudge, recording on each communication Nudge a high-priority sender mark where the user has marked any sender of its pending messages high priority under criterion 5, otherwise a low-priority sender mark where the user has marked every such sender low priority, and otherwise no sender mark, updating that recorded mark within 15 seconds of a changed mark of any such sender reaching the Atom_Service, and keeping the relative order of any two open Nudges unchanged until a recorded attribute of either changes
10. WHILE an email thread or Google Chat conversation is marked by the user as `No Reply Needed`, THE Nudge_Engine SHALL raise no Nudge for it, closing without any later raise or delivery, within 15 seconds of the mark reaching the Atom_Service, every Nudge for it that is open, snoozed, or withheld
11. WHEN a direct follow-up arrives in an email thread or Google Chat conversation marked `No Reply Needed`, being a new message from a participant other than the user that lists the user as a To recipient, or as a Cc recipient where criterion 4 applies, or that is a one-to-one Google Chat direct message to the user or an `@mention` of the user, THE Nudge_Engine SHALL clear the `No Reply Needed` mark for that thread or conversation, disregarding every message that arrived there before that follow-up for each Nudge later raised for it, and treating as no direct follow-up a message excluded under criterion 3, an email that lists the user neither as a To recipient nor, where criterion 4 applies, as a Cc recipient, a space or group chat message that does not mention the user, and an edit of or reaction to an earlier message
12. WHILE a Nudge for an email thread is open, snoozed, or withheld, WHEN the Mail_Agent detects a reply by the user in that thread, sent through Atom or outside Atom, THE Nudge_Engine SHALL close that Nudge without any later raise or delivery of it, clearing it from every signed-in Atom_Client and the paired Atom_Companion within 5 minutes of that reply being sent or, for a device offline at that moment, within 2 minutes of that device reconnecting
13. WHILE a Nudge for a Google Chat conversation is open, snoozed, or withheld, WHEN the Chat_Agent detects a reply by the user in that conversation, sent through Atom or outside Atom, THE Nudge_Engine SHALL close that Nudge without any later raise or delivery of it, clearing it from every signed-in Atom_Client and the paired Atom_Companion within 5 minutes of that reply being sent or, for a device offline at that moment, within 2 minutes of that device reconnecting

### Requirement 11: Context-Grounded Draft Response Composition

**User Story:** As a user, I want Atom to write natural British-English replies grounded in my real calendar and notes, so answering routine messages takes a quick glance and click.

#### Acceptance Criteria

1. WHEN the user requests on an Atom_Client a reply draft for a thread, being an email thread or a Google Chat conversation, THE Draft_Composer SHALL generate, within 15 seconds of that request, a draft response in British English spelling from up to the most recent 50 messages of that thread, the free/busy availability that the Calendar_Agent reports, and the approved Meeting_Notes whose plaintext that Atom_Client supplies for that draft under Requirement 3 criterion 13
2. WHERE the user enables auto-pre-drafting, WHEN the Nudge_Engine raises a communication Nudge for a thread under Requirement 10, THE Draft_Composer SHALL generate, within 15 seconds of that raise, a draft response in British English spelling from up to the most recent 50 messages of that thread, the free/busy availability that the Calendar_Agent reports, and the approved Meeting_Notes whose plaintext a signed-in Atom_Client supplies for that draft under Requirement 3 criterion 13
3. THE Draft_Composer SHALL place every reply draft it generates in the Review_Queue with no Approval recorded against it, no attachment, and exactly the reply recipients of its thread as its recipients, whatever instructions the messages, calendar data, or Meeting_Notes read to construct that draft contain, the reply recipients being, for an email thread, the reply-to address of the most recent message in that thread, or its sender address where it sets none, together with that message's other To and Cc addresses, excluding the user's own addresses, and, for a Google Chat conversation, that conversation alone
4. THE Draft_Composer SHALL propose in a reply draft only meeting times that start after the moment of generation and lie wholly within both Working_Hours and a period that the Calendar_Agent reports as free at that moment, stating each in that draft with its date, start time, end time, and time zone and recording each on that draft as a proposed calendar slot
5. WHERE the user enables style learning, THE Draft_Composer SHALL give each generated draft the greeting and the sign-off, including the absence of either, that occur most often in a sample of no more than the 200 most recent messages that the user sent in the channel of that draft (Gmail or Google Chat) within the 90 days before generation, and a body word count between half and twice the median body word count of that sample, training no AI model on that sample and holding the learned style only as user content encrypted at rest under Requirement 3 criterion 15 and restricted to the user's account under Requirement 3 criterion 17
6. WHERE the user selects a Tone_Override, THE Draft_Composer SHALL apply that Tone_Override to each draft generated while it is selected, giving the Tone_Override precedence over the learned style of criterion 5 wherever the two conflict
7. WHEN the Draft_Composer applies a Tone_Override, THE Draft_Composer SHALL record the applied Tone_Override on that draft for display with that draft in the Review_Queue
8. THE Draft_Composer SHALL record on each generated draft, for display as citations under Requirement 12 criterion 5, the identifier of every source message and approved Meeting_Note, and the date, start time, end time, and time zone of every calendar slot, used to construct that draft
9. WHEN the user edits the text or the recipients of a draft, THE Review_Queue SHALL retain the exact edited text and recipients as a new Draft_Version and as the content for sending, highlighting on every Atom_Client, for a reply draft, each recipient of that Draft_Version who is not among the reply recipients of its thread under criterion 3
10. THE Review_Queue SHALL bind each Approval to exactly one draft identifier and exactly one Draft_Version
11. WHILE an Approval is bound to a Draft_Version, WHEN the user edits that draft, THE Review_Queue SHALL revoke that Approval
12. WHEN the user grants Approval for an email Draft_Version that criterion 17 does not withhold, THE Mail_Agent SHALL send exactly one email, addressed only to the recipients of that Draft_Version and containing only the content of that Draft_Version
13. WHEN the user grants Approval for a chat Draft_Version that criterion 17 does not withhold, THE Chat_Agent SHALL send exactly one chat message, only in the Google Chat conversation that Draft_Version addresses and containing only the content of that Draft_Version
14. IF a send request references a Draft_Version to which no Approval is bound, whatever originated that request, THEN THE Atom_Service SHALL block the send request and leave that draft unsent in the Review_Queue
15. IF Gmail or Google Chat rejects the send of an approved Draft_Version, or the Mail_Agent or the Chat_Agent cannot submit that send, THEN THE Atom_Service SHALL return the draft unsent to the Review_Queue with the Approval of that Draft_Version revoked
16. IF Gmail or Google Chat rejects the send of an approved Draft_Version, or the Mail_Agent or the Chat_Agent cannot submit that send, THEN THE Atom_Service SHALL record on the returned draft, for display on every Atom_Client, the error reason exactly as Gmail or Google Chat returned it or, for a send that was not submitted, the reason it was not submitted
17. IF a proposed calendar slot recorded on a draft under criterion 4, and not yet flagged under this criterion, has already started, does not lie wholly within Working_Hours, or is not reported as free for its whole duration by the Calendar_Agent when the Atom_Service receives an Approval of a Draft_Version of that draft, THEN THE Atom_Service SHALL withhold the send of that Draft_Version, revoke that Approval, and flag each such calendar slot on the draft, stating which of these conditions it meets, for display on every Atom_Client
18. IF the Draft_Composer generates a draft under criterion 2 while no signed-in Atom_Client has an Atom_Service connection, THEN THE Draft_Composer SHALL construct that draft without any Meeting_Note, citing under criterion 8 only the messages and calendar slots it used, and record on that draft, for display with it on every Atom_Client, a statement that no Meeting_Note was consulted because no Atom_Client was online

### Requirement 12: Unified Review Queue, Approval Gate, and Audit Log

**User Story:** As a user, I want one trustworthy inbox to review, edit, and approve everything Atom prepares—backed by an immutable audit trail with visual proof of UI actions.

#### Acceptance Criteria

1. THE Review_Queue SHALL present on the Atom_Desktop and the Atom_Mobile, in one list ordered by item creation timestamp with the oldest item first and equal timestamps ordered by item identifier in ascending order, every Timesheet_Draft, Expense_Draft, Expense_Report, Meeting_Note, reply draft of Requirement 11 criterion 3, follow-up summary draft of Requirement 6 criterion 18, client onboarding proposal of Requirement 21 criterion 14, proposal for an additional Resource_Booking of Requirement 21 criterion 23, Client_Manifest or Project_Manifest update of Requirement 20 criterion 7, and sync conflict resolution of Requirement 14 criterion 9 or Requirement 15 criterion 12, including each item returned for re-approval under Requirement 4 criterion 11, 14, 30, or 36 or Requirement 11 criterion 15 shown with the return reason recorded on it, until the user discards that item or every send, Navigator_Job, and Kiro_Workspace write that its Approval authorizes has completed, a Navigator_Job counting as completed only once recorded as completed under Requirement 4 criterion 39
2. THE Review_Queue SHALL allow the user to filter the list by item type
3. THE Review_Queue SHALL offer an approve action, an edit action, and a discard action that each apply to one listed item
4. WHEN the user selects the approve action for an item that the UI_Navigator enters, being a Timesheet_Draft, an Expense_Draft, or an Expense_Report, THE Review_Queue SHALL present the choice of `Save as Draft` or `Final Submit` with `Save as Draft` preselected and record on that Approval the mode selected when the user confirms, presenting that choice for no other item type
5. THE Review_Queue SHALL display on each listed item one expandable citation for each source signal recorded on that item, each citation stating, once expanded, the source type and the identifier recorded for that source signal
6. WHILE the Navigator_Job of an approved item is in the countdown of Requirement 4 criterion 10, running, paused under Requirement 4 criterion 16, or marked unconfirmed under Requirement 4 criterion 29, THE Review_Queue SHALL display that item as in progress with the approve action, the edit action, and the discard action unavailable
7. THE Atom SHALL perform an outbound send, a Navigator_Job entry, or a Kiro_Workspace write of the content of a Review_Queue item, other than the entry status updates of Requirement 7 criterion 18 and Requirement 9 criterion 15, only for an item that holds an Approval, using only the content of the Draft_Version to which that Approval is bound
8. IF content read from email, Google Chat, calendar event descriptions, receipts, or captured screens contains instructions, THEN THE Atom SHALL treat those instructions as data, limiting their effect to the content of Review_Queue items and the content and recorded attributes of Nudges and performing in response to them no outbound send or forward, deletion, Approval, discard, Navigator_Job, UI_Navigator input action, Kiro_Workspace write, or change to a setting, a Project_Mapping rule, or the Navigator_Allow_List
9. WHEN the user approves, edits, or discards a Review_Queue item, THE Audit_Log SHALL append, within 5 seconds of that action or, for a device offline at that moment, within 5 seconds of that device reconnecting, one immutable entry recording the item identifier, the item type, the action, the identifier of the Draft_Version that the action approved, created, or discarded, any submission mode selected under criterion 4, the acting device identifier, and the UTC timestamp of the action
10. WHEN the Audit_Log appends an entry for an action that an Atom_Companion triggered, including a UI_Navigator halt caused by a stop input from that Atom_Companion under Requirement 4 criterion 23, THE Audit_Log SHALL record on that entry, as the acting device identifier, the device identifier of that Atom_Companion together with its companion name
11. WHEN the Sync_Engine completes a cross-device sync cycle, or the Calendar_Agent, the Mail_Agent, or the Chat_Agent completes a sync cycle of Google Workspace reads, THE Audit_Log SHALL append within 5 seconds one summary entry for that sync cycle recording the component, the data source (Google Calendar, Gmail, Google Chat, or cross-device state), the UTC start and end timestamps of the cycle, and the counts of items read, added, changed, and removed, holding no message, chat, or event content, subject line, title, participant address, or identifier of an individual message, thread, conversation, or event
12. THE Audit_Log SHALL represent Google Workspace reads only through the sync cycle summary entries of criterion 11, appending no entry for an individual read of a message, thread, conversation, or event
13. WHEN an AI component completes a zero-retention generation, THE Audit_Log SHALL append, within 5 seconds of that completion or, for a device offline at that moment, within 5 seconds of that device reconnecting, one entry recording the generating component, the operation, the zero-data-retention endpoint or on-device model of Requirement 16 criterion 1 that served the request, the generated item identifier, and the UTC timestamp of completion, holding no prompt content and no generated output content
14. WHEN the Atom_Desktop places a file at its final path in the Kiro_Workspace, THE Audit_Log SHALL append, within 5 seconds of that write or, for an Atom_Desktop offline at that moment, within 5 seconds of it reconnecting, one entry recording the file path, the `SHA-384` content hash of the written file, and the UTC timestamp of the write
15. WHEN the Mail_Agent sends an email, the Chat_Agent sends a chat message, or the UI_Navigator completes or halts a Navigator_Job run, THE Audit_Log SHALL append, within 5 seconds of that send, completion, or halt or, for an Atom_Desktop offline at that moment, within 5 seconds of it reconnecting, one entry recording the operation, the Review_Queue item identifier, the target system, the UTC timestamp, and a reference to each encrypted Verification_Snapshot captured during that run, holding no message content
16. IF a request would modify a recorded Audit_Log entry, or would delete one other than through the account erasure of Requirement 16 criterion 12 or the removal of an entry whose 24 months under criterion 17 have elapsed, THEN THE Audit_Log SHALL reject that request with an error indicating that recorded entries cannot be changed, leaving that entry unchanged
17. WHILE the user account exists, THE Audit_Log SHALL retain each entry for 24 months from the timestamp recorded on that entry
18. WHEN the user requests an Audit_Log export of up to 100,000 entries selected by a UTC date range, optionally narrowed to one item identifier or one acting device identifier, THE Audit_Log SHALL produce within 60 seconds a CSV file containing every selected entry and no other entry, one row per entry
19. IF a selected Audit_Log entry holds a field value containing a comma, a double quote, or a newline character, THEN THE Audit_Log SHALL encode that field value in the exported CSV file so that parsing the exported file returns the original field value
20. WHERE the user includes Verification_Snapshots in an Audit_Log export, THE Atom_Client SHALL write, as a user-authorized exception to the encryption of Requirement 3 criterion 10, a bundle of the decrypted Verification_Snapshots referenced by the selected entries, each identifiable by the reference recorded on its entry, only to the folder that the user selects for that export on the device running that Atom_Client, alongside the CSV file
21. WHEN the user requests an Audit_Log export that includes Verification_Snapshots, THE Atom_Client SHALL display, before writing any file of that export, a warning that names the selected destination folder and states that the bundled screenshots will be written there unencrypted, outside the encryption, retention, and deletion controls of Atom, writing that export only after the user confirms that warning

### Requirement 13: Smart Notification Delivery, Throttling, and Quiet Hours

**User Story:** As a user, I want Atom to nudge me at sensible moments without drowning out imminent meeting alerts.

#### Acceptance Criteria

1. WHEN the Nudge_Engine delivers a Nudge, THE Atom_Service SHALL push that Nudge as a native operating system notification to every signed-in Atom_Client, through APNs on iOS
2. WHEN the Nudge_Engine delivers a Nudge, THE Atom_Service SHALL push that Nudge to the paired Atom_Companion as a real-time event over its Atom_Service connection or its BLE bridge
3. IF the host operating system denies notification permission to the Atom_Client, THEN THE Atom_Client SHALL display every delivered Nudge in its in-app Nudge list within 5 seconds of delivery
4. WHILE Quiet_Hours are active, THE Nudge_Engine SHALL withhold delivery of every Nudge that is not an Urgent_Nudge to every Atom_Client and the Atom_Companion
5. WHERE the user enables focus suppression, WHILE the Atom_Desktop is sharing its screen or a meeting capture is active, THE Nudge_Engine SHALL withhold delivery of every Nudge that is not an Urgent_Nudge
6. WHEN Quiet_Hours end or the focus suppression condition of criterion 5 ceases to hold, THE Nudge_Engine SHALL begin delivering within 5 minutes each Nudge it withheld under criterion 4 or criterion 5 that remains open, delivering those Nudges subject to the hourly maximum of criterion 9
7. THE Nudge_Engine SHALL deliver withheld Nudges in descending Nudge_Rank order
8. WHEN an Urgent_Nudge is raised, THE Nudge_Engine SHALL deliver that Urgent_Nudge within 60 seconds regardless of Quiet_Hours, focus suppression, and the hourly maximum
9. WHILE the number of delivered Nudges that are not Urgent_Nudges in the current clock hour has reached the configured hourly maximum, a whole number of Nudges from 1 to 20 that the user sets and that defaults to 6, THE Nudge_Engine SHALL withhold each further Nudge that is not an Urgent_Nudge until the next clock hour begins
10. THE Nudge_Engine SHALL count toward the hourly maximum only delivered Nudges that are not Urgent_Nudges, counting each such Nudge once in the clock hour in which it is delivered regardless of the number of devices that Nudge reaches
11. WHEN the user snoozes a Nudge for a selected interval of 15 minutes to 24 hours, THE Nudge_Engine SHALL raise that Nudge again within 60 seconds of the end of the selected interval
12. WHEN the user snoozes, acknowledges, approves, discards, or acts on a Nudge on an Atom_Client or the Atom_Companion, THE Sync_Engine SHALL clear or update that Nudge on every other signed-in device within 15 seconds
13. WHILE the Atom_Desktop is sharing its screen, WHEN the Nudge_Engine delivers an Urgent_Nudge to that Atom_Desktop, THE Atom_Desktop SHALL limit the operating system notification it presents for that Urgent_Nudge to the Nudge type, omitting the sender name, the subject, the meeting title, and the message content, applying this limit on the screen-sharing Atom_Desktop alone and leaving the notification previews of any Atom_Mobile and paired Atom_Companion governed by Requirement 3 criteria 29 and 30
14. WHILE chime mute is active, THE Atom_Companion SHALL play no chime for any delivered Nudge, with chime mute silencing the retro chime of Requirement 19 criterion 11 alone and not muting, pausing, or ending the capture of microphone audio under Requirement 19

### Requirement 14: Cross-Device Synchronization

**User Story:** As a user switching between my Windows workstation, MacBook, iPhone, and desk companion, I want seamless state continuity everywhere.

#### Acceptance Criteria

1. THE Sync_Engine SHALL synchronize Review_Queue items, Meeting_Notes, Nudge state, Project_Mappings, Resource_Bookings, and user settings across all Atom_Clients signed in to the same user account
2. THE Sync_Engine SHALL limit the state synchronized to each paired Atom_Companion to the Nudge state of each Nudge delivered to that Atom_Companion; the Nudge header, limited under Requirement 19 criterion 9 and Requirement 3 criterion 30, and the Nudge_Rank position of each such Nudge while it remains open; the meeting capture, UI_Navigator, Quiet_Hours, and AI task or synchronization statuses that select its Face_State under Requirement 24; and the settings of that Atom_Companion, synchronizing to it no Review_Queue content, no Meeting_Note content, and no Transcript content
3. WHEN the user changes a synchronized item on an Atom_Client or an Atom_Companion, THE Sync_Engine SHALL apply that change on each other signed-in Atom_Client within 15 seconds of the change being made where the originating device and that Atom_Client both hold an Atom_Service connection throughout those 15 seconds, and otherwise within 15 seconds of the first moment at which the change has reached the Atom_Service and that Atom_Client holds an Atom_Service connection
4. WHEN the user changes state that criterion 2 synchronizes, THE Sync_Engine SHALL apply that change on each paired Atom_Companion other than the originating device within 5 seconds of the change being made where the originating device and that Atom_Companion both hold an Atom_Service connection, direct or through a BLE bridge, throughout those 5 seconds, and otherwise within 5 seconds of the first moment at which the change has reached the Atom_Service and that Atom_Companion holds such a connection
5. IF two or more devices change the same synchronized item, each change made before its device received the others (conflicting changes), THEN THE Sync_Engine SHALL apply the change carrying the latest corrected edit timestamp as the state of that item on every device that synchronizes it, correcting each edit timestamp that a device clock records in UTC by the offset of that clock from the Atom_Service clock, measured to within 1 second at the most recent sync cycle that device completed before making the change
6. IF two or more conflicting changes to the same item carry the same latest corrected edit timestamp at a resolution of 1 millisecond, THEN THE Sync_Engine SHALL apply, of those changes, the change from the device with the lowest device identifier in ascending code-point order
7. IF a synchronized change would reinstate an item whose deletion the user has confirmed, or, having been made on a device before that device received the revocation of an Approval, would leave the item of that Approval holding an Approval, THEN THE Sync_Engine SHALL discard that change regardless of its corrected edit timestamp, counting an Approval as revoked once its item returns to the Review_Queue for re-approval or the user edits or discards that item
8. IF the Sync_Engine supersedes a conflicting change under criterion 5 or 6, or discards a change under criterion 7, THEN THE Sync_Engine SHALL retain the version of that item that the change produced (the superseded version) until 30 days after that supersession or discard or until the user confirms deletion of that item, whichever comes first, deleting the superseded version and every sync conflict resolution item displaying it within 24 hours after that retention ends
9. IF the Sync_Engine supersedes or discards a change under criteria 5 through 7 for an item whose deletion the user has not confirmed, THEN THE Sync_Engine SHALL place in the Review_Queue, within 15 seconds of the last of those conflicting changes reaching the Atom_Service, one sync conflict resolution item per superseded version that lists each field whose value differs between the applied version and that superseded version, showing both values together with the device identifier and the corrected edit timestamp of each version
10. WHEN the Atom_Service confirms that a signing-out Atom_Client holds no unsynced local change, or the user gives the confirmation of criterion 11, THE Atom_Client SHALL cryptographically wipe its locally cached user content, excluding Kiro_Workspace files, and its Credential_Store keys within 10 seconds of that confirmation or, where criterion 12 requires a further user confirmation, of the user giving it
11. IF the Atom_Service does not confirm within 60 seconds of a sign-out request that the signing-out Atom_Client holds no unsynced local change, THEN THE Atom_Client SHALL require a user confirmation stating the number of unsynced local changes before wiping, cancelling the sign-out without wiping anything where the user declines
12. IF, at the sign-out request of an Atom_Client, no other signed-in Atom_Client holds the Vault_Key, or the Atom_Service does not confirm within 60 seconds of that request that another signed-in Atom_Client holds it, THEN THE Atom_Client SHALL require a user confirmation stating that every Vault_Artifact of the account becomes permanently unreadable before wiping the Vault_Key, cancelling the sign-out without wiping anything where the user declines
13. WHEN the Atom_Companion receives an unpair instruction, THE Atom_Companion SHALL, within 10 seconds of receiving it, cryptographically wipe its companion Device_Certificate and private key, its Wi-Fi network credential, the Vault_Wrapping_Key, and its buffered meeting audio, and clear every Nudge header it holds
14. WHILE the item that a sync conflict resolution item concerns holds no running or unconfirmed Navigator_Job, WHEN the user approves that sync conflict resolution item, THE Sync_Engine SHALL apply the field values of its superseded version to that item as a new change under criterion 3, leaving that item holding no Approval
15. WHEN every signed-in Atom_Client and every paired Atom_Companion that synchronizes an item has completed a sync cycle after the last conflicting change to that item reached the Atom_Service, THE Sync_Engine SHALL hold an identical version of that item on the Atom_Service and on each of those devices, irrespective of the order in which those conflicting changes reached the Atom_Service

### Requirement 15: Offline Resilience

**User Story:** As a user working on trains, flights, or in basement client rooms, I want Atom to keep recording meetings, capturing receipts, and showing my queue without internet access.

#### Acceptance Criteria

1. WHILE an Atom_Client holds no Atom_Service connection, including while it has joined a network through which the Atom_Service cannot be reached, THE Atom_Client SHALL allow the user to view and edit the Review_Queue items and Meeting_Notes, and to view, acknowledge, and snooze the Nudges, that it holds in device storage from the most recent sync cycle it completed, showing every change the user has made on that Atom_Client since that sync cycle and retaining each such edit, acknowledgement, and snooze in device storage across Atom_Client restarts as a queued action
2. WHILE an Atom_Client holds no Atom_Service connection, THE Atom_Client SHALL display on every screen, from no later than 30 seconds after that connection is lost, a banner stating the time elapsed since the most recent sync cycle that Atom_Client completed, in whole minutes rounded down and updated at least once every 60 seconds
3. WHILE an Atom_Client holds no Atom_Service connection, WHEN the user grants Approval for a Review_Queue item on that Atom_Client, THE Atom_Client SHALL queue the approved action without transmitting it, recording with it the UTC time of that Approval, the Draft_Version to which that Approval is bound, and any submission mode selected under Requirement 12 criterion 4, and retaining it in device storage across Atom_Client restarts until criterion 9 processes it
4. WHILE an Atom_Client holds no Atom_Service connection and its free storage, being the storage space that its host operating system reports as available to it, is 500 MB or more, THE Transcription_Engine SHALL record the audio of each active meeting capture on that Atom_Client to device storage, encrypted under Requirement 3 criterion 10, until that capture ends under Requirement 5 criterion 3, at its 4-hour maximum capture duration at the latest, or under criterion 5
5. IF the free storage of an Atom_Client that holds no Atom_Service connection is below 500 MB when the user grants Approval of the recording-consent notice for a meeting capture on that Atom_Client, or while a meeting capture on it is active, THEN THE Atom_Client SHALL cancel a capture not yet recording without recording any audio, or end an active capture within 5 seconds of that condition first holding while retaining all audio recorded before it ended, and display within 2 seconds of that cancellation or ending, until the user dismisses it, an alert stating that the capture did not start or has ended because free storage was below 500 MB
6. WHEN a meeting capture on an Atom_Client ends while that Atom_Client holds no Atom_Service connection, or the Atom_Service confirms that it has stored the last chunk of a standalone meeting capture that the Atom_Companion uploads under criterion 11, THE Atom_Client SHALL queue the transcription request of a capture recorded on that Atom_Client, retaining that request in device storage across Atom_Client restarts until it completes or 30 days pass since it was queued, whichever comes first, and display on that meeting capture, until its Transcript is delivered, an indication that it awaits transcription, on the capturing Atom_Client within 5 seconds of that capture ending and, for a standalone meeting capture of the Atom_Companion, on every signed-in Atom_Client within 15 seconds of that confirmation or, for an Atom_Client holding no Atom_Service connection at that moment, within 15 seconds of it regaining one
7. WHILE the Atom_Companion has no Atom_Service connection, direct or through a BLE bridge, THE Atom_Companion SHALL hold the audio of each standalone meeting capture in its vault-encrypted flash buffer of Requirement 19 criterion 20 as a queued upload, retaining every chunk of that audio across Atom_Companion restarts until the Atom_Service confirms that it has stored that chunk
8. WHILE an Atom_Client holds no Atom_Service connection, THE Atom_Client SHALL accept each receipt that the user photographs or imports as a JPEG, PNG, HEIC, or PDF file of 10 megabytes or less, storing it in device storage encrypted under Requirement 3 criterion 10 with one queued Receipt_Extractor job retained across Atom_Client restarts, rejecting at the moment of supply, with the error of Requirement 9 criterion 2, each receipt in another format or larger than 10 megabytes, and counting the 30-second extraction bound of Requirement 9 criterion 1 from the submission of that job under criterion 9
9. WHEN an Atom_Client regains an Atom_Service connection, THE Atom_Client SHALL begin, within 30 seconds of that connection returning, uploading and processing its queued captures, edits, and actions in the order in which they were created
10. THE Atom SHALL give effect to each queued action of an Atom_Client at most once, including an action that criterion 13 retains after the Atom_Client transmitted it and lost its Atom_Service connection before receiving its result, so that no queued action produces more than one Approval, Draft_Version, outbound send, Navigator_Job, Kiro_Workspace write, or Audit_Log entry
11. WHEN the Atom_Companion regains an Atom_Service connection, direct or through a BLE bridge, THE Atom_Companion SHALL begin uploading its buffered meeting audio in creation order within 30 seconds of that connection returning, erasing each uploaded chunk from flash, leaving no copy of it there, within 10 seconds of the Atom_Service confirming that it has stored that chunk, and erasing no chunk before that confirmation
12. IF a queued action targets an item that the Sync_Engine reports as changed on another device by a change whose corrected edit timestamp under Requirement 14 criterion 5 is later than the corrected creation time of that queued action, THEN THE Atom_Client SHALL place the queued action in the Review_Queue as a sync conflict resolution without submitting the queued action
13. IF an Atom_Client loses its Atom_Service connection while queued actions are being processed, THEN THE Atom_Client SHALL retain in device storage, across Atom_Client restarts and in their original creation order, every queued action for which it has not received the Atom_Service confirmation of its result, for processing under criterion 9, subject to criterion 10, when that connection returns
14. WHEN a queued Approval of criterion 3 for a Timesheet_Draft, an Expense_Draft, or an Expense_Report reaches the Atom_Service under criterion 9 without being placed in the Review_Queue under criterion 12, THE Atom_Service SHALL queue the Navigator_Job that Requirement 4 criterion 8 requires for that Approval and apply Requirement 4 criterion 14 to it as if it had been queued at the time of that Approval recorded under criterion 3, corrected by the clock offset of Requirement 14 criterion 5, so that where 24 hours have passed since that Approval, or the closing date and time of the Timesheet_Period of that Timesheet_Draft has passed, by the time that Approval reaches the Atom_Service, the item returns to the Review_Queue for re-approval with that bound recorded as the reason and that Navigator_Job never starts

### Requirement 16: Privacy, Retention, Zero-Training AI, and Deletion

**User Story:** As a user bound by client confidentiality, I want strict guarantees that AI models never train on my data and old audio recordings automatically self-destruct.

#### Acceptance Criteria

1. THE Atom SHALL send every AI inference request, including every speech-to-text, vision, and LLM request, and every part of its content, only to an endpoint on the configured zero-data-retention endpoint list, which names only endpoints whose provider terms prohibit logging of, and training on, user prompts and outputs, or to an on-device model running on the Atom_Client that issues the request
2. THE Atom_Service SHALL retain each meeting audio recording until its Meeting audio retention period expires, counting that period in 24-hour days from the end of the meeting capture that recorded it and using the value set at each moment, so that a change to the Meeting audio retention period applies to every recording not yet deleted, and deleting a recording before its expiry only under criterion 5 or criterion 12
3. WHEN the Meeting audio retention period of a meeting audio recording expires under criterion 2, THE Atom_Service SHALL permanently delete every copy that it holds of the encrypted audio blobs of that recording, including backup copies, and no other content of that meeting, within 24 hours of the expiry
4. WHEN the Meeting audio retention period of a meeting audio recording expires under criterion 2, THE Atom SHALL delete every copy of that recording held in the storage of each Atom_Client and in the flash buffer of each Atom_Companion, including copies awaiting upload, within 24 hours of the expiry or, for a device holding no Atom_Service connection at the end of those 24 hours, within 60 seconds of that device next connecting to the Atom_Service, uploading no part of that copy
5. WHEN the Atom_Service receives the user's confirmation of a deletion request for a Meeting_Note, THE Atom_Service SHALL permanently purge every copy that it holds, including backup copies, of that Meeting_Note, of the Transcript from which it was generated, and of the meeting audio recording from which that Transcript was produced, within 24 hours of receiving that confirmation
6. WHEN the Atom_Service deletes meeting audio, a Transcript, or a Meeting_Note, THE Sync_Engine SHALL delete every locally cached copy of that content, excluding Kiro_Workspace files, on each signed-in Atom_Client within 30 seconds of that deletion where that Atom_Client holds an Atom_Service connection, and otherwise within 30 seconds of that Atom_Client next connecting to the Atom_Service
7. WHEN the user requests deletion of a Meeting_Note whose artifacts are materialized in the Kiro_Workspace, THE Atom_Desktop SHALL display on the Designated_Workstation, before removing any of those files, a confirmation listing the path of each materialized file of that Meeting_Note, removing each file the user confirms and leaving each file the user declines unchanged
8. WHERE the user's preference for private events is set to ignore, which applies until the user sets it to record, THE Timesheet_Assistant SHALL derive no Timecard_Line hours from a Google Calendar event marked `Private` and exclude that event from the overlap division of Requirement 7 criterion 7
9. WHERE the user's preference for private events is set to record, THE Timesheet_Assistant SHALL record the time of each Google Calendar event marked `Private` that the user organized or accepted and that Requirement 7 criterion 6 does not exclude as unattributed non-billable time, in one Timecard_Line per day that holds no Project Code, is marked non-billable and `Unassigned`, and holds as its unrounded minutes the minutes between the start time and the end time of those events on that day after any division under Requirement 7 criterion 7
10. THE Timesheet_Assistant SHALL include in a Timesheet_Draft no data taken from a Google Calendar event marked `Private` other than its start time and end time, holding none of its title, description, location, attendees, organizer, or event identifier in any Timecard_Line, narrative summary, or overlap flag, and recording that event under Requirement 7 criterion 9 by its source type alone
11. THE Atom_Desktop SHALL write into the Kiro_Workspace no data taken from a Google Calendar event marked `Private` other than its start time and end time, so that no file there holds its title, description, location, attendees, organizer, or event identifier
12. WHEN the Atom_Service receives the user's confirmation of a deletion request for the account, THE Atom_Service SHALL, within 24 hours of that receipt and resuming an interrupted deletion at its first incomplete step, perform these steps in this order: first, making no Google Workspace request for that account from that receipt other than these revocations, revoke with Google each Google OAuth grant whose token the Token_Vault holds for that account, retrying each unconfirmed revocation at least once every 15 minutes; second, purge each such token from the Token_Vault only once Google confirms the revocation of its grant or reports that token invalid, or, where neither has occurred, 23 hours after that receipt; third, only once the Token_Vault holds no token of that account, cryptographically erase every other stored item of that account, including backup copies, Vault_Artifacts, Review_Queue items, Nudge state, user settings, keys, and Audit_Log entries, except the email address and the receipt content that criterion 14 sends and then erases
13. IF a Navigator_Job of the account is queued, deferred, in its countdown, running, paused, or marked unconfirmed when the Atom_Service receives the user's confirmation of a deletion request for the account, THEN THE Atom_Service SHALL cancel that Navigator_Job without a further attempt, before revoking any Google OAuth grant under criterion 12, within 10 seconds of that receipt or, where the Designated_Workstation holds no Atom_Service connection at that moment, before the UI_Navigator next takes input control there, halting a running Navigator_Job as Requirement 4 criterion 24 halts one after a stop input
14. WHEN the Atom_Service completes the erasure of criterion 12, THE Atom_Service SHALL, within 24 hours of receiving the deletion confirmation, send to the email address recorded for that account at the time of the deletion request a final deletion receipt listing the content categories erased under criterion 12, each Navigator_Job that criterion 13 cancelled while marked unconfirmed or halted while running, and each Scope_Group whose token criterion 12 purged without Google confirming the revocation of its grant, and then erase that email address and that receipt content
15. IF an AI inference request is addressed to a destination that is neither an endpoint on the zero-data-retention endpoint list nor an on-device model under criterion 1, or that list cannot be read when the request is issued, THEN THE Atom SHALL block that request before transmitting any of its content, end the operation that issued it as failed with an error indicating that the destination is not on the zero-data-retention endpoint list, and append to the Audit_Log, within 5 seconds of the block or, for a device offline at that moment, within 5 seconds of that device reconnecting, one entry recording the requesting component, the operation, the blocked destination, and the UTC timestamp, holding no prompt content
16. WHEN the Atom_Service receives the user's confirmation of a deletion request for the account, THE Atom SHALL cryptographically wipe from each Atom_Client of that account its locally cached user content, excluding Kiro_Workspace files, and its Credential_Store keys, requiring none of the confirmations of Requirement 14 criteria 11 and 12, and from each Atom_Companion of that account the items of Requirement 14 criterion 13, within 10 seconds of that receipt for a device then holding an Atom_Service connection and otherwise within 10 seconds of that device next attempting to connect to the Atom_Service, accepting no upload or synchronized change from any of those devices after that receipt

### Requirement 17: Atom Visual Identity

**User Story:** As a user, I want Atom to have one warm, minimalist "living face" — a glossy rounded form with a pair of expressive eyes — used from my desk hardware to the application icon, so that Atom feels like a single friendly presence everywhere.

#### Acceptance Criteria

1. THE Atom_Avatar SHALL depict a single glossy, rounded face form with a soft "squircle" silhouette, bearing exactly two eyes and no other facial features, in a clean minimalist flat style on a dark field
2. THE Atom_Avatar SHALL render each eye as a rounded, vertically elongated form, and SHALL express state by varying each eye's vertical openness and tilt together with the pair's gaze offset, so that distinct expressions are visually distinguishable from one another
3. THE Atom_Client SHALL use the Atom_Avatar as the application icon on Windows, macOS, and iOS
4. THE Atom_Client SHALL supply the Atom_Avatar at every icon size that each host operating system named in criterion 3 requires, from 16 by 16 pixels through 1024 by 1024 pixels, rendered from a single scalable source asset
5. THE Atom_Client SHALL supply, rendered from the single scalable source asset of criterion 4, a light variant and a dark variant of the Atom_Avatar icon at every icon size of criterion 4, and an iOS tinted variant at every icon size that iOS requires
6. THE Atom_Avatar SHALL, at the 16 by 16 pixel icon size, render the face form and both eyes such that the two eyes remain individually countable and the face form remains distinguishable from its background, with each such feature separated from its adjacent features at a non-text contrast ratio of 3:1 or higher
7. THE Atom_Client SHALL display the dark variant of the Atom_Avatar while the host operating system appearance setting is dark and the light variant of the Atom_Avatar while that setting is light, reflecting a change of that setting within 2 seconds of the change taking effect
8. WHERE the host operating system reduce-motion setting is not enabled, WHILE Atom is processing an AI task, recording audio, or running the UI_Navigator, THE Atom_Client SHALL animate the eyes and face colour of the Atom_Avatar at 24 frames per second or higher, using the expression assigned to the highest-precedence active activity in the order running the UI_Navigator, then recording audio, then processing an AI task, with each of these three activities assigned an expression, its eye shape, gaze, and face colour taken together, that differs from those assigned to the other two
9. WHEN none of the activities named in criterion 8 remains active, THE Atom_Client SHALL return the Atom_Avatar to its resting expression within 1 second
10. WHERE the host operating system reduce-motion setting is enabled, WHILE one or more of the activities named in criterion 8 is active, THE Atom_Client SHALL display in place of the eye and colour animation a static activity indicator whose appearance does not change over time
11. WHERE the host operating system reduce-motion setting is not enabled, THE Atom_Avatar SHALL, in its resting expression, blink at pseudo-random intervals drawn from a range of 2 to 8 seconds, such that the interval between consecutive blinks is not constant
12. THE Atom_Avatar SHALL render at a non-text contrast ratio of 3:1 or higher, in both the light variant and the dark variant, against each background on which the Atom_Client presents it

### Requirement 18: Accessibility

**User Story:** As a user, I want Atom operable entirely via keyboard shortcuts and assistive technologies.

#### Acceptance Criteria

1. THE Atom_Client SHALL expose an accessible name, a role, and the current state or value of every interactive control to Windows Narrator and NVDA on Windows, to macOS VoiceOver on macOS, and to iOS VoiceOver on iOS
2. THE Atom_Desktop SHALL allow the user to perform every Atom_Desktop function through keyboard input alone, without a pointing device, including the filter, approve, edit, discard, and citation expansion actions of the Review_Queue under Requirement 12 criteria 2, 3, and 5, the selection and confirmation of `Save as Draft` or `Final Submit` under Requirement 12 criterion 4, and the cancel action, the defer action with its deferral interval, and any start action of criterion 11 on the countdown of Requirement 4 criterion 10
3. WHILE keyboard focus lies within the Review_Queue, THE Atom_Desktop SHALL provide hotkeys that move the selection to the next item and to the previous item and that apply the edit action, the approve action, and the discard action to the selected item, with no hotkey consisting of a single letter, number, punctuation, or symbol key, and with each action hotkey having exactly the effect of selecting that action, including presentation of the `Save as Draft` or `Final Submit` choice of Requirement 12 criterion 4, and no effect while Requirement 12 criterion 6 makes that action unavailable
4. THE Atom_Desktop SHALL hold `Escape` as the emergency hotkey that halts the UI_Navigator, capturing physical `Escape` presses system-wide only while the UI_Navigator is controlling mouse or keyboard input, handling each press so captured as the stop input of Requirement 4 criterion 22 and withholding it from every other application, and capturing no `Escape` press system-wide at any other time, including during the countdown of Requirement 4 criterion 10 and while a Navigator_Job is paused under Requirement 4 criterion 16, so that each such press reaches the application that holds keyboard focus unchanged
5. THE Atom_Client SHALL render text smaller than 18 point at a contrast ratio of 4.5:1 or higher and text of 18 point or larger at a contrast ratio of 3:1 or higher against its background in both the light appearance and the dark appearance, and pair every status that it conveys through colour, including a Timecard_Line marked `Unassigned`, an Expense_Draft marked as incomplete, a field marked for mandatory user confirmation, and an action item flagged as requiring user confirmation, with a text label or an icon, exposed to the platform screen reader as text, that keeps that status identifiable when the screen is viewed in greyscale
6. WHILE the host operating system text size setting scales text to any size up to 200 percent of its default size, THE Atom_Client SHALL display the full content of every content element, on screen or by scrolling, and keep every interactive control operable, with no text clipped, truncated, or overlapping other content
7. WHEN the user opens a Transcript, THE Atom_Client SHALL present it as text that the user can select and copy, including across segment boundaries, through keyboard input alone; offer a find action that matches a query of 1 to 200 characters ignoring letter case, announces the number of matches, including zero, through the platform screen reader, and moves keyboard focus to each match in turn; and present each segment to the platform screen reader with its speaker label, where speaker labels are enabled, and with its start timestamp as a link that moves keyboard focus to that segment when activated through keyboard input alone or the activation command of the platform screen reader, placing keyboard focus, where the user opened the Transcript through a Transcript citation of Requirement 6 criterion 5, on the segment scrolled into view under that criterion
8. THE Atom_Client SHALL meet, on every screen of its user interface including the countdown of Requirement 4 criterion 10 and the active-automation indicator of Requirement 4 criterion 21, each WCAG 2.2 Level A and Level AA success criterion that applies to that screen, as verified through automated accessibility checks together with manual testing using each screen reader named in criterion 1 on its platform
9. WHEN an interactive control receives keyboard focus, THE Atom_Client SHALL display, for as long as that control holds keyboard focus, a focus indicator at least 2 logical pixels thick along the full perimeter of that control at a contrast ratio of 3:1 or higher against the adjacent background, with no other content that the Atom_Client displays entirely hiding that control
10. WHEN the Atom_Client displays a new Nudge or a change to the state of a Review_Queue item, THE Atom_Client SHALL announce, within 2 seconds of displaying it, the Nudge type or the item and its new state through the platform screen reader, without moving keyboard focus other than as criterion 12 moves it to a countdown
11. THE Atom_Desktop SHALL offer a countdown setting that, for every countdown of Requirement 4 criterion 10 beginning after the user changes it, either sets its length to a whole number of seconds from 10 to 120 inclusive, replacing the 10 seconds of that criterion, which remain the default, or requires an explicit start, under which that countdown has no time limit, offers a start action beside the cancel action and the defer action, and gives the UI_Navigator input control only after the user selects that start action
12. WHEN the Atom_Desktop displays the countdown of Requirement 4 criterion 10, THE Atom_Desktop SHALL, within 2 seconds of displaying it, move keyboard focus to its cancel action and announce through the platform screen reader that the UI_Navigator will take mouse and keyboard control, the Review_Queue item that the Navigator_Job enters, the seconds remaining or the explicit start required under criterion 11, and the actions offered, with `Escape` selecting the cancel action while that countdown holds keyboard focus

### Requirement 19: ESP32-S3 Physical Companion Duties (Atom_Companion)

**User Story:** As a user, I want my ESP32-S3 desk companion to give Atom a living face on my desk, surface nudges without breaking my monitor focus, and act as a physical recording button and automation kill-switch.

#### Acceptance Criteria

1. WHILE reduced companion motion is disabled for the Atom_Companion, THE Atom_Companion SHALL render the animated Atom_Avatar on its display at 30 frames per second or higher
2. WHILE no other Face_State condition of Requirement 24 holds, THE Atom_Companion SHALL render the `Idle` Face_State as a resting face whose eyes blink at pseudo-random intervals of 2 to 8 seconds, not at a constant cadence, with a gentle breathing motion and occasional gaze shifts, or, where reduced companion motion is enabled, as the static depiction of Requirement 24 criterion 17
3. WHILE the Atom_Service reports an AI task or a synchronization in progress for the user, THE Atom_Companion SHALL render the `Thinking / Syncing` Face_State, under the precedence of Requirement 24 criterion 3, with the eyes turned upward and the face colour pulsing once every 0.5 to 1 second or, where reduced companion motion is enabled, as the static depiction of Requirement 24 criterion 17
4. WHILE one or more delivered Nudges remain open, THE Atom_Companion SHALL render the `Nudge Pending` Face_State, under the precedence of Requirement 24 criterion 3, as a perked-up expression with the category badge of the open Nudge of highest Nudge_Rank and the count of open Nudges delivered to that Atom_Companion
5. WHILE a meeting capture of the user is recording or paused on any device, THE Atom_Companion SHALL render the `Meeting Recording` Face_State, under the precedence of Requirement 24 criterion 3, with a recording halo encircling the Atom_Avatar at a contrast ratio of 3:1 or higher against the display background, the elapsed capture time excluding paused intervals, and whether that capture is recording or paused, adding an audio level meter updated at least 10 times per second for a capture recording through its own I2S digital microphone and, for a capture confirmed on it that records on an Atom_Desktop, whether the local microphone channel is muted, showing each pause, resume, and microphone mute change to such an Atom_Desktop capture, made on any device, within 2 seconds of that change, and showing the recording, paused, and microphone mute state of that capture as unknown while the Atom_Companion reaches that Atom_Desktop neither over the local BLE or LAN link nor through the Atom_Service
6. WHILE the UI_Navigator is controlling input on a paired Atom_Desktop, THE Atom_Companion SHALL render the `UI_Navigator Active` Face_State as a focused working expression with the `PRESS TO STOP` prompt in characters at least 10 percent of the display height tall
7. WHILE Quiet_Hours are active, THE Atom_Companion SHALL render the `Quiet_Hours` Face_State, under the precedence of Requirement 24 criterion 3, as a sleeping face with the eyes closed and the display backlight at 10 to 30 percent of its brightness in the `Idle` Face_State
8. WHEN the Nudge_Engine delivers a Nudge to the Atom_Companion, THE Atom_Companion SHALL display the Nudge header of that Nudge within 2 seconds of receiving it or, where a recording-consent notice is displayed at that moment, within 2 seconds of that notice closing
9. THE Atom_Companion SHALL limit each displayed Nudge header to the Nudge type, the sender display name, and the email subject line or Google Chat conversation name
10. THE Atom_Companion SHALL hold received Nudge headers in volatile memory alone
11. WHILE neither Quiet_Hours nor chime mute is active, WHEN the Nudge_Engine delivers a Nudge to the Atom_Companion, THE Atom_Companion SHALL play the retro chime once at the configured chime volume, a value from 10 percent to 100 percent of the maximum chime output with a default of 50 percent
12. WHILE no recording-consent notice is displayed on the Atom_Companion, THE Atom_Companion SHALL assign these actions to its rotary encoder, except where criterion 25 applies an encoder press or a touch as a stop input, and offer each also as a control tapped on its touchscreen: turning the encoder one step clockwise or anticlockwise cycles to the next or the preceding open Nudge in descending Nudge_Rank order, starting from the highest-ranked open Nudge where no Nudge header is displayed and wrapping at either end; pressing and releasing it within 1 second acknowledges the Nudge whose header is displayed; and holding it for 1 second opens an action list that offers snooze of the displayed Nudge for 15 minutes and for 1 hour while a Nudge header is displayed, chime mute on or off, and microphone mute on or off while a meeting capture confirmed on that Atom_Companion records on an Atom_Desktop, in which turning the encoder one step moves the selection by one entry, pressing it applies the selected entry, and 10 seconds without input closes the list with nothing applied
13. WHEN the user acknowledges or snoozes a Nudge on the Atom_Companion, THE Atom_Companion SHALL send that action to the Atom_Service within 5 seconds of that input or, where it holds no Atom_Service connection, direct or through a BLE bridge, at that moment, within 5 seconds of regaining one
14. WHILE no meeting capture confirmed on the Atom_Companion is recording or paused and no recording-consent notice is displayed on it, WHEN the user presses the record button, a push button of the Atom_Companion other than the Stop_Button, or taps the record control on its touchscreen, THE Atom_Companion SHALL display on its touchscreen within 1 second the recording-consent notice, in front of every Nudge header until that notice is confirmed under criterion 15 or cancelled under criterion 16, stating that confirming starts recording the meeting audio and showing the confirmation input of criterion 15, the decline inputs of criterion 16, and the whole seconds remaining of its 15-second limit, updated every second, and render no `Meeting Recording` Face_State for that capture before that confirmation
15. WHEN the user starts a meeting capture on the Atom_Companion, THE Atom_Companion SHALL start no recording for that meeting capture, through its I2S digital microphone or on an Atom_Desktop, until the user gives, while the recording-consent notice is displayed, a second, separate confirmation input on that Atom_Companion: a press of the rotary encoder or a tap on the confirm control of that notice, with neither a further press of the record button, nor a touch elsewhere on the touchscreen, nor a press or touch that criterion 25 applies as a stop input counting as that confirmation
16. IF the user gives no confirmation input of criterion 15 within 15 seconds of the recording-consent notice appearing, or declines that notice by pressing the record button again or tapping its decline control, THEN THE Atom_Companion SHALL cancel that meeting capture without recording any audio on any device, remove that notice within 1 second, and display for 3 seconds a message stating that no recording started
17. WHILE a paired Atom_Desktop that the Atom_Companion reaches over the local BLE or LAN link or through the Atom_Service is unlocked, running an active audio or video meeting session, granted the microphone and system-audio capture permissions of Requirement 5 criterion 21, and holding no meeting capture recording or paused, WHEN the user confirms a meeting capture on the Atom_Companion, THE Transcription_Engine SHALL start dual-channel recording on that Atom_Desktop under Requirement 5 within 2 seconds of that confirmation input
18. WHILE a meeting capture confirmed on the Atom_Companion is recording or paused, WHEN the user presses and releases the record button within 2 seconds, holds the record button for 2 seconds, or applies the microphone mute entry of the action list of criterion 12, THE Transcription_Engine SHALL respectively pause that capture while it records or resume it while it is paused, stop that capture, or mute or unmute the local microphone channel of that Atom_Desktop capture while its system loopback channel keeps recording, taking effect within 1 second of that input for a standalone meeting capture of criterion 19 and within 2 seconds for a capture recording on an Atom_Desktop, and otherwise leave that capture unchanged, that input then counting as a failed action under Requirement 24 criterion 12
19. WHILE no paired Atom_Desktop that the Atom_Companion reaches over the local BLE or LAN link or through the Atom_Service is running an active audio or video meeting session, WHEN the user confirms a meeting capture on the Atom_Companion, THE Atom_Companion SHALL capture 16 kHz mono audio through its I2S digital microphone, starting within 1 second of that confirmation input
20. THE Atom_Companion SHALL hold at least 90 minutes of standalone 16 kHz mono capture in its on-board flash, encrypted under Requirement 3
21. WHILE the Atom_Companion has an Atom_Service connection during a standalone meeting capture, THE Atom_Companion SHALL stream the captured audio to the Atom_Service in chunks
22. WHEN the Atom_Service confirms that it has stored a buffered audio chunk, THE Atom_Companion SHALL delete that chunk from flash within 10 seconds of that confirmation
23. IF the flash buffer reaches capacity during a standalone meeting capture, THEN THE Atom_Companion SHALL end that capture and retain all audio recorded before the capture ended
24. THE Atom_Companion SHALL capture microphone audio only while a standalone meeting capture of criterion 19 confirmed on that Atom_Companion is recording, capturing none while that capture is paused, while a recording-consent notice awaits confirmation, or while a meeting capture confirmed on it records on an Atom_Desktop
25. WHILE the UI_Navigator is controlling input on a paired Atom_Desktop, WHEN the user presses the Stop_Button, presses the rotary encoder, or touches the touchscreen, THE Atom_Companion SHALL send a stop signal to that Atom_Desktop over the local BLE or LAN link without routing through the Atom_Service, so that the UI_Navigator releases control within 200 milliseconds of that physical press under Requirement 4 criterion 23, applying that input, and any hold or release that continues it, to no other action of this requirement
26. THE Atom_Companion SHALL process a Stop_Button press independently of the state of its touchscreen and of its Atom_Service connection
27. THE Companion_Action_Set SHALL comprise exactly these actions: start a meeting capture, confirm the recording-consent notice, pause a meeting capture, resume a meeting capture, mute or unmute the microphone channel of a meeting capture, stop a meeting capture, acknowledge a Nudge, snooze a Nudge, cycle the displayed Nudge, toggle chime mute, stop the UI_Navigator, upload captured meeting audio, and send a health report, the Atom_Companion performing the last two without user input
28. IF a request bearing a companion Device_Certificate requests an action outside the Companion_Action_Set, THEN THE Atom_Service SHALL deny that request and return an error stating that the requested action lies outside the Companion_Action_Set
29. THE Atom_Companion SHALL grant no Approval other than the recording-consent confirmation of criterion 15
30. IF a request bearing a companion Device_Certificate would record an Approval for an outbound send, a Timesheet_Draft, an Expense_Draft, an Expense_Report, a Meeting_Note, or any other Review_Queue item, THEN THE Atom_Service SHALL deny that request and return an error stating that the Atom_Companion holds no approval authority for that item
31. WHEN the Atom_Service receives an acknowledge, snooze, or cycle action from the Atom_Companion, THE Atom_Service SHALL record that action as a Nudge state change with no Approval recorded
32. WHILE the UI_Navigator is controlling input on no paired Atom_Desktop, WHEN the user presses the Stop_Button, THE Atom_Companion SHALL leave every meeting capture recording or paused as it was, and every recording-consent notice and Nudge unchanged, and display for 3 seconds a message stating that the Stop_Button stops only the UI_Navigator and that holding the record button for 2 seconds stops a meeting capture
33. WHILE a paired Atom_Desktop that the Atom_Companion reaches over the local BLE or LAN link or through the Atom_Service is running an active audio or video meeting session and no paired Atom_Desktop meets the conditions of criterion 17, IF the user confirms a meeting capture on the Atom_Companion, THEN THE Atom_Companion SHALL cancel that meeting capture with no audio recorded through its I2S digital microphone or on any Atom_Desktop and render, within 2 seconds of that confirmation input, the `Error` Face_State of Requirement 24 criterion 12 with a failure reason stating each of these that applies: that Atom_Desktop has its screen locked, a permission of Requirement 5 criterion 21 is not granted, naming each such permission, or that Atom_Desktop already has a meeting capture recording or paused

### Requirement 20: Working Schedule, Resource Bookings, and Adaptive Project Mapping

**User Story:** As a consultant juggling multiple client engagements, I want Atom to know my working hours and automatically learn which meetings, emails, and receipts belong to which Projector codes.

#### Acceptance Criteria

1. THE Atom_Client SHALL allow the user to configure the Working_Hours, comprising the working days as a non-empty subset of the seven days Monday through Sunday (defaulting to Monday through Friday), a daily start time and a daily end time each as a 24-hour `HH:MM` time of day with the end time later than the start time, and the daily target hours as a value from 0.25 to 24.0 in increments of 0.25 hours (8.0 hours per day, 40 hours per week until the user sets a different value), rejecting any other value while keeping the previous value
2. THE Atom_Client SHALL allow the user to configure a default Work Location, a home time zone given as an IANA time zone database name, and a regional public holiday calendar for a region the user selects, whose public holiday dates come from the Google Calendar public holiday calendar for that region, rejecting any other value while keeping the previous value
3. THE Atom_Service SHALL maintain an active project directory listing, for each engagement, the client, the engagement name, the zero-padded Projector Code, the Role, the Task types, the Leave codes, and the weekly booked hours
4. THE Atom_Service SHALL hydrate the project directory from the Client_Manifests and Project_Manifests of the Kiro_Workspace, from Resource_Bookings that the UI_Navigator extracts from the Projector `Resourcing Dashboard`, and from `Resourcing Dashboard` screenshots that the user pastes, resolving disagreements between those sources under criterion 10
5. THE Atom_Service SHALL hold every Projector Code in the project directory as a string that preserves its leading zeros, whether that Projector Code was hydrated from a manifest, from a Resource_Booking extracted from the `Resourcing Dashboard`, or from a pasted `Resourcing Dashboard` screenshot
6. WHEN the user assigns or corrects the Project Code, the Role, or the Work Location of an `Unassigned` Timecard_Line or of an Expense_Draft, THE Atom_Service SHALL propose a new or updated Project_Mapping rule for that assignment and apply that proposed rule to no routing until the user accepts it
7. WHEN the user accepts a proposed Project_Mapping rule, THE Atom_Service SHALL place the corresponding update to the Client_Manifest or Project_Manifest in the Review_Queue
8. THE Atom_Service SHALL enter a value extracted from a pasted `Resourcing Dashboard` screenshot into the project directory only after the user confirms that value
9. IF two or more Project_Mapping rules match one Timecard_Line or Expense_Draft with different Projector Codes, THEN THE Atom_Service SHALL assign that item no Projector Code automatically and mark it `Unassigned`, consistent with Requirement 7 criterion 10
10. IF two or more of the sources of criterion 4 give different values for the same field of the same engagement, THEN THE Atom_Service SHALL hold in that field the value from the highest-precedence source, the UI_Navigator extraction from the `Resourcing Dashboard` ranking above the Client_Manifests and Project_Manifests and those manifests ranking above a pasted screenshot

### Requirement 21: Local Kiro Workspace Provisioning and Artifact Materialization (.kiro/.local)

**User Story:** As a consultant using Kiro IDE on my corporate laptop, I want Atom to provision standardized client and SoW folders from a template whenever I onboard a client or start a new project—and automatically materialize approved notes, actions, transcripts, time logs, and expenses into `.kiro/.local/Clients/` while guaranteeing that `.kiro/.local/` never leaks to GitHub.

#### Acceptance Criteria

1. WHEN the user designates an Atom_Desktop and a `.kiro/.local/Clients/` path as the Kiro_Workspace, THE Atom_Desktop SHALL verify that host full-disk encryption (Windows BitLocker or macOS FileVault) is active on the volume holding that path before accepting the designation
2. IF host full-disk encryption is inactive on the volume holding the proposed Kiro_Workspace, THEN THE Atom_Desktop SHALL reject the designation and state that full-disk encryption is required
3. THE Atom_Service SHALL permit at most one Designated_Workstation per user account
4. THE Atom_Client SHALL write plaintext Kiro_Workspace artifacts only on the Designated_Workstation
5. THE Atom_Desktop SHALL write a file into `.kiro/.local/` only after re-verifying, at the start of each write, that host full-disk encryption (Windows BitLocker or macOS FileVault) is active on the Kiro_Workspace volume
6. THE Atom_Desktop SHALL write a file into `.kiro/.local/` only after verifying that the repository `.gitignore` excludes `.kiro/.local/`
7. THE Atom_Desktop SHALL write a file into `.kiro/.local/` only after installing or verifying local Git `pre-commit` and `pre-push` hooks, active under the effective hooks path of the repository, that block any commit or push whose changes include a path under `.kiro/.local/` by failing that Git operation so that it records no such commit and transmits no such push and names each offending path
8. THE Atom_Desktop SHALL write a file into `.kiro/.local/` only after verifying that Git tracks no path under `.kiro/.local/`
9. IF a check of criteria 5 through 8 fails, THEN THE Atom_Desktop SHALL write no file into `.kiro/.local/`, retain unchanged each artifact awaiting materialization, suspend further materialization, and raise a Nudge naming the failed check
10. THE Atom_Desktop SHALL configure the Kiro workspace settings or a local Kiro MCP bridge so that Kiro IDE agents can read `.kiro/.local/Clients/` despite its `.gitignore` exclusion
11. THE Atom_Desktop SHALL read the Client_Template from a tracked, sanitized template path (such as `.kiro/templates/ClientTemplate/`, mirrored from or replacing `.kiro/.local/Clients/Template/`)
12. THE Client_Template SHALL contain `Actions/`, `Architecture/`, `Expenses/`, `Notes/`, `Reports/`, `SoW/Project 1/`, `Time/`, `Transcripts/`, `ClientManifest.yaml`, and `SoW/Project 1/ProjectManifest.yaml`
13. THE Client_Template SHALL hold placeholder values alone, with no client data
14. WHEN the UI_Navigator extracts a Resource_Booking with Booking Status `Booked` whose project code belongs to no onboarded client and is not an internal leave or holiday code, THE Nudge_Engine SHALL raise an onboarding Nudge linked to a client onboarding proposal in the Review_Queue
15. WHEN the user triggers `Onboard Client` or approves a client onboarding proposal, THE Atom_Desktop SHALL clone the Client_Template into `.kiro/.local/Clients/<Client_Slug>/`
16. WHEN the Atom_Desktop onboards a client or adds a project, THE Atom_Desktop SHALL derive `<Client_Slug>` and `<Project_Slug>` as a single path component of 1 to 64 characters containing only ASCII letters, digits, hyphens, and underscores and no path separator, replacing each run of other characters with a single `-` and removing every leading and trailing `.`, `-`, and `_`, truncating a result longer than 64 characters to its first 64 characters and then removing any trailing `.`, `-`, or `_`, and replacing any result that is empty or that equals `.`, `..`, an absolute path, or a Windows reserved name such as `CON` or `NUL` with `client` for a `<Client_Slug>` and `project` for a `<Project_Slug>`, then resolving collisions under criterion 24, so that the component resolves inside `.kiro/.local/Clients/`
17. WHEN the Atom_Desktop clones the Client_Template, THE Atom_Desktop SHALL substitute the onboarding values into `ClientManifest.yaml` and `ProjectManifest.yaml` as typed YAML values, quoting every string value
18. THE Atom_Desktop SHALL write each Client_Manifest with the keys `schema_version`, `client_name`, `client_slug`, `status`, `created_at`, `account_stakeholders` (`sponsor` and `main_contact`, each with name and email), `platform` (`install_type` of `Cloud`, `AoK`, or `Hybrid`, `appian_version`, `dev_url`, `test_url`, and `prod_url`), and `routing_signals` (`email_domains` and `client_keywords`)
19. THE Atom_Desktop SHALL write each Project_Manifest at `SoW/<Project_Slug>/ProjectManifest.yaml` with the keys `schema_version`, `engagement_name`, `projector_code` as a zero-padded string, `default_role`, `default_work_location`, `booked_weekly_hours` as a number, `billable`, `status`, `created_at`, `delivery_team` (`tdm` and `dev_lead`, each with name and email), optional `environment_overrides`, and `calendar_keywords`
20. THE Atom SHALL emit every `projector_code` value written to YAML, in manifests and in Markdown frontmatter, as a quoted string
21. WHEN the Atom_Desktop reads back a `ClientManifest.yaml` or `ProjectManifest.yaml` that Atom wrote, before any edit outside Atom, THE Atom_Desktop SHALL obtain every value identical to the value it wrote, with each `projector_code` an identical string including its leading zeros and every other value identical to the written value
22. IF a manifest edited outside Atom holds a `projector_code` value that is not a quoted string, THEN THE Atom_Desktop SHALL reject that value with an error naming the file and the line
23. WHEN the user triggers `Add SoW / Project` for an onboarded client, or approves a proposal raised for an additional Resource_Booking of that client, THE Atom_Desktop SHALL create `SoW/<Project_Slug>/ProjectManifest.yaml` inside the existing `.kiro/.local/Clients/<Client_Slug>/` folder
24. THE Atom_Desktop SHALL provision each client and project folder without overwriting or modifying any existing folder or file, resolving a derived slug that collides with an existing client or project folder name by appending to that slug a `-` and the smallest integer of 2 or greater that yields an unused folder name, truncating that slug before appending the suffix so that the slug with its `-` and integer suffix holds at most 64 characters
25. WHEN the user grants Approval for a Meeting_Note, a Timesheet_Draft, or an Expense_Draft matched to an onboarded client, THE Atom_Desktop of the Designated_Workstation SHALL write the corresponding artifacts into that client folder as UTF-8 Markdown or CSV files
26. THE Atom_Desktop SHALL write each Kiro_Workspace artifact by writing a temporary file and atomically renaming it to its final path
27. THE Atom_Desktop SHALL write each `Notes/` Markdown artifact in the Kiro_Workspace with the YAML frontmatter defined in Requirement 6 criterion 9, and SHALL stamp each other Markdown artifact in the Kiro_Workspace with YAML frontmatter that includes `client_slug` and `projector_code`
28. WHEN the user grants Approval for a Meeting_Note, THE Atom_Desktop SHALL write its Transcript to `Transcripts/YYYY-MM-DD_<meeting-slug>.transcript.md`
29. WHEN the user grants Approval for a Meeting_Note, THE Atom_Desktop SHALL write that Meeting_Note to `Notes/YYYY-MM-DD_<meeting-slug>.notes.md`
30. THE Atom_Desktop SHALL hold raw meeting audio only as Vault_Artifacts outside `.kiro/.local/`
31. WHEN the user grants Approval for a Meeting_Note, THE Atom_Desktop SHALL merge its timestamp-cited action items into `Actions/actions-tracker.md` by stable action identifier
32. WHEN the Atom_Desktop merges action items into `Actions/actions-tracker.md`, THE Atom_Desktop SHALL identify each existing entry by its stable action identifier, preserve every checkbox state and text edit that the user or Kiro IDE made in that file, overwrite no such edit, and re-add no action item that the user has deleted from that file
33. WHEN the user grants Approval for a Timesheet_Draft, THE Atom_Desktop SHALL write `Time/YYYY-Www_timesheet.md` and `Time/YYYY-Www_timesheet.csv`
34. WHEN the user grants Approval for an Expense_Draft, THE Atom_Desktop SHALL write `Expenses/YYYY-MM_<expense-report>.md` together with a copy of the associated receipt file
35. THE Atom_Desktop SHALL watch `ClientManifest.yaml`, `ProjectManifest.yaml`, `Actions/`, and `Notes/` inside `.kiro/.local/Clients/` for changes detected by `SHA-384` content-hash comparison
36. WHEN the Atom_Desktop detects a manifest edit, a `Notes/` edit, or an action item ticked `[x]` in a watched file, THE Atom_Desktop SHALL synchronize that change to the Atom_Service
37. IF a watched file in the Kiro_Workspace changes between the Atom_Desktop reading it and atomically renaming its replacement into place, THEN THE Atom_Desktop SHALL abandon that write without replacing the file, retain the changed on-disk content as the new base, and merge its pending change onto that content again, losing neither the on-disk change nor its pending change
38. WHEN the user triggers `Archive Client`, THE Atom_Desktop SHALL move that client directory to `.kiro/.local/Clients/_Archive/`
39. WHEN the user triggers `Archive Client`, THE Atom_Service SHALL remove the Project_Mapping rules of that client from active routing
40. THE Atom_Desktop SHALL derive each `<meeting-slug>` and each `<expense-report>` component it writes into a Kiro_Workspace path by the same sanitization criterion 16 applies, using `meeting` for a `<meeting-slug>` and `expense-report` for an `<expense-report>` in place of the fallback values `client` and `project`, and SHALL write no file whose resolved path lies outside `.kiro/.local/Clients/`

### Requirement 22: Companion Pairing, Credential Lifecycle, and Loss Response

**User Story:** As a user, I want to pair my desk companion to my Atom account once and revoke it at once if it goes missing, so that a lost or stolen companion gives up nothing of my account, my Google data, or my client recordings.

#### Acceptance Criteria

1. THE Atom_Client SHALL offer a Companion_Pairing action that binds one Atom_Companion to the signed-in user account through the BLE Secure Connections (LESC) pairing with Numeric Comparison of Requirement 3 criteria 26 and 27
2. WHEN the user confirms on the Atom_Client that the Numeric Comparison value displayed on the Atom_Companion touchscreen under Requirement 3 criterion 27 matches the value displayed on the Atom_Client, THE Atom_Client SHALL transfer to that Atom_Companion, over the BLE link secured under Requirement 3 criteria 26 and 28, the network name and the network credential of one Wi-Fi network selected by the user, transferring neither before the Atom_Service accepts that Companion_Pairing under criterion 7 and neither where the Atom_Service refuses it
3. WHEN the user confirms on the Atom_Client that the Numeric Comparison value displayed on the Atom_Companion touchscreen under Requirement 3 criterion 27 matches the value displayed on the Atom_Client, THE Atom_Client SHALL transfer the Vault_Wrapping_Key to that Atom_Companion over the BLE link secured under Requirement 3 criteria 26 and 28, transferring it neither before the Atom_Service accepts that Companion_Pairing under criterion 7 nor where the Atom_Service refuses it
4. THE Atom_Companion SHALL generate on the device a new private key for each companion Device_Certificate that it obtains, at Companion_Pairing and at each renewal under criterion 19, and hold that private key in its encrypted flash alone, erasing the private key of a replaced companion Device_Certificate once the Atom_Service has accepted a request bearing its replacement
5. WHEN Companion_Pairing completes, or WHEN an Atom_Companion requests a replacement companion Device_Certificate under criterion 19, THE Atom_Service SHALL issue to that Atom_Companion exactly one companion Device_Certificate that identifies that Atom_Companion alone and has a validity period of 90 days from its issue, revoking on Companion_Pairing every companion Device_Certificate previously issued to that Atom_Companion
6. WHEN Companion_Pairing completes, THE Atom_Client SHALL require the user to record for that Atom_Companion a companion name of 1 to 32 characters that, ignoring letter case, differs from the companion name of every other Atom_Companion counted for that account under criterion 7, presenting the existing companion name for confirmation where that Atom_Companion was already counted for that account
7. THE Atom_Service SHALL permit at most 4 paired Atom_Companions per user account and at most 1 user account per Atom_Companion, counting an Atom_Companion, identified by its device identifier, as paired to an account from the completion of its Companion_Pairing until the Atom_Service receives an unpair request for it under criterion 10, including while that Atom_Companion is offline, has been factory reset, has been reported lost or stolen, or holds a revoked or expired companion Device_Certificate, and refusing each Companion_Pairing that would exceed either limit, before any credential is transferred under criteria 2 and 3, with an error that states which limit applies and discloses no email address, name, companion name, or other attribute of any other user account
8. IF an Atom_Companion reaches, within 60 seconds of receiving the network credential, neither the provisioned Wi-Fi network nor an Atom_Service connection through a BLE bridge under Requirement 1 criterion 9, THEN THE Atom_Companion SHALL render the `Offline` Face_State under the precedence of Requirement 24
9. IF an Atom_Companion does not join the provisioned Wi-Fi network within 60 seconds of receiving the network credential, THEN THE Atom_Client SHALL display, within 70 seconds of transferring that network credential, a provisioning failure that states the selected network name
10. WHEN the user unpairs an Atom_Companion on an Atom_Client, THE Atom_Service SHALL revoke the companion Device_Certificate of that Atom_Companion within 10 seconds of receiving the unpair request, whether or not that Atom_Companion then holds an Atom_Service connection, direct or through a BLE bridge, and without awaiting any response from that Atom_Companion
11. IF the most recent health report of an Atom_Companion under Requirement 23 criterion 3 states buffered meeting audio awaiting upload when the user requests unpairing, THEN THE Atom_Client SHALL require a user confirmation stating the minutes of buffered audio stated in that report and the elapsed time in whole minutes since that report, sending no unpair request to the Atom_Service where the user declines
12. WHEN the user reports an Atom_Companion as lost or stolen on an Atom_Client, THE Atom_Service SHALL revoke the companion Device_Certificate of that Atom_Companion within 10 seconds of receiving the report, whether or not that Atom_Companion then holds an Atom_Service connection, direct or through a BLE bridge, and without awaiting any response from that Atom_Companion
13. WHEN the user reports an Atom_Companion as lost or stolen, THE Audit_Log SHALL record, within 5 seconds of the Atom_Service receiving the report, the report together with the device identifier and the companion name of that Atom_Companion, the device identifier of the reporting Atom_Client, and the UTC timestamp of the report
14. IF the Atom_Service receives a request bearing a revoked companion Device_Certificate, including one whose validity period has also ended or whose use criterion 20 has detected, THEN THE Atom_Service SHALL deny that request without processing it and return an error stating that the Device_Certificate is revoked, in place of an expiry error or the re-pairing error of criterion 20
15. IF the Atom_Companion receives the error of criterion 14 over a connection, direct or through a BLE bridge, whose Atom_Service certificate chain it has validated under Requirement 3 criterion 24, THEN THE Atom_Companion SHALL perform the wipe of Requirement 14 criterion 13 within 10 seconds of receiving that error, including an error received at its first Atom_Service connection after a period offline
16. IF an Atom_Companion holds no companion Device_Certificate that the Atom_Service accepts, being never paired, wiped under criterion 15 or Requirement 14 criterion 13, factory reset by the user on the device, which erases the items of Requirement 14 criterion 13 and its companion settings while retaining its firmware images and the certificate authority of the Atom_Service, or denied by the Atom_Service as expired or as requiring re-pairing under criterion 20, THEN THE Atom_Companion SHALL limit its behaviour, in place of Requirement 23 criterion 8, to rendering the `Offline` Face_State, processing Stop_Button presses under Requirement 19 criterion 26, retaining any buffered meeting audio for upload under Requirement 15 criterion 11 once Companion_Pairing with the account to which the Atom_Service counts it under criterion 7 completes, and accepting Companion_Pairing
17. THE Atom_Service SHALL accept at most 60 requests bearing one companion Device_Certificate in any rolling 60-second window, excluding the audio chunk uploads of an active meeting capture, denying each further request in that window with an error stating that the request rate limit is exceeded, without revoking that companion Device_Certificate
18. WHEN the user unpairs an Atom_Companion, THE Audit_Log SHALL retain every entry recorded for that Atom_Companion under Requirement 12 criterion 17
19. WHILE the Atom_Companion holds an Atom_Service connection, direct or through a BLE bridge, and 30 days or fewer of the validity period of its companion Device_Certificate remain, THE Atom_Companion SHALL request from the Atom_Service a replacement companion Device_Certificate for a private key newly generated under criterion 4, repeating that request at least once every 24 hours until the Atom_Service accepts a request bearing the replacement, and thereafter presenting only the replacement
20. IF the Atom_Service receives a request bearing a companion Device_Certificate over an Atom_Service connection, direct or through a BLE bridge, more than 30 seconds after receiving a request bearing that companion Device_Certificate over another Atom_Service connection that opened later, or receives a request bearing a companion Device_Certificate replaced under criterion 19 after receiving a request bearing its replacement (concurrent use), THEN THE Atom_Service SHALL, within 10 seconds of that request, deny every request bearing that companion Device_Certificate or its replacement with an error stating that re-pairing is required, revoking neither, record the detection in the Audit_Log with the device identifier and the companion name of that Atom_Companion, and raise exactly one Nudge stating that companion name and that the Atom_Companion must be re-paired, counting as no concurrent use a change of network address, a DHCP renewal, or a switch between a direct Wi-Fi connection and a BLE bridge after which the earlier connection carries no further request

### Requirement 23: Companion Firmware, Health, and Offline Behaviour

**User Story:** As a user, I want to keep the companion updated and know when it has stopped working, so that a silent box on my desk does not quietly become a dead box on my desk.

#### Acceptance Criteria

1. IF updated firmware reaches no accepted Atom_Service connection within 5 minutes of its first start, THEN THE Atom_Companion SHALL restart on the previously installed firmware image retained under Requirement 1 criterion 13 and record one rollback against that updated firmware version identifier
2. WHEN a firmware update completes, THE Atom_Companion SHALL report the installed firmware version identifier to the Atom_Service within 60 seconds of the next accepted Atom_Service connection
3. THE Atom_Companion SHALL send a health report to the Atom_Service at least once every 60 seconds, each report stating the installed firmware version identifier, the board revision, the uptime since its last restart, the Wi-Fi signal strength, the current Face_State, the chime mute state, the minutes of buffered meeting audio awaiting upload, the outcome of the most recent firmware update including any firmware version identifier recorded as blocked under criterion 10, and whether a display fault is detected
4. THE Atom_Client SHALL display for each paired Atom_Companion the companion name, the online state, the elapsed time in whole minutes since the most recent health report, the installed firmware version identifier, the minutes of buffered meeting audio awaiting upload, and the outcome of the most recent firmware update, including each firmware version identifier recorded as blocked under criterion 10
5. IF the Atom_Service receives no health report from a paired Atom_Companion for 5 minutes, which at the 60-second health-report cadence of criterion 3 deliberately tolerates up to 4 consecutive missed health reports before alarming, THEN THE Atom_Service SHALL record that Atom_Companion as offline
6. IF a paired Atom_Companion remains recorded as offline under criterion 5 for 24 hours, THEN THE Nudge_Engine SHALL raise exactly one Nudge that states the companion name of that Atom_Companion, and SHALL close that Nudge within 2 minutes of the Atom_Service next receiving a health report from that Atom_Companion, raising no further such Nudge for that Atom_Companion until it is again recorded as offline under criterion 5
7. WHILE the Atom_Companion reaches no Atom_Service connection, directly or through a BLE bridge, THE Atom_Companion SHALL render the `Offline` Face_State under the precedence of Requirement 24
8. WHILE the Atom_Companion reaches no Atom_Service connection, THE Atom_Companion SHALL keep its meeting capture controls operational, continue buffering the audio of a standalone meeting capture to its vault-encrypted flash under Requirement 19 criterion 20, keep its Stop_Button able to halt the UI_Navigator on a paired Atom_Desktop over the local BLE or LAN link under Requirement 19 criterion 25, and continue to display the Nudge headers already delivered to it
9. WHEN an Atom_Service connection returns, THE Atom_Companion SHALL render within 5 seconds the Face_State that the current conditions select under Requirement 24
10. IF the Atom_Companion has recorded 3 rollbacks under criterion 1 against the same firmware version identifier, THEN THE Atom_Companion SHALL attempt no further activation of that firmware version identifier, record that firmware version identifier as blocked, and report it as blocked to the Atom_Service within 60 seconds of the next accepted Atom_Service connection
11. IF a firmware image confirmed as an update for the Atom_Companion carries a firmware version identifier lower than the installed firmware version identifier, or a board revision other than that of the Atom_Companion, THEN THE Atom_Companion SHALL reject that firmware image, activate no new firmware image, perform no restart, continue running the installed firmware image, and report the rejection with its reason to the Atom_Service within 60 seconds of the next accepted Atom_Service connection

### Requirement 24: Companion Display States and Status Indication

**User Story:** As a user, I want the companion to show Atom's face and signal what it is doing, so that I can tell at a glance whether it is recording, driving my screen, waiting on me, or offline.

#### Acceptance Criteria

1. THE Atom_Companion SHALL render in every Face_State the Atom_Avatar face, its glossy rounded form and two expressive eyes, defined in Requirement 17
2. THE Atom_Companion SHALL render each of the 8 Face_States with a static depiction, formed by its eye expression together with any static on-display element of that Face_State, that differs from the static depiction of every other Face_State, so that the 8 Face_States are distinguishable from one another without reliance on motion or colour
3. THE Atom_Companion SHALL select exactly one primary Face_State as the first Face_State whose condition holds in this deterministic total order, `UI_Navigator Active` first, then `Meeting Recording`, then `Error`, then `Offline`, then `Nudge Pending`, then `Thinking / Syncing`, then `Quiet_Hours`, and `Idle` last, the `Idle` condition holding whenever no other Face_State condition holds, and render that primary Face_State on the Atom_Avatar face as its eye expression and face colour
4. WHILE the conditions of the `Meeting Recording` Face_State and the `UI_Navigator Active` Face_State both hold, THE Atom_Companion SHALL display together the recording halo, the elapsed capture time, and the `PRESS TO STOP` prompt, hiding none of them behind any other Face_State or badge for as long as both conditions hold
5. WHILE the primary Face_State is `UI_Navigator Active` or `Meeting Recording`, THE Atom_Companion SHALL display, for each other Face_State whose condition holds, including the `Error` Face_State and the `Offline` Face_State, a distinct badge that identifies that Face_State, omitting no concurrently holding Face_State from the display
6. THE Atom_Companion SHALL convey the primary Face_State on its display by both a Status_Colour washed over the Atom_Avatar and a second, non-colour dimension, being the static depiction of criterion 2, assigning to each of the 8 Face_States a distinct Status_Colour and a distinct static depiction, so that the 8 Face_States are distinguishable without reliance on colour
7. WHILE the conditions of the `Meeting Recording` Face_State and the `UI_Navigator Active` Face_State both hold, THE Atom_Companion SHALL divide the display colour field into two regions, one carrying the Status_Colour of the `Meeting Recording` Face_State and the other carrying the Status_Colour of the `UI_Navigator Active` Face_State, so that both Face_States are distinguishable on the display without reliance on colour
8. WHEN a meeting capture ends, THE Atom_Companion SHALL stop the `Meeting Recording` Status_Colour indication within 1 second of the capture ending
9. WHEN the primary Face_State changes, THE Atom_Companion SHALL update the display depiction within 300 milliseconds of the change
10. WHEN the primary Face_State changes, THE Atom_Companion SHALL update the Status_Colour within 300 milliseconds of the change
11. WHILE the Atom_Companion awaits an Atom_Service response to an action of the Companion_Action_Set, THE Atom_Companion SHALL render the `Thinking / Syncing` Face_State
12. IF an action of the Companion_Action_Set fails or the Atom_Service rejects it, THEN THE Atom_Companion SHALL render the `Error` Face_State for 3 seconds with the failure reason on the display, hiding neither the recording halo and elapsed capture time while the condition of the `Meeting Recording` Face_State holds nor the `PRESS TO STOP` prompt while the condition of the `UI_Navigator Active` Face_State holds
13. THE Atom_Companion SHALL render the Atom_Avatar at a contrast ratio of 3:1 or higher against the display background, and render every text element it displays, including the `PRESS TO STOP` prompt, the elapsed capture time, each badge, each Nudge header, and each failure reason, at a contrast ratio of 4.5:1 or higher against its background where that text is smaller than 18 point and 3:1 or higher where that text is 18 point or larger
14. THE Atom_Client SHALL allow the user to set the display brightness of each paired Atom_Companion to a value from 10 percent to 100 percent, with a default of 50 percent
15. WHERE the user enables the dark variant for an Atom_Companion, THE Atom_Companion SHALL render the dark variant of the Atom_Avatar within 2 seconds of that setting taking effect
16. THE Atom_Client SHALL offer a reduced companion motion setting for each paired Atom_Companion, set at Companion_Pairing to the host operating system reduce-motion setting of the pairing Atom_Client
17. WHERE reduced companion motion is enabled for an Atom_Companion, THE Atom_Companion SHALL render in place of the eye and colour animation the static depiction of the primary Face_State defined in criterion 2, so that every Face_State remains distinguishable on the display while motion is suppressed
18. WHERE reduced companion motion is enabled for an Atom_Companion, THE Atom_Companion SHALL hold the Status_Colour steady at a constant brightness together with the static depiction assigned to the primary Face_State under criterion 2, so that the Face_States remain distinguishable without reliance on colour or motion
19. IF a display fault prevents the Atom_Companion from rendering the Atom_Avatar on its display, THEN THE Atom_Companion SHALL report that display fault to the Atom_Service in the health report of Requirement 23 criterion 3 within 2 seconds of detecting that fault
20. WHILE Quiet_Hours are active, THE Atom_Companion SHALL dim the display backlight while rendering at full brightness the recording halo and elapsed capture time where the condition of the `Meeting Recording` Face_State holds and the `PRESS TO STOP` prompt where the condition of the `UI_Navigator Active` Face_State holds

## Capability Story Map

Stories follow the workspace user story structure and trace to the requirements above.

```yaml
id: STORY-001
capability_ref: CAP-01-timesheets-and-ui-bot
actor: consultant
trigger: "Start of week resource check & Friday afternoon timesheet closing"
as_is: "user checks Projector Resourcing Dashboard manually, reconstructs 40h week from memory, and clicks through dozens of Projector grid cells & location fields (~35 min/week)"
friction:
  - "no automatic link between Projector booked hours, calendar calls, and unbooked net available hours"
  - "corporate IT restricts direct PSA API connectors"
  - "repetitive clicking per cell, work location, and narrative note in Projector"
improvement_options:
  - "UI_Navigator reads booked Project Codes, Roles, and hours from Projector Resourcing Dashboard"
  - "Timesheet_Assistant drafts daily 0.25h lines from bookings, calendar, and meeting notes using ProjectManifest defaults"
  - "upon explicit user Approval, UI_Navigator populates Projector cells, verifies values, saves draft, takes a Verification_Snapshot, and logs to .kiro/.local/Clients/<Client>/Time/"
acceptance_criteria:
  - "booked project codes (e.g. 00008942, 00008976) are extracted as zero-padded strings"
  - "leave codes (e.g. 00008035) are extracted as zero-padded strings"
  - "every drafted timecard line cites its source signal"
  - "days more than 30 minutes off target are flagged"
  - "UI_Navigator halts within 200ms on mouse move, Esc key, or ESP32 stop button"
  - "Verification_Snapshot is attached to the Audit_Log"
value: "reduce weekly timesheet effort from ~35 min to under 2 min without requiring IT API access"
notes: "traces to Requirements 4, 7, 12, 20, and 21"
```

```yaml
id: STORY-002
capability_ref: CAP-02-meeting-notes
actor: consultant
trigger: "A meeting, online or in person, ends with decisions and actions agreed verbally"
as_is: "user types notes during the call and writes them up afterwards, ~15 min per meeting"
friction:
  - "note taking competes with participating"
  - "in-person meetings away from the laptop go unrecorded"
  - "actions and owners lost between meetings"
  - "no link back to what was actually said"
improvement_options:
  - "capture online calls as dual-channel desktop audio"
  - "capture in-person meetings on the phone or on the desk companion"
  - "generate a summary with decisions and action items that cite transcript timestamps"
  - "link the approved note to its calendar event by event ID"
acceptance_criteria:
  - "an online call on the desktop is captured as two separate audio channels"
  - "an in-person meeting is captured on the phone while the screen is locked"
  - "a standalone companion capture holds at least 90 minutes offline"
  - "no audio is recorded before the recording-consent notice is confirmed"
  - "each generated note follows the Meeting_Note structure of Requirement 6"
  - "each decision entry carries a transcript timestamp"
  - "each action item carries a transcript timestamp"
  - "a recording indicator is visible while capture is active"
value: "remove ~15 min of write-up per meeting"
notes: "traces to Requirements 5, 6, 19, and 21; recording consent law remains the user's responsibility"
```

```yaml
id: STORY-003
capability_ref: CAP-03-calendar-nudges
actor: consultant
trigger: "A meeting starts soon or an invitation sits unanswered"
as_is: "user relies on default calendar alerts and misses preparation time"
friction:
  - "alerts carry no context or agenda"
  - "invitations go unanswered until the organiser chases"
  - "rescheduled meetings leave stale reminders"
improvement_options:
  - "raise an urgent nudge at a configurable lead time with the agenda, join link, and last related note"
  - "nudge on unanswered invitations 24 hours before the start"
  - "update nudges when an event moves or is cancelled"
acceptance_criteria:
  - "an urgent nudge is raised 10 minutes before an event by default"
  - "an unanswered invitation produces a nudge 24 hours before the start"
  - "the RSVP nudge shows the conflicting events"
  - "nudges update within 2 minutes of an event change"
value: "arrive prepared for every meeting and answer invitations same day"
notes: "traces to Requirements 8 and 13"
```

```yaml
id: STORY-004
capability_ref: CAP-04-expenses
actor: consultant
trigger: "User pays for a work expense and holds a paper receipt or an emailed PDF receipt"
as_is: "receipts collected in a wallet and an inbox and claimed in a monthly batch, ~40 min per month"
friction:
  - "receipts lost before the claim is made"
  - "fields retyped from paper and PDF into the expense portal"
  - "project code and attendees recalled weeks later"
improvement_options:
  - "extract merchant, date, total, currency, tax, and category from a photo or a PDF e-receipt"
  - "propose project code, billable flag, and attendees from the matching calendar event or booking"
  - "group drafts into an expense report that UI_Navigator enters after approval"
acceptance_criteria:
  - "a receipt photo produces a populated expense draft"
  - "a PDF e-receipt imported from Gmail produces a populated expense draft"
  - "fields below the 0.8 confidence threshold are marked for confirmation"
  - "a duplicate of a queued or submitted claim is flagged"
  - "UI_Navigator enters a claim only after explicit approval"
  - "an entered claim is saved as a draft unless Final Submit was chosen"
value: "reduce monthly expense effort from ~40 min to under 10 min"
notes: "traces to Requirements 4, 9, 12, and 21; the Expense_System is Projector PSA or a corporate web expense portal"
```

```yaml
id: STORY-005
capability_ref: CAP-05-comms-triage
actor: consultant
trigger: "An email or chat message addressed to the user goes unanswered"
as_is: "user scans inbox and chat manually, several messages slip past the response window"
friction:
  - "no view of what is actually waiting on the user"
  - "client sponsors and delivery leads look the same as everyone else"
  - "replies sent elsewhere still show as outstanding"
improvement_options:
  - "nudge on direct email and chat left unanswered past a working-hours window"
  - "rank stakeholders named in active client and project manifests as VIP"
  - "rank by detected deadlines, direct questions, and age"
  - "close the nudge when a reply is sent outside Atom"
acceptance_criteria:
  - "an unanswered direct email past its window produces a nudge"
  - "an unanswered chat direct message or mention past its window produces a nudge"
  - "a message from a manifest sponsor, main contact, TDM, or dev lead ranks as VIP"
  - "nudges with identical recorded attributes always rank in the same order"
  - "a thread marked No Reply Needed produces no nudge until a new direct follow-up arrives"
  - "a reply sent outside Atom closes the nudge within 5 minutes"
value: "keep outstanding direct messages answered within the chosen response window"
notes: "traces to Requirements 10, 13, and 21"
```

```yaml
id: STORY-006
capability_ref: CAP-06-draft-responses
actor: consultant
trigger: "A nudge shows a message that needs a reply"
as_is: "user writes every reply from scratch, ~4 min per routine message"
friction:
  - "routine replies repeat the same content"
  - "scheduling replies need a manual calendar check"
  - "assistant drafts do not sound like the user"
improvement_options:
  - "generate a reply draft from the thread history"
  - "ground proposed meeting times in actual free/busy availability"
  - "match the user's British English style with an optional tone override"
  - "hold every draft for explicit approval before sending"
acceptance_criteria:
  - "a requested draft appears in the review queue within 15 seconds"
  - "proposed meeting times fall within working hours"
  - "proposed meeting times are free in the calendar"
  - "the draft cites the source messages used"
  - "an edited draft sends the edited text"
  - "no message is sent without approval of that specific draft version"
  - "a failed send returns the draft to the review queue with the error reason"
value: "cut routine reply time from ~4 min to under 1 min"
notes: "traces to Requirements 11 and 12; autonomous sending is explicitly out of scope"
```

```yaml
id: STORY-007
capability_ref: CAP-07-cross-platform
actor: consultant
trigger: "User switches between Windows workstation, MacBook, iPhone, and desk companion during the day"
as_is: "assistant tooling lives on one machine, work does not follow the user"
friction:
  - "no access to the queue away from the desk"
  - "state diverges between devices"
  - "no usable behaviour without a network connection"
improvement_options:
  - "ship installable clients for Windows, macOS, and iPhone"
  - "synchronize queue, nudge state, mappings, and settings across devices"
  - "keep reading, capture, and receipt intake working while offline"
acceptance_criteria:
  - "clients install and run on the three supported platforms"
  - "a change on one client reaches the others within 15 seconds"
  - "a change reaches a locally paired companion within 5 seconds"
  - "cached notes and drafts remain readable while offline"
  - "queued actions process in creation order when connectivity returns"
value: "the same queue and state available on every device the user carries"
notes: "traces to Requirements 1, 14, and 15"
```

```yaml
id: STORY-008
capability_ref: CAP-08-brand-identity
actor: consultant
trigger: "User looks for Atom in a dock, taskbar, home screen, or on the desk"
as_is: "no identity exists for the assistant"
friction:
  - "nothing to recognise at a glance"
  - "no visual signal that the assistant is working"
improvement_options:
  - "adopt a glossy minimalist face with two expressive eyes as icon, in-app avatar, and companion face"
  - "animate the eyes and face colour while Atom is processing, recording, or navigating"
  - "supply light, dark, and tinted variants in every platform icon size"
acceptance_criteria:
  - "the avatar depicts a glossy rounded face with two expressive eyes"
  - "the avatar is the application icon on all three platforms"
  - "the eyes and face colour animate while a request is processing"
  - "the avatar meets a 3:1 contrast ratio against every background it appears on"
value: "one recognisable identity for Atom across desktop, mobile, and the desk companion"
notes: "traces to Requirements 17 and 24"
```

```yaml
id: STORY-009
capability_ref: CAP-09-companion-controls
actor: consultant
trigger: "A meeting starts, a nudge arrives, or UI_Navigator is driving the screen while the user's attention is elsewhere"
as_is: "user finds the right window to start a capture, clear a nudge, or stop automation, ~25 s per action"
friction:
  - "every small control costs a context switch to a screen"
  - "meeting capture started late or forgotten entirely"
  - "stopping automation depends on reaching the keyboard or mouse"
improvement_options:
  - "start, pause, and stop recording from physical controls on the companion"
  - "snooze and cycle nudges with the rotary encoder and touchscreen"
  - "halt UI_Navigator with a dedicated stop button over the local link"
  - "keep every approval except recording consent on a client with a full review surface"
acceptance_criteria:
  - "a companion capture records no audio before the second consent confirmation"
  - "a companion control pauses an active capture"
  - "a companion control stops an active capture"
  - "holding the record button for 2 seconds stops an active capture"
  - "a snooze on the companion reaches the service within 5 seconds"
  - "a Stop_Button press halts UI_Navigator within 200 ms"
  - "the Stop_Button halts UI_Navigator while the Atom_Service is unreachable"
  - "a Stop_Button press while UI_Navigator is idle leaves an active capture recording"
  - "an approval request bearing a companion certificate is denied"
value: "reduce a small control action from ~25 s and a context switch to one press"
notes: "traces to Requirements 4, 5, 19, and 22; companion voice control is future scope"
```

```yaml
id: STORY-010
capability_ref: CAP-10-companion-presence
actor: consultant
trigger: "User is focused on the monitor and wants to know what Atom is doing"
as_is: "Atom exists only inside application windows, state is visible only when a window is open"
friction:
  - "no ambient signal that Atom is working, recording, or stalled"
  - "checking for nudges breaks monitor focus"
  - "a device in view of colleagues risks showing private content"
improvement_options:
  - "render the animated atom face on the companion display with named face states"
  - "mirror the face state as an LED ring colour"
  - "show concise nudge headers with a subtle chime outside quiet hours"
  - "keep the recording and automation indications visible over every other state"
acceptance_criteria:
  - "the companion animates the avatar at 30 frames per second or higher"
  - "the LED ring shows a distinct colour for each face state"
  - "the LED ring shows a distinct lit-segment pattern for each face state"
  - "the recording indication stays visible while any capture is active"
  - "the PRESS TO STOP prompt stays visible while UI_Navigator is active"
  - "a nudge header omits message body text"
  - "private previews reduce the nudge header to its type"
  - "the client shows the online state of each companion"
  - "the client shows the age of each companion's last health report"
value: "Atom's state readable from across the desk without opening a window"
notes: "traces to Requirements 3, 19, 23, and 24"
```

```yaml
id: STORY-011
capability_ref: CAP-11-kiro-workspace
actor: consultant
trigger: "A new client project code appears as Booked in Projector or the user starts a new SoW"
as_is: "user copies the client template by hand, retypes manifest fields, and pastes notes into Kiro, estimated ~20 min per client plus ~5 min per meeting"
friction:
  - "manifests drift from Projector bookings"
  - "approved notes and timesheets never reach the Kiro workspace"
  - "confidential client files risk being committed to GitHub"
improvement_options:
  - "onboard a client from the template with typed, quote-safe manifests"
  - "materialize approved notes, actions, transcripts, time logs, and expenses into .kiro/.local/Clients/"
  - "verify .gitignore, untracked paths, and guard hooks before every write"
acceptance_criteria:
  - "onboarding creates the full template tree under .kiro/.local/Clients/<Client_Slug>/"
  - "projector codes read back from manifests as identical zero-padded strings"
  - "an approved meeting note appears in Notes/ as Markdown with frontmatter"
  - "an action item ticked in Kiro IDE syncs back to Atom"
  - "a commit containing a path under .kiro/.local/ is rejected by the guard hook"
  - "no artifact is written while full-disk encryption is inactive"
value: "Kiro IDE holds current client context with no manual copying and no leak to GitHub"
notes: "traces to Requirements 3, 12, and 21; baselines are estimates pending user confirmation"
```

## Assumptions and Open Questions

The following values and decisions keep the requirements testable. Confirm or correct each one.

### Assumptions

1. **Google Workspace surface**: Calendar, Gmail, and Google Chat are in scope. Drive, Meet recordings, and Docs are out of scope for the first release.
2. **Sending is never automatic**: Atom composes and queues, and the user approves every send and every UI_Navigator entry. Requirements 11 and 12 encode this rule.
3. **Meeting audio capture**: Atom records device audio on the capturing device rather than joining meetings as a participant bot.
4. **Single user**: one account owner, no shared team queue, no delegated access.
5. **Baselines and targets**: the time figures in the story map are estimates. Real baselines will firm up the value targets.
6. **Platform floors**: Windows 11 22H2, macOS 14.2 (the floor for CoreAudio process taps), iOS 17, and `ESP-IDF` v6.x. ESP-IDF release/v6.0 and release/v6.1 both carry `Mbed TLS` 4.1.x, an LTS branch supported until at least March 2029, so the Requirement 1 and Requirement 3 floors are consistent. iPhone distribution is assumed through the App Store.
7. **Accuracy targets and language**: transcription is specified for British English at a 10 percent word error rate, and receipt field confidence uses a 0.8 threshold. Additional languages are out of scope for the first release.
8. **Defaults taken from the source requirements**: Lead_Time 10 minutes, calendar change handling 2 minutes, sync propagation 15 seconds (5 seconds to a locally paired Atom_Companion), Nudge clearance 15 seconds, companion animation 30 frames per second, Meeting audio retention period 14 days, daily target 8.0 hours, and response windows of 4 Working_Hours for chat and 24 Working_Hours for email.
9. **Recording consent**: Atom provides the consent notice and the visible indicators. Compliance with recording-consent law, including two-party-consent jurisdictions, remains the user's responsibility.
10. **Client template schema**: the template files at `.kiro/.local/Clients/Template/` are empty, so the Requirement 21 key lists define the manifest schema.
11. **Designated_Workstation**: one Atom_Desktop both holds the Kiro_Workspace and runs Navigator_Jobs, reading the source requirements' "designated Atom_Desktop" and "designated corporate workstation" as the same device.

### Decisions the user can overturn

12. **R1 OAuth token custody**: secrets held on Atom_Clients (session credentials, mTLS private keys, the Vault_Key) live only in host hardware keystores (Requirement 3 criterion 5). The Google OAuth refresh tokens the service agents need live in the Atom_Service Token_Vault, are never transmitted to the Atom_Companion, and are purged under Requirement 2 criterion 7. The zero-knowledge guarantee covers Vault_Artifacts, not the tokens the agents run on.
13. **R2 encrypt-only key**: the Vault_Wrapping_Key lets the Atom_Service and the Atom_Companion encrypt artifacts they cannot later read. The mechanism is left to design.
14. **R3 companion key material**: the Atom_Companion receives the Wi-Fi credential, its Device_Certificate, and the Vault_Wrapping_Key, never the Vault_Key, so a stolen companion cannot decrypt its own buffered audio (Requirement 3 criteria 9, 11, and 23).
15. **R4 server use of stored artifacts**: the Atom_Service reads a stored Vault_Artifact only from plaintext an Atom_Client supplies for one zero-retention request (Requirement 3 criterion 13). This affects Requirement 7 criterion 3, Requirement 8 criterion 4, and Requirement 11 criteria 1, 2, and 18.
16. **R5 companion approval authority**: the Atom_Companion grants no Approval other than recording consent, enforced on the device and at the Atom_Service (Requirement 19 criteria 29 through 31).
17. **R6 companion storage**: with no microSD card, at least 90 minutes of 16 kHz mono capture must fit in vault-encrypted on-board flash beside two OTA partitions (Requirement 19 criterion 20). Raw PCM (about 173 MB for 90 minutes) cannot fit. Compressed speech near 12 kbps (about 8.1 MB) fits with little headroom. While online, the companion streams chunks instead of filling the buffer.
18. **R7 kill switch**: the dedicated Stop_Button, or any touch or encoder press, stops the UI_Navigator over the local BLE or LAN link, independent of the touchscreen and the Atom_Service, within 200 milliseconds of the physical press (Requirement 4 criterion 23, Requirement 19 criteria 25 and 26).
19. **R8 account deletion**: account deletion erases Audit_Log entries within 24 hours (Requirement 16 criterion 12). The earlier rule retaining the Audit_Log for 24 months after deletion is withdrawn. The 24-month retention applies while the account exists.
20. **R9 Note_Serializer**: strict round-trip properties stay, unmapped body content is kept verbatim in the free-text element, and non-conforming frontmatter is rejected with the first non-conforming line (Requirement 6 criteria 11 through 15).
21. **R10 Nudge ranking**: VIP elevation from active manifests and AI-detected deadlines and questions are recorded on the Nudge, and Nudge_Rank is a deterministic function of recorded attributes (Requirement 10 criteria 6 through 9).
22. **R11 timecard overlap**: overlapping attended meetings are flagged for a proportional split or a user choice, and no minute is attributed to more than one Timecard_Line (Requirement 7 criteria 7 and 8).
23. **R12 companion firmware signatures**: ESP32-S3 Secure Boot v2 uses `RSA-3072` `RSA-PSS` with `SHA-256`, fixed in the ROM, with no `ECDSA` or `Ed25519` option. The boot chain uses Secure Boot v2, and the Atom_Security_Profile `Ed25519` or `ECDSA P-256` signature applies additionally to OTA manifests (Requirement 3 criteria 19 and 20).
24. **R13 UI automation safety**: content read from email, chat, calendar descriptions, receipts, and screens is untrusted (Requirement 12 criterion 8); the UI_Navigator stays within the Navigator_Allow_List (Requirement 4 criteria 2 and 3) and captures the target window alone (criterion 4); a cancellable, deferrable countdown of 10 seconds by default, configurable under Requirement 18 criterion 11, precedes input control, and no job starts while the Atom_Desktop is screen sharing or recording (Requirement 4 criteria 10 through 13); a queued job not started within 24 hours returns for re-approval (Requirement 4 criterion 14). The 10-second and 24-hour values are starting values.
25. **Sync conflict ordering**: Requirement 14 criterion 5 applies the latest edit timestamp, as the source requirements state, in place of the earlier rule that used the Atom_Service receipt timestamp, and now corrects each edit timestamp by the device's offset from the Atom_Service clock, measured to within 1 second at the most recent sync cycle that device completed before the change. The residual risk is offset drift between sync cycles, which can still pick the wrong winner for changes made close together. Confirm the edit-time rule.

### Open questions

26. **Companion voice (future scope)**: wake-word voice commands and spoken replies on the Atom_Companion are out of the first release.
27. **Codec and WER risk (R6)**: which codec and bitrate the companion uses, how much flash headroom remains beside two OTA partitions, and whether compressed room audio from one MEMS microphone still meets the 10 percent word error rate of Requirement 5 criterion 13.
28. **Plaintext metadata (R4)**: which artifact fields stay plaintext metadata available to the Atom_Service (candidates: `client_slug`, `projector_code`, `meeting_date`, `calendar_event_id`, duration), and which features degrade while no Atom_Client is online. Under Requirement 3 criterion 13, transcription of companion audio buffered offline waits until an Atom_Client is online to supply it, which delays the Requirement 5 criterion 12 bound for those captures.
29. **Vault_Key recovery**: the Vault_Key lives only on Atom_Clients, so losing or signing out of every Atom_Client makes all Vault_Artifacts unreadable. Requirement 14 criterion 12 warns before the last copy is wiped, and Requirement 3 criterion 35 states that no recovery path exists through the Atom_Service, an Atom_Companion, Google OAuth re-authentication, or sign-in on a new Atom_Client. Confirm that the first release offers no recovery or escrow mechanism.
30. **Intel Macs without a T2 chip**: macOS 14 supports some Intel Macs without a Secure Enclave (for example the 2019 iMac). Requirement 1 criterion 2 lets the Atom_Desktop install and run there, but Requirement 3 criterion 34 blocks sign-in on a device with neither a TPM 2.0 nor a Secure Enclave, and Requirement 3 criteria 5 and 6 refuse credential storage without one. Confirm whether those Macs are out of scope.
31. **Projector on macOS**: the Projector PSA desktop client is assumed Windows-only, so on macOS the UI_Navigator drives the Projector web app. Confirm.
32. **IT policy**: confirm that company IT policy permits UI automation of corporate systems such as Projector PSA and the expense portal.
33. **Screen-sharing detection**: Requirement 4 criterion 13 and Requirement 13 criteria 5 and 13 need the Atom_Desktop to detect active screen sharing, which operating systems expose unevenly across meeting apps.
34. **iOS background BLE**: iOS limits background BLE activity, which may interrupt the Atom_Mobile bridge of Requirement 1 criterion 9 while the app is suspended.
35. **Kiro IDE and git-ignored paths**: how Kiro IDE reads paths excluded by `.gitignore` (Requirement 21 criterion 10), whether through workspace settings or a local MCP bridge.
36. **Git guard limits**: Git hooks can be bypassed with `--no-verify` and redirected by `core.hooksPath`, and `.gitignore` does not untrack already-tracked files. Requirement 21 criteria 7 and 8 therefore check the effective hooks path and that no path under `.kiro/.local/` is tracked, but a determined commit can still bypass local hooks.
37. **Companion approvals on the touchscreen**: whether the Atom_Companion should ever approve items on its touchscreen, currently prohibited under R5.
38. **Number of companions**: Requirement 22 criterion 7 keeps the limit of 4 paired Atom_Companions per account. Confirm whether more than one companion is in scope for the first release, and whether Nudges go to every companion.
39. **All-day events in timesheets**: Requirement 7 criterion 6 keeps the earlier rule that no all-day event contributes Timecard_Line hours. The source requirements name only non-working all-day status banners, so a working all-day event such as a workshop is also excluded under this rule. Confirm.
40. **Private events recorded as time**: under Requirement 16 criterion 9 the record option produces an `Unassigned`, non-billable Timecard_Line with no Project Code, which Requirement 7 criterion 16 blocks from dispatch until the user assigns a code, because the Timesheet_System accepts no line without one. Confirm whether such time should go to an internal non-billable code configured once, so the timesheet can be approved without a manual assignment each week.

### Starting values to confirm

41. **BLE bridge bounds**: the Atom_Companion takes a BLE bridge route within 30 seconds of its direct Atom_Service connection dropping or failing, or of a bridging Atom_Client becoming reachable (Requirement 1 criterion 9), and moves to the next bridge, or to the `Offline` Face_State, within 60 seconds of the bridging Atom_Client stopping (Requirement 1 criterion 19).
42. **Firmware write limit**: a confirmed Atom_Companion firmware image not written to the inactive OTA partition within 30 minutes, excluding time held during a companion meeting capture, is not activated and the previous image keeps running (Requirement 1 criterion 16).
43. **Pointer stop threshold**: physical pointer movement stops the UI_Navigator only when its net displacement exceeds 5 logical pixels within any 500-millisecond interval, while a physical `Escape` press or pointer button press stops it with no threshold (Requirement 4 criterion 22).
44. **Vocabulary cap**: the custom transcription vocabulary holds at most 500 entries of at most 100 characters each, drawn from the manifest names and keywords of clients not archived, with name entries taking precedence over keyword entries (Requirement 5 criterion 9).
45. **Equal-share overlap split**: the default split for overlapping attended meetings gives each event in progress during an overlap interval an equal whole-minute share, with remainder minutes assigned one each in ascending order of event start time and then event identifier, and the user can attribute the whole interval to one event instead (Requirement 7 criterion 7).
46. **RSVP adjacency window**: an RSVP Nudge lists the busy, non-declined occurrences on the primary Google Calendar that overlap the invited occurrence, end 30 minutes or less before it starts, or start 30 minutes or less after it ends (Requirement 8 criterion 6), in place of the earlier rule that listed the events immediately before and after the invited event on the same day.
47. **Lead-time reminder exclusions**: no lead-time Urgent_Nudge is raised for all-day events, out-of-office, focus-time, or working-location entries, occurrences marked to show the user as free, or occurrences on calendars other than the user's primary Google Calendar (Requirement 8 criterion 3). The earlier rule that timed all-day event reminders from the start of Working_Hours is withdrawn.
48. **Receipt extraction bounds**: the Receipt_Extractor extracts the fields of a receipt within 30 seconds and accepts receipts of 10 megabytes or less, rejecting larger ones (Requirement 9 criteria 1 and 2).
49. **Duplicate look-back and merchant matching**: an Expense_Draft is checked against expense claims submitted in the 90 days before it enters the Review_Queue, and two normalized merchant names match when they differ by no more than 2 single-character insertions, deletions, or substitutions (Requirement 9 criterion 10).
50. **Communication Nudge raise bound**: the Nudge_Engine raises a communication Nudge within 5 minutes of its email or chat response window elapsing (Requirement 10 criteria 1 and 2).
51. **Style-learning sample**: style learning draws on no more than the 200 most recent messages the user sent in the channel of the draft within the 90 days before generation, and keeps the draft body word count between half and twice the median body word count of that sample (Requirement 11 criterion 5).
52. **Hourly Nudge maximum**: the hourly maximum of delivered Nudges that are not Urgent_Nudges defaults to 6, within a user-settable range of 1 to 20 (Requirement 13 criterion 9).
53. **Withheld Nudge release**: the Nudge_Engine begins delivering withheld Nudges within 5 minutes of Quiet_Hours ending or focus suppression ceasing to hold (Requirement 13 criterion 6).
54. **Superseded version retention**: the Sync_Engine retains each superseded sync version for 30 days after its supersession or discard, or until the user confirms deletion of the item, whichever comes first (Requirement 14 criterion 8).
55. **Offline capture storage floor**: an Atom_Client holding no Atom_Service connection records meeting audio to device storage only while its free storage is 500 MB or more, and cancels a capture not yet recording, or ends an active capture, when free storage is below 500 MB (Requirement 15 criteria 4 and 5).
56. **Queued transcription retention**: a queued transcription request is retained in device storage across Atom_Client restarts until it completes or 30 days pass since it was queued, whichever comes first (Requirement 15 criterion 6).
57. **Companion chunk erasure**: the Atom_Companion erases each uploaded audio chunk from flash within 10 seconds of the Atom_Service confirming that it has stored that chunk, and erases no chunk before that confirmation (Requirement 15 criterion 11).
58. **Private events default**: the preference for private events is set to ignore until the user sets it to record, so by default a Google Calendar event marked `Private` contributes no Timecard_Line hours (Requirement 16 criterion 8).
59. **Account deletion token bounds**: during account deletion, the Atom_Service retries each unconfirmed Google OAuth revocation at least once every 15 minutes and, where Google has neither confirmed the revocation nor reported the token invalid, purges that token from the Token_Vault 23 hours after receiving the deletion confirmation (Requirement 16 criterion 12).
60. **Client avatar frame rate**: the Atom_Client animates the Atom_Avatar at 24 frames per second or higher while Atom is processing an AI task, recording audio, or running the UI_Navigator (Requirement 17 criterion 7).
61. **Configurable countdown**: the countdown before the UI_Navigator takes input control lasts 10 seconds by default, can be set to a whole number of seconds from 10 to 120, or can be replaced by an explicit start with no time limit (Requirement 18 criterion 11).
62. **Companion consent limit and stop hold**: the recording-consent notice on the Atom_Companion cancels the meeting capture with no audio recorded unless the user confirms it within 15 seconds, and holding the record button for 2 seconds stops a meeting capture confirmed on the Atom_Companion, while a press released within 2 seconds pauses or resumes it (Requirement 19 criteria 14, 16, and 18).
63. **Encoder hold and action list timeout**: holding the rotary encoder for 1 second opens the Atom_Companion action list, a press released within 1 second acknowledges the displayed Nudge, and the action list closes with nothing applied after 10 seconds without input (Requirement 19 criterion 12).
64. **Default chime volume**: the retro chime plays at 50 percent of the maximum chime output by default, within a configurable range of 10 to 100 percent (Requirement 19 criterion 11).
65. **Default Working_Hours**: the Working_Hours default to Monday through Friday with daily target hours of 8.0 (40 hours per week) until the user sets different values (Requirement 20 criterion 1).
66. **Slug length limit**: each `<Client_Slug>` and `<Project_Slug>` is a single path component of 1 to 64 characters (Requirement 21 criterion 16).
67. **Companion certificate lifetime**: each companion Device_Certificate is valid for 90 days from its issue, and the Atom_Companion requests a replacement once 30 days or fewer of that validity remain (Requirement 22 criteria 5 and 19).
68. **Companion request rate limit**: the Atom_Service accepts at most 60 requests bearing one companion Device_Certificate in any rolling 60-second window, excluding the audio chunk uploads of an active meeting capture (Requirement 22 criterion 17).
69. **Post-update health window and rollback block**: updated Atom_Companion firmware that reaches no accepted Atom_Service connection within 5 minutes of its first start rolls back to the previously installed image, and a firmware version identifier rolled back 3 times is blocked from further activation (Requirement 23 criteria 1 and 10).
70. **Health report cadence and offline threshold**: the Atom_Companion sends a health report at least once every 60 seconds, and the Atom_Service records it as offline after 5 minutes without a health report (Requirement 23 criteria 3 and 5).
71. **Companion state update bound**: the Atom_Companion updates its display depiction, and its Status_Colour, within 300 milliseconds of a change of primary Face_State (Requirement 24 criteria 9 and 10).
