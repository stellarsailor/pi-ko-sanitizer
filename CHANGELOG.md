# Changelog

## 0.1.6 - 2026-12-04

- The model correction step is removed, together with `src/rewrite.ts` and its four test files. Reading a span character by character leaves nothing for a model to decide, so the step could only cost a provider round trip: the request covered the whole text part, not just the leak, and every reply that hit it paid a second model call. The dictionary pass is now the only pass. `PI_KO_SANITIZER_LLM`, `PI_KO_SANITIZER_LLM_TIMEOUT` and `PI_KO_SANITIZER_VERIFY` are gone, and `/zh-ko` reports replaced and flagged only.
- `candidates()` and `protectedMask()` were the model step's inputs and are gone too. A span no table can read is still logged as `zh-unknown` or `ja-kana`.
- A Han span that no table entry covers is now read character by character: each character takes the reading it carries most often in the 236k word table, so a Chinese-only word leaves no Han character in the reply (身子 → 신자, 造字 → 조자, 后台 → 후태, 广州市 → 광주시). The substitution is logged as `zh-guess`, so a wrong guess stays in the log instead of being hidden.
- This replaces the old rule that an unreadable or ambiguous span was only reported and left in Chinese. Reading the span is the goal, not reporting it.
- A span a postposition follows is now read too, so a Chinese proper name arrives in Hangul (广州市처럼 → 광주시처럼).
- Hanja glosses (개명(改名)), middle-dot citation lists (調사·연結), terms the user asked about, code, and URLs keep their characters, as before. The guards are now also applied per run, because a run is only part of a gloss and a protected term.
- A character with no reading in the table at all (丢 has none) is the only case that stays in Chinese, and that span is reported as `zh-unknown`.
- New table `src/data/hanja-chars.tsv.gz` (27,540 rows, 101 KB) from the same pinned libhangul snapshot: the one-character entries the word table drops, so a character the 236k words never spell (概, 丢) still has a reading. Built by `scripts/build-hanja-chars.py`, which checks the pinned hash. A simplified character with no entry of its own is then read through its traditional forms and then through this table.
- A whole Han sentence and a line with more than twelve distinct replacements used to be skipped as translated text (`foreign-line`, `cap-trip`). Both now read, because a reply with no Han characters is the goal; the kinds are gone from the diagnostic log and the tests assert the reading instead. Awkward Korean from a machine-translated sentence is louder than a silent Chinese pass-through.

- A particle that rode on a Han token kept the final consonant of the original Chinese word: `消息를` came out as 소식를 instead of 소식을. The word-table path now repairs the particle the same way the span path already did, so `讨论를` reads 토론을 and `集团를` reads 집단을.
- The curated table now wins over the literal Hanja reading for 26 of the modern words a Korean writer actually types: 工具 → 공구 (도구), 结构 → 결구 (구조), 响应 → 향응 (응답), 限制 → 한제 (제한), 请求 → 청구 (요청), 发现 → 발현 (발견), 显示 → 현시 (표시), 提高 → 제고 (향상), 消息 → 소식 (메시지), 接收 → 접수 (수신), 内核 → 내핵 (커널), 协议 → 협의 (프로토콜), 约束 → 약속 (제약), 会话 → 회화 (세션). Traditional spellings (結構, 響應, 數據, 風險, 腳本) are their own keys.
- 40 of 157 common leaked words that had no dictionary entry now read: 数据 → 데이터, 分析 → 분석, 逻辑 → 로직, 超时 → 타임아웃, 脚本 → 스크립트, 模板 → 템플릿, 流程 → 절차, 风险 → 위험, 校验 → 검증, 看法 → 견해, 下载 → 다운로드, 成本 → 비용, 反馈 → 피드백, plus the toolchain nouns 分支, 回滚, 阈值, 权重, 管道, 选项, 許可證, 仓库, 通知, 信号.
- Left out on purpose: `没有` needs a sentence-level negation rule, not a word substitution, so it is still reported as `zh-unknown` instead of becoming the ungrammatical 없 문제.

## 0.1.5 - 2026-11-28

- The 236k word table holds traditional spellings, so every simplified leak (活跃, 复元, 确认) fell through to `zh-unknown` and stayed as Han characters in the reply. A new table maps each simplified character to its traditional forms, and a span is read through them (`活跃` → 활약, `复元` → 복원).
- A character with several traditional forms (台: 臺/台/檯/颱) is read only when every readable form produces the same Korean word, so `后台` stays reported rather than guessed.
- A simplified span is read even between spaces, because a Korean Hanja gloss keeps the traditional spelling. A span a postposition follows is still left alone, since that is how a Chinese proper name arrives. Runs with more than 12 enumerable forms keep the old behaviour.
- 155 words mined from this project's own reply history: every span a real local-model reply emitted inside Korean prose that the dictionary could not read. 153 of 313 unreadable spans found across 1,569 session files now read (`索引` → 색인, `监控` → 감시, `正式版` → 정식판, `服务端` → 서버). Traditional spellings of the same leaks (測試, 資訊, 專案, 配額) are their own keys.
- Left out on purpose: Chinese city names in a middle-dot list (北京市·上海市), `造字` (the documented unreadable example the tests use), Japanese names, and full Chinese sentences, which the translated-passage cap already protects.
- Coverage on 65 common leaked technical words (no dictionary entry): particle context 26/65 → 42/65, spaced 18/65 → 38/65, glued 26/65 → 42/65.
- New table `src/data/hanzi-simplified.tsv.gz` (2,843 rows, 14 KB) from OpenCC `STCharacters.txt` (Apache-2.0), rebuilt by `scripts/build-variants.py` with a pinned hash. Loaded lazily on the first Han run.

## 0.1.4 - 2026-11-21

- Read Japanese-only character forms through the Korean word table: 変化 becomes 변화 instead of staying as a leak. the shinjitai map to the form the bundled table holds, and a wrong pair cannot produce a wrong word because the table still has to read it uniquely.
- Report such a span as `ja-shinjitai` rather than `zh-unknown` when the table cannot read it.
- Report a kana run with no dictionary reading as `ja-kana`. It used to be dropped from both the reply pass and the counter, so `/zh-ko` under-reported Japanese leaks.
- Offer both new kinds to the model correction step.

## 0.1.3 - 2026-11-21

- Restore verified mixed Hanja–Hangul words with word-initial and batchim-sensitive pronunciation rules.
- Replace the hand-written Hanja list with a 236k-word table, so mixed Hanja–Hangul words and Hanja words with Korean particles are read across the dictionary instead of a fixed list.
- Replace the fixed Japanese heading list with a 7.6k noun-pair table built from dictionary equivalents. Ties, kanji readings used as kana, and words that also translate a Korean adverb are left out.
- Keep Hanja word readings out of the translated-passage cap, so a reply quoting many Hanja words keeps its corrections.
- Read quoted Hanja terms in Korean prose, while a Hanja gloss such as 개항(開港) and a Japanese quotation stay untouched.
- Drop an oversized provider answer before parsing, and remove quadratic regex scans that a long Han paragraph could trigger.
- Read a bare Han word glued to a Hangul noun (파일改名) from the word table, while a spaced word still waits for context.
- Protect code spans with matching backtick runs and fenced blocks that extend to the end of a reply.
- Preserve HTTP and HTTPS URLs with mixed-case schemes or balanced parentheses in both correction modes.

## 0.1.2

- Use synthetic test inputs rather than recorded prompts and model replies.
- Remove corpus-dependent development scripts and document the fixture policy.
- The sanitizer's runtime behavior is unchanged.

## 0.1.1

- Read short kana tails attached to Hangul words while preserving Japanese particles and protected text.
- Limit experimental model correction to the first eligible text part of a reply. Check substitutions at each occurrence.
- Publish English and Korean guides.

## 0.1.0

- Add a local dictionary pass and opt-in model correction for mixed-language Korean replies.
- Preserve protected text and report uncertain spans without deleting them.
