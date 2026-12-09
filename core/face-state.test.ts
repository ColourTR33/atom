import test from "node:test";
import assert from "node:assert/strict";
import { selectPrimaryFaceState, visibleOverlays, PRECEDENCE, type Conditions } from "./face-state.ts";

const keys: (keyof Conditions)[] = [
  "uiNavigator", "recording", "error", "offline", "nudgePending", "thinking", "quietHours",
];

test("Property 21: precedence + protected overlays over all 2^7 combinations", () => {
  for (let mask = 0; mask < (1 << keys.length); mask++) {
    const c: Conditions = {};
    keys.forEach((k, i) => { c[k] = (mask & (1 << i)) !== 0; });
    let exp = "idle";
    for (const s of PRECEDENCE) { if (s.cond && c[s.cond] === true) { exp = s.id; break; } }
    assert.equal(selectPrimaryFaceState(c), exp);
    const ov = visibleOverlays(c);
    assert.equal(ov.recordingHalo, c.recording === true);
    assert.equal(ov.pressToStop, c.uiNavigator === true);
  }
});

test("face-state: idle holds when no condition holds", () => {
  assert.equal(selectPrimaryFaceState({}), "idle");
});