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

