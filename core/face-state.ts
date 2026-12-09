// Face_State precedence + protected overlays (atom-core task 3.20; Req 24.3/24.4/24.12;
// Property 21). The canonical cross-platform model the companion firmware mirrors.

export type FaceStateId =
  | "ui_navigator" | "recording" | "error" | "offline"
  | "nudge_pending" | "thinking" | "quiet_hours" | "idle";

export interface Conditions {
  uiNavigator?: boolean;
  recording?: boolean;
  error?: boolean;
  offline?: boolean;
  nudgePending?: boolean;
  thinking?: boolean;
  quietHours?: boolean;
}

// Req 24.3: deterministic total precedence order, highest first; Idle holds otherwise.
export const PRECEDENCE: ReadonlyArray<{ id: FaceStateId; cond: keyof Conditions | null }> = [
  { id: "ui_navigator", cond: "uiNavigator" },
  { id: "recording", cond: "recording" },
  { id: "error", cond: "error" },
  { id: "offline", cond: "offline" },
  { id: "nudge_pending", cond: "nudgePending" },
  { id: "thinking", cond: "thinking" },
  { id: "quiet_hours", cond: "quietHours" },
  { id: "idle", cond: null },
];

export function selectPrimaryFaceState(c: Conditions): FaceStateId {
  for (const s of PRECEDENCE) {
    if (s.cond === null) return s.id;
    if (c[s.cond] === true) return s.id;
  }
  return "idle";
}

export interface Overlays { recordingHalo: boolean; pressToStop: boolean; }

// Req 24.4/24.12: these overlays show whenever their condition holds, whatever the primary.
export function visibleOverlays(c: Conditions): Overlays {
  return { recordingHalo: c.recording === true, pressToStop: c.uiNavigator === true };
}