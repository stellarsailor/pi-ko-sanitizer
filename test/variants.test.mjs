import assert from "node:assert/strict";
import { test } from "node:test";
import { processText, sanitize } from "../src/sanitize.ts";
import { traditionalForms } from "../src/variants.ts";

test("a simplified leak is read through its traditional spelling", () => {
  assert.deepEqual(sanitize("복구 复元 완료"), { text: "복구 복원 완료", count: 1 });
  assert.deepEqual(sanitize("이는 复制 완료"), { text: "이는 복제 완료", count: 1 });
});

test("a simplified leak glued to Korean words is read too", () => {
  assert.deepEqual(sanitize("리는 活跃해요"), { text: "리는 활약해요", count: 1 });
});

test("an ambiguous simplified character is read from its most common readings", () => {
  // 后台 could be later 대 or 태. The guess is logged, not hidden.
  const result = processText("이는 后台 기록입니다");
  assert.equal(result.text, "이는 후태 기록입니다");
  assert.equal(result.count, 1);
  assert.deepEqual(result.findings.map((f) => f.kind), ["zh-guess"]);
});

test("leaks mined from reply history are read", () => {
  assert.deepEqual(sanitize("索引을 만들었다"), { text: "색인을 만들었다", count: 1 });
  assert.deepEqual(sanitize("监控이 필요하다"), { text: "감시가 필요하다", count: 1 });
  assert.deepEqual(sanitize("正式版 문서"), { text: "정식판 문서", count: 1 });
  assert.deepEqual(sanitize("服务端 검증"), { text: "서버 검증", count: 1 });
});

test("a word the table does not hold is still read when every character has a reading", () => {
  const result = processText("표기 문제로 造字와 丢掉를 논했다");
  assert.equal(result.text, "표기 문제로 조자와 주도를 논했다");
  assert.deepEqual(result.findings.map((f) => f.text), ["造字", "丢掉"]);
});

test("code, inline code and URLs keep their simplified characters", () => {
  const text = "`复元` 변수와 https://예시.kr/复元 링크입니다.";
  assert.deepEqual(sanitize(text), { text, count: 0 });
  const fenced = "이렇게 하세요:\n```js\nconst 复元 = 1;\n```\n끝입니다.";
  assert.deepEqual(sanitize(fenced), { text: fenced, count: 0 });
});

test("traditionalForms lists the other spelling and keeps the original out", () => {
  assert.deepEqual(traditionalForms("后"), ["後"]);
  assert.deepEqual(traditionalForms("极"), ["極"]);
  assert.deepEqual(traditionalForms("分析"), []);
  assert.deepEqual(traditionalForms(""), []);
});

test("a run with too many ambiguous characters is not enumerated", () => {
  assert.deepEqual(traditionalForms("复复复复复复复复复复复复"), []);
});
