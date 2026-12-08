import assert from "node:assert/strict";
import { test } from "node:test";
import { harvest, parseArgs } from "../scripts/harvest-leaks.mjs";

const line = (record) => JSON.stringify(record);

test("counts a repeated span and marks the ones already in the table", () => {
  const rows = harvest([
    line({ msg: "findings", findings: [{ kind: "zh-unknown", text: "没有" }, { kind: "zh-unknown", text: "没有" }] }),
    line({ msg: "findings", findings: [{ kind: "zh-unknown", text: "修改" }] }),
  ]);
  assert.deepEqual(rows.map(({ text, count, known }) => ({ text, count, known })), [
    { text: "没有", count: 2, known: false },
    { text: "修改", count: 1, known: true },
  ]);
});

test("ignores records without text and kinds nothing can be added for", () => {
  const rows = harvest([
    line({ msg: "reply", changed: 0 }),
    line({ msg: "findings", findings: [{ kind: "zh-unknown", len: 2, digest: "abc" }] }),
    line({ msg: "findings", findings: [{ kind: "cap-trip", text: "무시" }] }),
    "not json",
  ]);
  assert.deepEqual(rows, []);
});

test("a traditional or shinjitai spelling of a known word is known", () => {
  // Older logs can hold 緩存 or 數據, and the canonical key is what the table has.
  const rows = harvest([
    line({
      msg: "findings",
      findings: [
        { kind: "zh-unknown", text: "緩存" },
        { kind: "zh-unknown", text: "數據" },
        { kind: "zh-unknown", text: "没有" },
      ],
    }),
  ]);
  const known = new Map(rows.map(({ text, known }) => [text, known]));
  assert.equal(known.get("緩存"), true);
  assert.equal(known.get("數據"), true);
  assert.equal(known.get("没有"), false);
});

test("keeps guesses so a wrong reading can be reviewed", () => {
  const rows = harvest([line({ msg: "findings", findings: [{ kind: "zh-guess", text: "造字" }] })]);
  assert.deepEqual(rows.map(({ kind, text, count }) => [kind, text, count]), [["zh-guess", "造字", 1]]);
});

test("treats names in the local lexicon as already known across script variants", () => {
  const rows = harvest(
    [line({ msg: "findings", findings: [{ kind: "zh-guess", text: "櫻木" }, { kind: "zh-guess", text: "造字" }] })],
    [["桜木", "사쿠라기"]],
  );
  const known = new Map(rows.map(({ text, known }) => [text, known]));
  assert.equal(known.get("櫻木"), true);
  assert.equal(known.get("造字"), false);
});

test("parses harvest CLI options and rejects invalid counts", () => {
  assert.deepEqual(parseArgs([]), { min: 2, limit: 40 });
  assert.deepEqual(parseArgs(["--min", "1", "15"]), { min: 1, limit: 15 });
  assert.deepEqual(parseArgs(["--min=3"]), { min: 3, limit: 40 });
  assert.throws(() => parseArgs(["--min", "abc"]), /positive integer/);
  assert.throws(() => parseArgs(["0"]), /positive integer/);
  assert.throws(() => parseArgs(["--unknown"]), /Unknown option/);
});
