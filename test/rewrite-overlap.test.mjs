import test from "node:test";
import assert from "node:assert/strict";
import { applyEdits } from "../src/rewrite.ts";

test("overlapping rewrite spans do not corrupt the original offsets", () => {
  const edits = [
    { span: "任务", reading: "작업" },
    { span: "执行任务", reading: "실행 작업" },
  ];
  const result = applyEdits("执行任务.", edits, () => false);
  assert.equal(result.text, "실행 작업.");
  assert.equal(result.count, 1);
  assert.equal(result.rejected, 1);
});

test("longer rewrite wins at the same offset regardless of proposal order", () => {
  const result = applyEdits("执行任务.", [
    { span: "执行", reading: "실행" },
    { span: "执行任务", reading: "실행 작업" },
  ], () => false);
  assert.equal(result.text, "실행 작업.");
  assert.equal(result.count, 1);
});

test("separate repeated spans are still replaced", () => {
  const result = applyEdits("任务. 任务.", [{ span: "任务", reading: "작업" }], () => false);
  assert.equal(result.text, "작업. 작업.");
  assert.equal(result.count, 2);
});
