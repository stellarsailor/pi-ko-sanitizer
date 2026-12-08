import assert from "node:assert/strict";
import fs from "node:fs";
import { syncBuiltinESMExports } from "node:module";
import { test } from "node:test";

test("word tables back off on transient read failures and recover once readable", async (t) => {
  const realReadFileSync = fs.readFileSync;
  const realDateNow = Date.now;
  let now = 10_000;
  let failReads = true;
  let attempts = 0;

  Date.now = () => now;
  fs.readFileSync = (...args) => {
    const target = String(args[0]);
    if (target.endsWith(".tsv.gz")) {
      attempts++;
      if (failReads) {
        const err = new Error("EMFILE: too many open files");
        err.code = "EMFILE";
        throw err;
      }
    }
    return realReadFileSync(...args);
  };
  syncBuiltinESMExports();

  t.after(() => {
    Date.now = realDateNow;
    fs.readFileSync = realReadFileSync;
    syncBuiltinESMExports();
  });

  const { processText, sanitize } = await import("../src/sanitize.ts");
  const extraLexicon = [["桜木", "사쿠라기"]];

  // During an outage, direct simplified lexicon entries still work and missing
  // tables degrade gracefully instead of throwing or locking in empty state.
  assert.equal(sanitize("설정을 修改해야 합니다.").text, "설정을 수정해야 합니다.");
  assert.equal(sanitize("きっかけ: 우리말 본문입니다.").text, "きっかけ: 우리말 본문입니다.");
  assert.equal(sanitize("표를 調사하고 丢掉와 緩存과 资讯을 확인합니다.").text, "표를 調사하고 丢掉와 緩存과 资讯을 확인합니다.");
  assert.equal(processText("桜木과 櫻木과 樱木 이야기", { extraLexicon }).text, "사쿠라기와 櫻木과 樱木 이야기");
  assert.equal(sanitize("이는 后台 기록입니다").text, "이는 后台 기록입니다");
  assert.equal(attempts, 4);

  // Within the 5-second backoff window, callers do not hammer the filesystem.
  now = 14_999;
  assert.equal(sanitize("きっかけ: 우리말 본문입니다.").text, "きっかけ: 우리말 본문입니다.");
  assert.equal(sanitize("표를 調사하고 丢掉와 緩存과 资讯을 확인합니다.").text, "표를 調사하고 丢掉와 緩存과 资讯을 확인합니다.");
  assert.equal(attempts, 4);

  // Once the backoff expires and reads succeed, every table and derived index recovers.
  failReads = false;
  now = 15_000;
  assert.equal(sanitize("きっかけ: 우리말 본문입니다.").text, "계기: 우리말 본문입니다.");
  assert.equal(sanitize("표를 調사했습니다.").text, "표를 조사했습니다.");
  assert.equal(sanitize("이는 后台 기록입니다").text, "이는 후태 기록입니다");
  assert.equal(sanitize("새 용어 丢掉를 추가했습니다.").text, "새 용어 주도를 추가했습니다.");
  assert.equal(sanitize("緩存과 資訊과 资讯과 复元을 확인합니다.").text, "캐시와 정보와 정보와 복원을 확인합니다.");
  assert.equal(
    processText("桜木과 櫻木과 樱木 이야기", { extraLexicon }).text,
    "사쿠라기와 사쿠라기와 사쿠라기 이야기",
  );
  assert.equal(attempts, 8);
});
