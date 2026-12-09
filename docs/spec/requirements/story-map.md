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

