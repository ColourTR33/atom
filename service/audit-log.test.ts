import test from "node:test";
import assert from "node:assert/strict";
import { WormLog, WormError } from "./audit-log.ts";

test("WormLog: append-only; modify and delete are refused", () => {
  const log = new WormLog<{ seq: number; note: string }>();
  log.append({ seq: 1, note: "a" });
  log.append({ seq: 2, note: "b" });
  assert.equal(log.count(), 2);
  assert.throws(() => log.modify(), WormError);
  assert.throws(() => log.delete(), WormError);
});

test("WormLog: appended entries are frozen and copies are detached", () => {
  const log = new WormLog<{ seq: number; note: string }>();
  const e = log.append({ seq: 1, note: "a" });
  assert.throws(() => { (e as { note: string }).note = "x"; }, TypeError);
  assert.equal(log.all()[0].note, "a");
  assert.equal(log.count(), 1);
});