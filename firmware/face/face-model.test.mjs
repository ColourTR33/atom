import { test } from "node:test";
import assert from "node:assert/strict";
import { STATES, BY_ID, NUM_LEDS, selectPrimary, visibleOverlays, badges, ledPlan } from "./face-model.mjs";

const CONDS = ["uiNavigator","recording","error","offline","nudgePending","thinking","quietHours"];

function* subsets(arr) {
  for (let mask = 0; mask < (1 << arr.length); mask++) {
    const s = [];
    for (let i = 0; i < arr.length; i++) if (mask & (1 << i)) s.push(arr[i]);
    yield s;
  }
}

test("eight states, idle last", () => {
  assert.equal(STATES.length, 8);
  assert.equal(STATES.at(-1).id, "idle");
});

test("selectPrimary is a deterministic total function over every subset (Property 21, Req 24.3)", () => {
  for (const sub of subsets(CONDS)) {
    const p = selectPrimary(sub);
    assert.ok(p && BY_ID[p.id], `no primary for ${sub}`);
    if (sub.length === 0) assert.equal(p.id, "idle");
    else assert.notEqual(p.id, "idle");
  }
});

test("precedence follows Requirement 24 criterion 3", () => {
  assert.equal(selectPrimary(["recording","error","nudgePending"]).id, "recording");
  assert.equal(selectPrimary(["error","offline","thinking"]).id, "error");
  assert.equal(selectPrimary(["quietHours","thinking"]).id, "thinking");
  assert.equal(selectPrimary(["uiNavigator","recording"]).id, "ui_navigator");
});

test("recording halo and PRESS TO STOP are never hidden (Req 24.4/24.12/24.20)", () => {
  for (const sub of subsets(CONDS)) {
    const ov = visibleOverlays(sub);
    assert.equal(ov.recording, sub.includes("recording"));
    assert.equal(ov.pressToStop, sub.includes("uiNavigator"));
  }
});

test("LED ring splits into two distinct arcs when recording and ui_navigator both hold (Req 24.7)", () => {
  const plan = ledPlan(["uiNavigator","recording"]);
  assert.equal(plan.mode, "split");
  assert.equal(plan.arcs.length, 2);
  const union = new Set([...plan.arcs[0].segments, ...plan.arcs[1].segments]);
  assert.equal(union.size, NUM_LEDS);
  assert.notEqual(plan.arcs[0].color, plan.arcs[1].color);
});

test("each state has a distinct colour, lit-segment pattern, and nucleus (Req 24.2/24.6)", () => {
  const colors = new Set(), patterns = new Set(), faces = new Set();
  for (const s of STATES) {
    colors.add(s.led.color);
    patterns.add(JSON.stringify([...s.led.segments].sort((a,b)=>a-b)));
    faces.add(JSON.stringify(s.nucleus));
    for (const seg of s.led.segments) assert.ok(seg >= 0 && seg < NUM_LEDS);
  }
  assert.equal(colors.size, 8, "colours must be distinct");
  assert.equal(patterns.size, 8, "lit-segment patterns must be distinct");
  assert.equal(faces.size, 8, "nucleus expressions must be distinct");
});

test("badges appear only under an overlay primary (Req 24.5)", () => {
  assert.deepEqual(badges(["thinking"]), []);
  assert.deepEqual(badges(["recording","offline"]).sort(), ["offline"]);
  assert.deepEqual(badges(["uiNavigator","recording","error"]).sort(), ["error"]);
});