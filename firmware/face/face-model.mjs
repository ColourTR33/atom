// Canonical companion Face_State model — the single source of truth for the
// Atom_Companion display (Requirements 17 and 24). The browser preview, the
// Rust atom-core (tasks.md task 3.20), and the C firmware (tasks.md task 12.4)
// all render from this model; the contract vectors (tasks.md task 12.5) are
// generated from it. Pure data and pure functions, no DOM, so Node can test it.

export const NUM_LEDS = 12;

// Face_States in the fixed precedence order of Requirement 24 criterion 3,
// highest first. `cond` is the input condition that selects the state; Idle
// holds when no other condition holds.
export const STATES = [
  { id: "ui_navigator", label: "UI_Navigator Active", cond: "uiNavigator",
    nucleus: { brow: "furrow", eyes: "narrow", mouth: "flat" }, orbitSeconds: 3,
    led: { color: "#6C4AB6", segments: [0, 3, 6, 9] } },
  { id: "recording", label: "Meeting Recording", cond: "recording",
    nucleus: { brow: "raise", eyes: "wide", mouth: "o" }, orbitSeconds: 10,
    led: { color: "#D7263D", segments: [0,1,2,3,4,5,6,7,8,9,10,11] } },
  { id: "error", label: "Error", cond: "error",
    nucleus: { brow: "furrow", eyes: "wide", mouth: "frown" }, orbitSeconds: 1.5,
    led: { color: "#F46036", segments: [0,2,4,6,8,10] } },
  { id: "offline", label: "Offline", cond: "offline",
    nucleus: { brow: "flat", eyes: "closed", mouth: "flat" }, orbitSeconds: null,
    led: { color: "#9AA0A6", segments: [0, 6] } },
  { id: "nudge_pending", label: "Nudge Pending", cond: "nudgePending",
    nucleus: { brow: "raise", eyes: "wide", mouth: "smile" }, orbitSeconds: 6,
    led: { color: "#F5A623", segments: [0, 4, 8] } },
  { id: "thinking", label: "Thinking / Syncing", cond: "thinking",
    nucleus: { brow: "flat", eyes: "up", mouth: "flat" }, orbitSeconds: 0.8,
    led: { color: "#2E86DE", segments: [0, 1, 2, 3, 4] } },
  { id: "quiet_hours", label: "Quiet_Hours", cond: "quietHours",
    nucleus: { brow: "flat", eyes: "closed", mouth: "zzz" }, orbitSeconds: 24,
    led: { color: "#3B3561", segments: [0] } },
  { id: "idle", label: "Idle", cond: null,
    nucleus: { brow: "flat", eyes: "open", mouth: "smile" }, orbitSeconds: 14,
    led: { color: "#4CAF83", segments: [1, 3, 5, 7, 9, 11] } },
];

export const BY_ID = Object.fromEntries(STATES.map((s) => [s.id, s]));

function activeSet(conditions) {
  if (conditions instanceof Set) return conditions;
  if (Array.isArray(conditions)) return new Set(conditions);
  return new Set(Object.keys(conditions || {}).filter((k) => conditions[k]));
}

function range(lo, hi) {
  const out = [];
  for (let i = lo; i < hi; i++) out.push(i);
  return out;
}

// Requirement 24 criterion 3: exactly one primary Face_State, the first whose
// condition holds in precedence order; Idle when none hold.
export function selectPrimary(conditions) {
  const active = activeSet(conditions);
  for (const s of STATES) if (s.cond && active.has(s.cond)) return s;
  return BY_ID.idle;
}

// Requirement 24 criteria 4/12/20: the recording halo and the PRESS TO STOP
// prompt show whenever their condition holds, whatever the primary is.
export function visibleOverlays(conditions) {
  const active = activeSet(conditions);
  return { recording: active.has("recording"), pressToStop: active.has("uiNavigator") };
}

// Requirement 24 criterion 5: under an overlay primary, every other holding
// Face_State shows as a badge (excluding the two protected overlays themselves).
export function badges(conditions) {
  const active = activeSet(conditions);
  const primary = selectPrimary(conditions);
  if (primary.id !== "ui_navigator" && primary.id !== "recording") return [];
  const shown = new Set([primary.id, "recording", "ui_navigator"]);
  return STATES.filter((s) => s.cond && active.has(s.cond) && !shown.has(s.id)).map((s) => s.id);
}

// Requirement 24 criteria 6/7: the ring shows the primary's colour and pattern;
// when recording and UI_Navigator both hold, it splits into two arcs.
export function ledPlan(conditions) {
  const active = activeSet(conditions);
  if (active.has("recording") && active.has("uiNavigator")) {
    const half = NUM_LEDS / 2;
    return { mode: "split", arcs: [
      { color: BY_ID.recording.led.color, segments: range(0, half) },
      { color: BY_ID.ui_navigator.led.color, segments: range(half, NUM_LEDS) },
    ] };
  }
  const p = selectPrimary(conditions);
  return { mode: "single", color: p.led.color, segments: p.led.segments.slice() };
}