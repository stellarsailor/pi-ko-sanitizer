import assert from "node:assert/strict";
import { existsSync, mkdtempSync, rmSync, writeFileSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { loadExtension } from "./load-pi.mjs";

const home = mkdtempSync(join(tmpdir(), "ko-sanitizer-off-"));
mkdirSync(join(home, ".pi", "agent"), { recursive: true });
writeFileSync(join(home, ".pi", "agent", "ko-sanitizer-lexicon.json"), JSON.stringify({ 山田太郎: "야마다 타로" }));
process.env.HOME = home;
process.env.PI_KO_SANITIZER_OFF = "1";
after(() => rmSync(home, { recursive: true, force: true }));

const loaded = await loadExtension();

test("PI_KO_SANITIZER_OFF=1 loads the package but leaves replies and logs untouched", async () => {
  assert.deepEqual(loaded.errors, []);
  const handler = loaded.extensions[0].handlers.get("message_end")[0];
  const content = [{ type: "text", text: "설정을 修改해야 합니다. 전 갤러리를覆盖 중이다." }];
  assert.equal(await handler({ message: { role: "assistant", content } }, {}), undefined);
  assert.equal(existsSync(join(home, ".pi", "agent", "logs")), false);
});
