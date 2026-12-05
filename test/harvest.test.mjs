import assert from "node:assert/strict";
import { test } from "node:test";
import { harvest } from "../scripts/harvest-leaks.mjs";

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

test("keeps guesses so a wrong reading can be reviewed", () => {
  const rows = harvest([line({ msg: "findings", findings: [{ kind: "zh-guess", text: "造字" }] })]);
  assert.deepEqual(rows.map(({ kind, text, count }) => [kind, text, count]), [["zh-guess", "造字", 1]]);
});
