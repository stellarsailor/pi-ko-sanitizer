import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { loadExtension } from "./load-pi.mjs";

const home = mkdtempSync(join(tmpdir(), "ko-sanitizer-pi-"));
process.env.HOME = home;
after(() => rmSync(home, { recursive: true, force: true }));

const loaded = await loadExtension();

test("Pi loads the extension, rewrites replies, and protects code", async () => {
  assert.deepEqual(loaded.errors, []);
  const extension = loaded.extensions[0];
  assert.deepEqual([...extension.handlers.keys()], ["message_end"]);
  const handler = extension.handlers.get("message_end")[0];
  const content = [{ type: "text", text: "설정을 修改해야 합니다.\n```js\nconst 使用=1;\n```" }];
  const result = await handler({ message: { role: "assistant", content } }, {});
  assert.equal(result.message.content[0].text, "설정을 수정해야 합니다.\n```js\nconst 使用=1;\n```");
});

test("Pi message with nothing to replace is returned untouched", async () => {
  const handler = loaded.extensions[0].handlers.get("message_end")[0];
  const content = [{ type: "text", text: "정상 답변입니다." }];
  assert.equal(await handler({ message: { role: "assistant", content } }, {}), undefined);
});

test("terms requested in plain-string and structured user messages stay protected", async () => {
  const handler = loaded.extensions[0].handlers.get("message_end")[0];
  for (const userContent of [
    "修改라는 표현은 어떤 뜻인가요?",
    [null, { type: "image", data: "", mimeType: "image/png" }, { type: "text", text: "修改라는 표현은 어떤 뜻인가요?" }],
  ]) {
    const ctx = {
      sessionManager: {
        getBranch: () => [
          { message: { role: "user", content: userContent } },
          { message: { role: "assistant", content: [{ type: "text", text: "이전 답변" }] } },
        ],
      },
    };
    const content = [{ type: "text", text: "질문하신 修改는 그대로 두고 使用만 교정합니다." }];
    const result = await handler({ message: { role: "assistant", content } }, ctx);
    assert.equal(result.message.content[0].text, "질문하신 修改는 그대로 두고 사용만 교정합니다.");
  }
});
