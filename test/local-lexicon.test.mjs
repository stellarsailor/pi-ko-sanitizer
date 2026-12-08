import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";

// The path is built from HOME at import time, so each case runs in its own process.
const entry = new URL("../src/pi-ko-sanitizer.ts", import.meta.url).href;
const script = `
  const { localLexicon } = await import(${JSON.stringify(entry)});
  process.stdout.write(JSON.stringify(localLexicon() ?? null));
`;

function read(home) {
  return JSON.parse(execFileSync(process.execPath, ["--input-type=module", "--experimental-strip-types", "-e", script], {
    env: { ...process.env, HOME: home },
    encoding: "utf8",
  }));
}

test("the local names file is read when present, and a broken one is ignored", (t) => {
  const home = mkdtempSync(join(tmpdir(), "ko-sanitizer-"));
  t.after(() => rmSync(home, { recursive: true, force: true }));
  assert.equal(read(home), null);
  const file = join(home, ".pi", "agent", "ko-sanitizer-lexicon.json");
  mkdirSync(join(home, ".pi", "agent"), { recursive: true });
  writeFileSync(file, JSON.stringify({ 山田太郎: "야마다 타로", 田中花子: "다나카 하나코" }));
  assert.deepEqual(read(home), [["山田太郎", "야마다 타로"], ["田中花子", "다나카 하나코"]]);
  writeFileSync(file, "{not json");
  assert.equal(read(home), null);
  // An entry with an empty key is not a name; it is skipped, not read.
  writeFileSync(file, JSON.stringify({ "": "ignored", 山田太郎: "야마다 타로" }));
  assert.deepEqual(read(home), [["山田太郎", "야마다 타로"]]);
});
