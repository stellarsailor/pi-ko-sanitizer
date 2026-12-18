import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { test } from "node:test";
import { findingRecord, redact } from "../src/pi-ko-sanitizer.ts";

// Construct invalid credential-shaped inputs, not copies of any actual values.
const dummy = "fake".repeat(10);
const inputs = [
  `sk-${dummy}`,
  `ghp_${dummy}`,
  `glpat-${dummy}`,
  `xoxb-${dummy}`,
  `AKIA${dummy}`,
  `AIza${dummy}`,
  `ya29.${dummy}`,
  `eyJ${dummy}.fake.fake`,
  `demo_api_key=${dummy}`,
  `Authorization: Bearer ${dummy}`,
  `0000000000:AA${dummy}`,
];

test("credential-shaped strings are redacted without keeping the payload", () => {
  for (const input of inputs) {
    const output = redact(input);
    assert.match(output, /<redacted:/);
    assert.ok(!output.includes(dummy));
  }
});

test("ordinary text and reserved example URLs are not redacted", () => {
  for (const text of ["task_manager", "작업 이름을 입력하세요.", "https://example.test/status"]) {
    assert.equal(redact(text), text);
  }
});

test("findings are represented by a consistent fingerprint by default", () => {
  const entry = new URL("../src/pi-ko-sanitizer.ts", import.meta.url).href;
  const script = `
    const { findingRecord } = await import(${JSON.stringify(entry)});
    const finding = { kind: "zh-guess", text: "固化", out: "고화", rule: "char", why: "synthetic fixture" };
    process.stdout.write(JSON.stringify([findingRecord(finding), findingRecord(finding)]));
  `;
  const out = execFileSync(process.execPath, ["--input-type=module", "--experimental-strip-types", "-e", script], {
    env: { ...process.env, PI_KO_SANITIZER_LOG_TEXT: "" },
    encoding: "utf8",
  });
  const [record, repeat] = JSON.parse(out);
  assert.deepEqual(Object.keys(record).sort(), ["digest", "kind", "len"]);
  assert.equal(record.len, 2);
  assert.match(record.digest, /^[0-9a-f]{10}$/);
  assert.equal(record.digest, repeat.digest);
});

// PI_KO_SANITIZER_LOG_TEXT is read once at module load, so the raw-text branch is
// checked in a child process. That branch is the one the leak harvest depends on.
test("raw text logging keeps the span and guess output while redacting credentials", () => {
  const entry = new URL("../src/pi-ko-sanitizer.ts", import.meta.url).href;
  const secret = `sk-${"fake".repeat(10)}`;
  const script = `
    const { findingRecord } = await import(${JSON.stringify(entry)});
    process.stdout.write(JSON.stringify(findingRecord({
      kind: "zh-guess",
      text: "固化 " + ${JSON.stringify(secret)},
      out: "고화 " + ${JSON.stringify(secret)},
      rule: "char",
      why: "synthetic fixture",
    })));
  `;
  const out = execFileSync(process.execPath, ["--input-type=module", "--experimental-strip-types", "-e", script], {
    env: { ...process.env, PI_KO_SANITIZER_LOG_TEXT: "1" },
    encoding: "utf8",
  });
  const record = JSON.parse(out);
  assert.equal(record.kind, "zh-guess");
  assert.equal(record.rule, "char");
  assert.ok(record.text.startsWith("固化 "));
  assert.match(record.text, /<redacted:sk-f…/);
  assert.ok(!record.text.includes("fakefake"));
  assert.ok(record.out.startsWith("고화 "));
  assert.match(record.out, /<redacted:sk-f…/);
  assert.ok(!record.out.includes("fakefake"));
});
