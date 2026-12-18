import assert from "node:assert/strict";
import { test } from "node:test";
import { readCharByChar } from "../src/hanja.ts";
import { recentUserTexts } from "../src/pi-ko-sanitizer.ts";
import { askedSpans, diagnose, kanaTail, processText, sanitize } from "../src/sanitize.ts";
import { KOREAN_HANJA_VARIANTS } from "../src/variants.ts";
import { readWordTable } from "../src/word-data.ts";

// Synthetic cases only. Do not paste inputs or outputs from a real session.

// --- Phase 1: KS X 1001 glyph bridge, char-reading priority, guard/kind fixes ---

test("KS X 1001 variant bridge unlocks modern-glyph words in the 236k word table", () => {
  for (const [input, expected] of [
    ["사건의 真相을 확인했습니다.", "사건의 진상을 확인했습니다."],
    ["그의 清白을 밝혔습니다.", "그의 청백을 밝혔습니다."],
    ["문제를 即刻 처리했습니다.", "문제를 즉각 처리했습니다."],
    ["요청을 拒绝했습니다.", "요청을 거절했습니다."],
    ["신규 教育 과정을 열었습니다.", "신규 교육 과정을 열었습니다."],
    ["제품 产量이 늘었습니다.", "제품 산량이 늘었습니다."],
    ["화면의 青色을 바꿨습니다.", "화면의 청색을 바꿨습니다."],
  ]) {
    const res = processText(input);
    assert.equal(res.text, expected, input);
    assert.deepEqual(res.findings, [], `unexpected findings for ${input}`);
  }
});

test("every KOREAN_HANJA_VARIANTS entry bridges a dead modern glyph to an active table glyph", () => {
  const words = readWordTable("hanja").split("\n").map((row) => row.split("\t")[1]).filter(Boolean);
  const counts = new Map();
  for (const word of words) {
    for (const ch of new Set(word)) counts.set(ch, (counts.get(ch) ?? 0) + 1);
  }
  const seen = new Set();
  for (const [modern, korean] of KOREAN_HANJA_VARIANTS) {
    assert.equal([...modern].length, 1);
    assert.equal([...korean].length, 1);
    assert.notEqual(modern, korean);
    assert.ok(!seen.has(modern), `duplicate key: ${modern}`);
    seen.add(modern);
    assert.equal(counts.get(modern) ?? 0, 0, `${modern} already exists in hanja.tsv`);
    assert.ok((counts.get(korean) ?? 0) > 0, `${korean} missing from hanja.tsv`);
  }
});

test("simplified character fallback prefers word-table readings over archaic homographs", () => {
  assert.equal(readCharByChar("证"), "증");
  const res = processText("추가 证据를 확보했습니다.");
  assert.equal(res.text, "추가 증거를 확보했습니다.");
  assert.deepEqual(res.findings, []);
});

test("protected spans are neither rewritten nor falsely flagged", () => {
  // 造字 is in no word table, so it exercises the guarded fallback path.
  const protect = askedSpans("예시 용어 `造字를` 표기 확인");
  const res = processText("문장에 造字를 남깁니다.", { protect });
  assert.equal(res.text, "문장에 造字를 남깁니다.");
  assert.equal(res.count, 0);
  assert.deepEqual(res.findings, []);

  const gloss = processText("설명(造字를) 유지합니다.");
  assert.equal(gloss.text, "설명(造字를) 유지합니다.");
  assert.deepEqual(gloss.findings, []);
});

test("kana-bearing shinjitai spans classify as ja-unknown instead of ja-shinjitai", () => {
  const res = processText("현상은 같은同じ揺れ를 보입니다.");
  assert.equal(res.text, "현상은 같은同じ揺れ를 보입니다.");
  assert.deepEqual(res.findings.map((f) => f.kind), ["ja-unknown"]);
});

test("zh-guess findings record their rewritten output and fallback rule", () => {
  const single = processText("화면에 造字 항목이 있습니다.");
  assert.equal(single.findings.length, 1);
  assert.equal(single.findings[0].kind, "zh-guess");
  assert.equal(single.findings[0].out, "조자");
  assert.equal(single.findings[0].rule, "char");

  const partial = processText("로그: 内存清理 확인");
  assert.equal(partial.findings.length, 1);
  assert.equal(partial.findings[0].kind, "zh-guess");
  assert.equal(partial.findings[0].text, "清理");
  assert.equal(partial.findings[0].out, "청리");
  assert.equal(partial.findings[0].rule, "partial");
});

// --- Phase 2: Chinese function-word wrappers & connective/long-clause splitting ---

test("Chinese possessive, locative, negation, conjunction, polite, and aspect wrappers unwrap cleanly", () => {
  for (const [input, expected] of [
    ["변경 的实际 범위를 봅니다.", "변경 의 실제 범위를 봅니다."],
    ["설정 的影响이 큽니다.", "설정 의 영향이 큽니다."],
    ["현재 的状态를 기록합니다.", "현재 의 상태를 기록합니다."],
    ["추가 的证据를 첨부했습니다.", "추가 의 증거를 첨부했습니다."],
    ["이 항목 的最小 값입니다.", "이 항목 의 최소 값입니다."],
    ["새로운 的作品을 공개했습니다.", "새로운 의 작품을 공개했습니다."],
    ["이것은 可用的 옵션입니다.", "이것은 가용의 옵션입니다."],
    ["이것은 独有的 기능입니다.", "이것은 독유의 기능입니다."],
    ["범위 之外的 항목을 제외합니다.", "범위 이외의 항목을 제외합니다."],
    ["이것이 真正的 목적입니다.", "이것이 진정의 목적입니다."],
    ["처리 过程中 오류가 났습니다.", "처리 과정 중 오류가 났습니다."],
    ["대기 状态下에서 멈췄습니다.", "대기 상태 하에서 멈췄습니다."],
    ["오랜 记忆里 남아 있습니다.", "오랜 기억 속 남아 있습니다."],
    ["실행 结果是 정상입니다.", "실행 결과는 정상입니다."],
    ["오류 原因是 시간 초과입니다.", "오류 원인은 시간 초과입니다."],
    ["현재 情况是 안정적입니다.", "현재 상황은 안정적입니다."],
    ["이슈가 未发现 상태입니다.", "이슈가 미발견 상태입니다."],
    ["패키지가 未安装 상태입니다.", "패키지가 미설치 상태입니다."],
    ["작업이 未完成 상태입니다.", "작업이 미완성 상태입니다."],
    ["계정 和密码를 보관합니다.", "계정 및 비밀번호를 보관합니다."],
    ["계정和密码를 보관합니다.", "계정과 비밀번호를 보관합니다."],
    ["성능 效果和 안정성을 봅니다.", "성능 효과와 안정성을 봅니다."],
    ["설정을 请直接 확인하세요.", "설정을 직접 확인하세요."],
    ["새 항목을 添加了.", "새 항목을 추가됨."],
  ]) {
    const res = processText(input);
    assert.equal(res.text, expected, input);
    assert.deepEqual(res.findings, [], `unexpected findings for ${input}`);
  }
  // Real Hanja words starting/ending with wrapper chars still read from the word table.
  assert.equal(sanitize("설명이 的確합니다.").text, "설명이 적확합니다.");
  assert.equal(sanitize("세계 和平을 기원합니다.").text, "세계 화평을 기원합니다.");
});

test("leading connectives split cleanly before known nouns without breaking Hanja modifiers", () => {
  const res1 = processText("이유는 但是问题가 남아 있습니다.");
  assert.equal(res1.text, "이유는 하지만 문제가 남아 있습니다.");
  assert.deepEqual(res1.findings, []);

  const res2 = processText("여기서 如果失败면 재시도합니다.");
  assert.equal(res2.text, "여기서 만약 실패면 재시도합니다.");
  assert.deepEqual(res2.findings, []);

  // Existing Hanja-modifier behavior stays intact.
  assert.equal(sanitize("이것은 一般情况입니다.").text, "이것은 일반상황입니다.");
});

test("long clauses with a known-noun tail preserve the tail and flag only the leading char", () => {
  const res = processText("점검 결과 有两类问题需要修复 입니다.");
  assert.equal(res.text, "점검 결과 유두 가지문제필요수복 입니다.");
  assert.deepEqual(res.findings.map((f) => ({ kind: f.kind, text: f.text, rule: f.rule })), [
    { kind: "zh-guess", text: "有", rule: "partial" },
  ]);
});

// --- Phase 3: Japanese kana tails, expanded prose leaks, and session-scoped protection ---

test("kanaTail handles digraphs, sokuon, chouonpu, and tails up to 6 kana", () => {
  assert.deepEqual(kanaTail("シャ", "모", "를"), { text: "샤", trimPrev: 0 });
  assert.deepEqual(kanaTail("ティ", "파", "에"), { text: "티", trimPrev: 0 });
  assert.deepEqual(kanaTail("ッポ", "모", "가"), { text: "몹포", trimPrev: 1 });
  assert.deepEqual(kanaTail("ッキ", "모", "는"), { text: "목키", trimPrev: 1 });
  assert.deepEqual(kanaTail("ー", "모", "가"), null);
  assert.deepEqual(kanaTail("ミクー", "모", "가"), { text: "미쿠", trimPrev: 0 });
  assert.equal(sanitize("가상 인물 모모シャ에게 전달했습니다.").text, "가상 인물 모모샤에게 전달했습니다.");
  assert.equal(sanitize("가상 설정 옵プション을 켰습니다.").text, "가상 설정 옵푸숀을 켰습니다.");
});

test("expanded Japanese prose leaks and katakana technical loanwords convert cleanly", () => {
  for (const [input, expected] of [
    ["이 설정이 적용되지 않는 場合は 기본값을 씁니다.", "이 설정이 적용되지 않는 경우는 기본값을 씁니다."],
    ["지금 時点で 작업을 멈추고 로그를 봅니다.", "지금 시점에서 작업을 멈추고 로그를 봅니다."],
    ["차이는 아주 미세한 程度です.", "차이는 아주 미세한 정도입니다."],
    ["서버 側の 설정을 먼저 확인하세요.", "서버 쪽의 설정을 먼저 확인하세요."],
    ["요약하면 つまり 캐시가 비어 있습니다.", "요약하면 즉 캐시가 비어 있습니다."],
    ["해당 파일은 ここ에 저장됩니다.", "해당 파일은 여기에 저장됩니다."],
    ["불필요한 테스트 단계를 スキップ했습니다.", "불필요한 테스트 단계를 스킵했습니다."],
    ["이번 배포의 リリーススレッド를 확인하고 정리했습니다.", "이번 배포의 릴리스스레드를 확인하고 정리했습니다."],
  ]) {
    const res = processText(input);
    assert.equal(res.text, expected, input);
    assert.deepEqual(res.findings, [], `unexpected findings for ${input}`);
  }
  // Standalone uncurated katakana remains untouched and flagged ja-kana.
  assert.deepEqual(diagnose("함수는 テスト 를 통과했습니다").map((f) => f.kind), ["ja-kana"]);
});

test("session-scoped askedSpans protects CJK and kana terms from earlier turns", () => {
  // Turn 1 (earlier short message) names a synthetic Japanese artist and kana title;
  // Turn 2 (latest message) asks a follow-up without repeating them.
  const protect = askedSpans([
    "발매 순서대로 정리해 줘.",
    "가상 아티스트 花田風과 かざはな 앨범을 비교해 줘.",
  ]);
  const res = processText("花田風의 かざはな 앨범과 설정을 修改했습니다.", { protect });
  assert.equal(res.text, "花田風의 かざはな 앨범과 설정을 수정했습니다.");
  assert.equal(res.count, 1);
  assert.deepEqual(res.findings, []);

  // Earlier long messages protect only explicitly delimited terms, not incidental Hanja.
  const longProtect = askedSpans([
    "계속 설명해 줘.",
    "일반 문단입니다. ".repeat(60) + "인용 `花田風` 및 비인용 修改",
  ]);
  assert.equal(longProtect("花田風"), true);
  assert.equal(longProtect("修改"), false);
});

test("recentUserTexts collects recent user messages in reverse chronological order", () => {
  const ctx = {
    sessionManager: {
      getBranch: () => [
        { message: { role: "user", content: [{ type: "text", text: "첫 질문" }] } },
        { message: { role: "assistant", content: [{ type: "text", text: "첫 답변" }] } },
        { message: { role: "user", content: [{ type: "text", text: "둘째 질문" }] } },
        { message: { role: "assistant", content: [{ type: "text", text: "둘째 답변" }] } },
        { message: { role: "user", content: [{ type: "text", text: "셋째 질문" }] } },
      ],
    },
  };
  assert.deepEqual(recentUserTexts(ctx, 2), ["셋째 질문", "둘째 질문"]);
});
