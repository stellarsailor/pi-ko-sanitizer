import assert from "node:assert/strict";
import { test } from "node:test";
import { askedSpans, processText, sanitize } from "../src/sanitize.ts";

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

test("a leaked compound is read as the words it is made of", () => {
  // Reading the whole run at once gave 업무류정 and 착오처리; the halves are words.
  assert.equal(sanitize("어떤业务流程을 처리하는지 알려 주세요.").text, "어떤업무 절차를 처리하는지 알려 주세요.");
  assert.equal(sanitize("错误处理 방식을 정했습니다.").text, "오류처리 방식을 정했습니다.");
  assert.equal(sanitize("代码审查 결과입니다.").text, "코드검토 결과입니다.");
});

test("a compound with a learned phrase keeps the particle correct", () => {
  assert.equal(sanitize("会议记录를 보관합니다.").text, "회의 기록을 보관합니다.");
  assert.equal(sanitize("权限管理를 맡습니다.").text, "권한 관리를 맡습니다.");
});

test("a compound written whole now reads as its words", () => {
  const result = processText("系统架构를 그립니다.");
  assert.equal(result.text, "시스템 구조를 그립니다.");
  assert.deepEqual(result.findings, []);
});

test("spans mined from this machine's session files read as words", () => {
  assert.equal(sanitize("수백 ms以内 작업입니다.").text, "수백 ms이내 작업입니다.");
  assert.equal(sanitize("레포에 身子는 준비되어 있습니다.").text, "레포에 몸은 준비되어 있습니다.");
  assert.equal(sanitize("下一步는 이슈를 기다립니다.").text, "다음 단계는 이슈를 기다립니다.");
});

test("a name in the user's local file becomes Korean without shipping it in the package", () => {
  // Personal names belong in ~/.pi/agent/ko-sanitizer-lexicon.json, not in the
  // published table, so they arrive as injected data.
  const extraLexicon = [["山田太郎", "야마다 타로"], ["田中花子", "다나카 하나코"]];
  assert.equal(processText("山田太郎와 田中花子 이야기입니다.", { extraLexicon }).text, "야마다 타로와 다나카 하나코 이야기입니다.");
  // Without the file the same span still leaves no Han character behind.
  assert.equal(sanitize("山田太郎 이야기입니다.").text, "산전태낭 이야기입니다.");
});

test("a Hanja Korean name is read with word-initial dueum, with no table entry", () => {
  assert.equal(sanitize("盧武鉉 대통령입니다.").text, "노무현 대통령입니다.");
  assert.equal(sanitize("盧氏와 羅氏가 만났습니다.").text, "노씨와 나씨가 만났습니다.");
  assert.equal(sanitize("禮節을 지킵니다.").text, "예절을 지킵니다.");
});

test("a span seen once still earns an entry when a reading would be wrong", () => {
  assert.equal(sanitize("행사는 定居했습니다.").text, "행사는 정착했습니다.");
});

test("a Korean word after a Han span keeps its boundary", () => {
  // Reading the first character of the tail as a particle is what turned
  // 数据이다 into 데이터가다.
  assert.equal(sanitize("이 값은 数据이다.").text, "이 값은 데이터이다.");
  assert.equal(sanitize("이것은 代码이에요.").text, "이것은 코드이에요.");
  assert.equal(sanitize("설정이 修改가능합니다.").text, "설정이 수정가능합니다.");
  assert.equal(sanitize("앞의 文件가이드와 代码이전에 주의하세요.").text, "앞의 파일가이드와 코드이전에 주의하세요.");
  assert.equal(sanitize("이 按钮이나 저 代码이나 같습니다.").text, "이 버튼이나 저 코드이나 같습니다.");
});

test("로 and 으로 follow the final consonant of the replacement", () => {
  assert.equal(sanitize("새 文件으로 바꾸고 설정을 修改로 표시합니다.").text,
    "새 파일로 바꾸고 설정을 수정으로 표시합니다.");
});

test("a bracket earlier on the line does not protect a later span", () => {
  assert.equal(sanitize("참고(1)에서 (修改)가 발생했습니다.").text, "참고(1)에서 (수정)가 발생했습니다.");
  assert.equal(sanitize("개항(開港) 이후 (使用)를 확인하세요.").text, "개항(開港) 이후 (사용)를 확인하세요.");
});

test("an adverb keeps its Korean ending and a noun keeps its compound", () => {
  assert.equal(sanitize("이 방식이 可能합니다. 可能한 선택입니다.").text,
    "이 방식이 가능합니다. 가능한 선택입니다.");
  assert.equal(sanitize("完全한 정리와 特别한 조건과 主要한 원인입니다.").text,
    "완전한 정리와 특별한 조건과 주요한 원인입니다.");
  assert.equal(sanitize("一般적인 기준과 比较적 단순한 형태입니다.").text,
    "일반적인 기준과 비교적 단순한 형태입니다.");
  assert.equal(sanitize("必须적인 요소").text, "필수적인 요소");
});

test("the traditional spelling of a word needs no entry of its own", () => {
  assert.equal(sanitize("緩存과 代碼와 服務器와 數據庫와 內存과 錯誤處理입니다.").text,
    "캐시와 코드와 서버와 데이터베이스와 메모리와 오류처리입니다.");
});

test("a truncated Korean stem is not offered as a translation", () => {
  assert.equal(sanitize("문제를 避免해야 합니다.").text, "문제를 회피해야 합니다.");
});

test("a phrase attached to a Korean ending is read from the word table, and a nominal keeps 的", () => {
  // An adverb must not ride on a span that a Korean word follows: the word-table
  // reading wins (특별, 일반, 주요), not the phrase (특히, 일반적으로, 주로).
  assert.equal(sanitize("방식이 特别이에요.").text, "방식이 특별이에요.");
  assert.equal(sanitize("원인이 一般이지만 괜찮습니다.").text, "원인이 일반이지만 괜찮습니다.");
  assert.equal(sanitize("이유가 主要이므로 중요합니다.").text, "이유가 주요이므로 중요합니다.");
  assert.equal(sanitize("完全이해가 필요합니다.").text, "완전이해가 필요합니다.");
  assert.equal(sanitize("必须이수 과목입니다.").text, "필수이수 과목입니다.");
  assert.equal(sanitize("실행可能 파일입니다.").text, "실행가능 파일입니다.");
  assert.equal(sanitize("불完全 상태입니다.").text, "불완전 상태입니다.");
  assert.equal(sanitize("비一般 사례입니다.").text, "비일반 사례입니다.");
  // True nominals live in the noun table, so 的 and Korean particles attach.
  assert.equal(sanitize("我们的 목표와 他们的 의견과 这里的 분위기입니다.").text,
    "우리의 목표와 그들의 의견과 여기의 분위기입니다.");
  assert.equal(sanitize("원인이 什么입니까? 문제가 什么인가요?").text,
    "원인이 무엇입니까? 문제가 무엇인가요?");
  assert.equal(sanitize("성공 是否입니다.").text, "성공 여부입니다.");
  assert.equal(sanitize("이것은 用户的看法입니다.").text, "이것은 사용자의견해입니다.");
  // An adverb from the phrase table must not join a noun inside a compound.
  assert.equal(sanitize("이것은 一般情况입니다.").text, "이것은 일반상황입니다.");
  assert.equal(sanitize("그것이 主要原因입니다.").text, "그것이 주요원인입니다.");
  assert.equal(sanitize("여기는 特别注意가 필요합니다.").text, "여기는 특별주의가 필요합니다.");
  assert.equal(sanitize("그 문제를 完全解决했습니다.").text, "그 문제를 완전해결했습니다.");
  assert.equal(sanitize("결국 必须条件이 됩니다.").text, "결국 필수조건이 됩니다.");
});

test("a shinjitai lookup reaches the same entry as the dictionary spelling", () => {
  assert.equal(sanitize("関於 이 문제와 対於 저 문제").text, "관해 이 문제와 대해 저 문제");
  assert.equal(sanitize("経常 발생하는 현상").text, "자주 발생하는 현상");
  assert.equal(sanitize("変更前 설정을 확인하세요.").text, "변경 전 설정을 확인하세요.");
  // A name registered for one spelling is found under all of them.
  const extraLexicon = [["桜木", "사쿠라기"]];
  assert.equal(processText("桜木과 櫻木과 樱木 이야기", { extraLexicon }).text,
    "사쿠라기와 사쿠라기와 사쿠라기 이야기");
});

test("compound splitting keeps the traditional characters it reads", () => {
  // Canonicalizing the run before splitting turned 機上 (기상) into 机上 (궤상).
  const whole = processText("결과: 數據機上 처리");
  assert.equal(whole.text, "결과: 데이터기상 처리");
  assert.deepEqual(whole.findings, []);
  const hanja = processText("결과: 代碼鬪爭 발생");
  assert.equal(hanja.text, "결과: 코드투쟁 발생");
  assert.deepEqual(hanja.findings, []);
  // The guessed half keeps its original spelling in the report.
  const dried = processText("결과: 數據乾涸 현상");
  assert.equal(dried.text, "결과: 데이터건학 현상");
  assert.deepEqual(dried.findings.map(({ kind, text }) => ({ kind, text })), [
    { kind: "zh-guess", text: "乾涸" },
  ]);
  const desk = processText("결과: 內存檯面 확인");
  assert.equal(desk.text, "결과: 메모리대면 확인");
  assert.deepEqual(desk.findings.map(({ kind, text }) => ({ kind, text })), [
    { kind: "zh-guess", text: "檯面" },
  ]);
});

test("a guessed prefix of a compound takes the word-initial dueum", () => {
  assert.equal(sanitize("성능: 路由配置 확인").text, "성능: 노유설정 확인");
  assert.equal(sanitize("성능: 乱码问题 확인").text, "성능: 난마문제 확인");
  assert.equal(sanitize("성능: 离线缓存 확인").text, "성능: 이선캐시 확인");
});

test("a compound is read as words, and only the unknown root is reported", () => {
  const split = processText("로그: 缓存管理과 数据迁移과 模块化와 安全性 확인");
  assert.equal(split.text, "로그: 캐시관리와 데이터천이와 모듈화와 안전성 확인");
  assert.deepEqual(split.findings, []);
  // 清理 is in no table, so the half-split keeps 캐시 and reports the root once.
  const half = processText("로그: 内存清理과 日志清理 확인");
  assert.equal(half.text, "로그: 메모리청리와 로그청리 확인");
  assert.deepEqual(half.findings.map(({ kind, text }) => ({ kind, text })), [
    { kind: "zh-guess", text: "清理" },
    { kind: "zh-guess", text: "清理" },
  ]);
});

test("이라 drops its initial vowel after a vowel-ending replacement", () => {
  assert.equal(sanitize("원인은 问题이라 생각합니다.").text, "원인은 문제라 생각합니다.");
  assert.equal(sanitize("이것은 错误라 부릅니다.").text, "이것은 오류라 부릅니다.");
  assert.equal(sanitize("이것은 按钮라 부릅니다.").text, "이것은 버튼이라 부릅니다.");
});

test("mixed glosses with Hangul before Han stay untouched while parenthetical clauses still read", () => {
  assert.deepEqual(sanitize("조사(조査)와 행렬(행列) 표기입니다."), {
    text: "조사(조査)와 행렬(행列) 표기입니다.",
    count: 0,
  });
  assert.equal(sanitize("결과(数据이다)를 확인하세요.").text, "결과(데이터이다)를 확인하세요.");
});

test("inline code and URLs do not split heading, Japanese line, or quotation context", () => {
  assert.equal(sanitize("## まとめ\n\n`config.json` 파일을 확인했습니다.").text, "## 요약\n\n`config.json` 파일을 확인했습니다.");
  assert.equal(sanitize("きっかけ: `config.json` 파일을 확인했습니다.").text, "계기: `config.json` 파일을 확인했습니다.");
  const jaLine = "한국어 안내입니다.\nこれは新しい `config` の 修改。";
  assert.deepEqual(sanitize(jaLine), { text: jaLine, count: 0 });
  const jaQuote = '참고: "これは https://example.test 修改 です"';
  assert.deepEqual(sanitize(jaQuote), { text: jaQuote, count: 0 });
});

test("a single unread astral Han character is not flagged as a multi-character span, and curly quotes protect terms", () => {
  const astral = processText("표기 𠀀 확인");
  assert.equal(astral.text, "표기 𠀀 확인");
  assert.deepEqual(astral.findings, []);
  const protect = askedSpans(`${"설명입니다. ".repeat(60)}“修改”와 ‘使用’은 어떤 뜻인가요?`);
  const result = processText("질문한 修改와 使用은 두고 按钮만 고칩니다.", { protect });
  assert.equal(result.text, "질문한 修改와 使用은 두고 버튼만 고칩니다.");
});
