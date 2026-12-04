import assert from "node:assert/strict";
import { test } from "node:test";
import { processText, sanitize } from "../src/sanitize.ts";

// Synthetic cases only. Do not paste inputs or outputs from a real session.
test("the modern Korean word wins over the literal Hanja reading", () => {
  assert.equal(sanitize("이 工具를 열어 주세요.").text, "이 도구를 열어 주세요.");
  assert.equal(sanitize("结构를 다시 봐 주세요.").text, "구조를 다시 봐 주세요.");
  assert.equal(sanitize("响应이 늦습니다.").text, "응답이 늦습니다.");
  assert.equal(sanitize("请求를 보냈습니다.").text, "요청을 보냈습니다.");
  assert.equal(sanitize("发现이 늦었습니다.").text, "발견이 늦었습니다.");
  assert.equal(sanitize("限制을 풀었습니다.").text, "제한을 풀었습니다.");
});

test("spans the word table could not read are read now", () => {
  const result = sanitize("数据를 모으고 分析한 뒤에 逻辑을 세웁니다.");
  assert.deepEqual(result, { text: "데이터를 모으고 분석한 뒤에 로직을 세웁니다.", count: 3 });
  assert.equal(sanitize("超时 뒤에 脚本을 고칩니다.").text, "타임아웃 뒤에 스크립트를 고칩니다.");
  assert.equal(sanitize("模板과 流程을 정했습니다.").text, "템플릿과 절차를 정했습니다.");
  assert.equal(sanitize("校验가 끝났습니다.").text, "검증이 끝났습니다.");
});

test("a particle riding on a Han token is repaired", () => {
  // 讨论 and 集团 are in no curated entry, so this exercises the word-table path:
  // without the repair the output kept 토론를 and 집단를.
  assert.equal(sanitize("讨论를 열었습니다.").text, "토론을 열었습니다.");
  assert.equal(sanitize("集团를 정리했습니다.").text, "집단을 정리했습니다.");
  assert.equal(sanitize("会议는 취소됐습니다.").text, "회의는 취소됐습니다.");
});

test("traditional spelling takes the same modern word", () => {
  assert.equal(sanitize("結構를 바꿉니다.").text, "구조를 바꿉니다.");
  assert.equal(sanitize("數據를 모읍니다.").text, "데이터를 모읍니다.");
  assert.equal(sanitize("風險이 큽니다.").text, "위험이 큽니다.");
});

test("a leak attached to a Korean word is read as well", () => {
  assert.equal(processText("설정을 修改한 뒤 数据를 지웁니다.").text, "설정을 수정한 뒤 데이터를 지웁니다.");
});
