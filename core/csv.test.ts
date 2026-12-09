import test from "node:test";
import assert from "node:assert/strict";
import { csvEncode, csvParse, csvEncodeRow } from "./csv.ts";
import { forAll, int, randString } from "./_prop.ts";

test("csv: encodes commas, quotes, and newlines", () => {
  assert.equal(csvEncodeRow(["a", "b,c", "d\"e", "f\ng"]),
    "a,\"b,c\",\"d\"\"e\",\"f\ng\"");
});

test("Property 8: csvParse(csvEncode(table)) === table (300 cases)", () => {
  forAll(300, 8, (r) => {
    const rows = int(r, 1, 5);
    const cols = int(r, 1, 4);
    const t: string[][] = [];
    for (let i = 0; i < rows; i++) {
      const row: string[] = [];
      for (let j = 0; j < cols; j++) row.push(randString(r, 8));
      t.push(row);
    }
    return t;
  }, (t) => {
    assert.deepEqual(csvParse(csvEncode(t)), t);
  });
});