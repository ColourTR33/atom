import test from "node:test";
import assert from "node:assert/strict";
import { writeManifest, readManifest, ManifestError, type Node } from "./manifest.ts";
import { forAll, int, pick, bool, type Rng } from "./_prop.ts";

test("manifest: projector_code quoted; numbers and booleans bare", () => {
  const out = writeManifest({ schema_version: 1, projector_code: "00001234", billable: true, booked_weekly_hours: 37.5 });
  assert.match(out, /projector_code: "00001234"/);
  assert.match(out, /schema_version: 1\n/);
  assert.match(out, /billable: true\n/);
});

const codes = ["0", "00", "000", "1234", "00001234", "0000", "7", "0420690"];
const words = ["Consultant", "Dev", "Onsite", "Remote", "Acme", "alpha", "beta"];
const genManifest = (r: Rng) => ({
  schema_version: int(r, 1, 3),
  engagement_name: pick(r, words),
  projector_code: pick(r, codes),
  default_role: pick(r, words),
  booked_weekly_hours: pick(r, [10, 20, 37.5, 40]),
  billable: bool(r),
  calendar_keywords: Array.from({ length: int(r, 1, 3) }, () => pick(r, words)),
  delivery_team: {
    tdm: { name: pick(r, words), email: pick(r, words) + "@x.com" },
    dev_lead: { name: pick(r, words), email: pick(r, words) + "@y.com" },
  },
});

test("Property 6: projector_code string round-trips including leading zeros (300)", () => {
  forAll(300, 6, genManifest, (obj) => {
    const round = readManifest(writeManifest(obj as unknown as { [k: string]: Node }), "ProjectManifest.yaml");
    assert.deepEqual(round, obj);
    assert.equal(round.projector_code, obj.projector_code);
    assert.equal(typeof round.projector_code, "string");
  });
});

test("Property 7: unquoted projector_code rejected naming file and 1-based line", () => {
  const cases = [
    { text: "schema_version: 1\nprojector_code: 00001234\n", line: 2 },
    { text: "a: \"x\"\nb: \"y\"\nprojector_code: 42\n", line: 3 },
    { text: "project:\n  engagement_name: \"E\"\n  projector_code: 007\n", line: 3 },
  ];
  for (const { text, line } of cases) {
    assert.throws(() => readManifest(text, "ProjectManifest.yaml"),
      (e: unknown) => e instanceof ManifestError && e.file === "ProjectManifest.yaml" && e.line === line);
  }
  assert.doesNotThrow(() => readManifest("projector_code: \"00001234\"\n", "m.yaml"));
});