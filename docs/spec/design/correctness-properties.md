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

