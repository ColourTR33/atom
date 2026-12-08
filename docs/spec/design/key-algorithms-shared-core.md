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

