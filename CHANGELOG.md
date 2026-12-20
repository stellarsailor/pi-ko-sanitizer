# Changelog

## 0.1.9 - 2026-12-19

- Add Japanese, Simplified Chinese, French, Spanish, and Brazilian Portuguese README translations and link all 7 language versions from the README header.

## 0.1.8 - 2026-12-18

- Protect requested terms in plain-string user messages (`content: string`) as well as structured text-part arrays, and ignore malformed non-text parts safely. Also recognize curly quotes (`“…”`, `‘…’`) when extracting delimited terms from long user messages.
- Retry all four bundled word tables (`hanja`, `hanja-chars`, `japanese-headings`, `hanzi-simplified`) after a 5-second backoff when a transient read fails instead of caching an empty table for the lifetime of the process. Character-frequency statistics wait until `hanja` loads, and lexicon matchers rebuild once `hanzi-simplified` becomes available.
- Mask inline code, fenced code blocks, and URLs with placeholders instead of splitting lines at their boundaries, so inline code or a URL no longer breaks Japanese heading detection (`## まとめ` above inline code, `きっかけ:` before inline code), Japanese line detection, or kana-bearing quotations.
- Preserve mixed Hanja–Hangul glosses whose Hangul part comes first (`조사(조査)`, `행렬(행列)`), while parenthetical Korean clauses (`결과(数据이다)`) are still corrected.
- Repair trailing `이라` to `라` after a vowel-ending replacement (`问题이라` → `문제라`), matching the existing `라` → `이라` repair after a final consonant.
- Count Unicode code points rather than UTF-16 code units when classifying spaced unknown Han spans, so a single unread astral character (CJK Extension B+) is not flagged as a multi-character `zh-spaced` span.
- Skip word-table preloading and local lexicon file reads when `PI_KO_SANITIZER_OFF=1` is set, and isolate `HOME` in extension load tests so running `npm test` never touches `~/.pi`.
- `npm run leaks` (`scripts/harvest-leaks.mjs`) treats entries in `~/.pi/agent/ko-sanitizer-lexicon.json` as already known across script variants, supports `--min=N`, and validates numeric CLI arguments.
- Refactor mixed Hanja position matching in `src/hanja.ts` into `matchesReading()`.

## 0.1.7 - 2026-12-18

- Modern PRC/Taiwanese glyphs are bridged to the KS X 1001 Hanja forms the 236k word table indexes (教→敎, 產→産, 清→淸, 查→査, 真→眞, …). Modern spellings that OpenCC leaves unchanged (真相, 清白, 即刻, 拒绝, 教育, 产量) now reach the word table instead of falling back to character readings.
- Character fallback prefers the word-table reading over the rare single-character table, so an archaic homograph cannot override a common reading (证据 → 증거).
- Kana tails attached to Hangul read digraphs (シャ, ティ, …), nasal ン/ん, sokuon ッ/っ and the long-vowel mark ー, up to 6 kana.
- Chinese function-word affixes are unwrapped around a known noun after whole-span lookups: 的/未/和/请/了 and locatives 中/下/里/前/后, with the Korean particle following the final consonant of the replacement (结果是 → 결과는, 过程中 → 과정 중, 效果和 → 효과와, 添加了 → 추가됨).
- A leading connective phrase is split from the compound that follows it (但是问题 → 하지만 문제).
- Lexicon additions from the diagnostic logs: nouns (证据 → 증거, 网盘 → 클라우드 드라이브, 列表 → 목록, 密码 → 비밀번호, …), connectives (即使 → 설령, 如下 → 다음과 같이, 或者是 → 또는, …), and Japanese prose or loanwords (場合は, つまり, スキップ, デフォルト, …).
- Terms from the last 12 user turns stay protected, so a name or term asked about earlier in the thread survives follow-up replies.
- Diagnostic logging: empty tool-call turns are skipped, reply rows record the model name, and raw-text findings keep the guessed output (`out`) and rule (`rule`) beside the redacted span.
- Kana-bearing spans always classify as Japanese even when they also carry a shinjitai character, so `同じ揺れ` and `時点で` report `ja-unknown` instead of `ja-shinjitai`, and a bare kana run always reports `ja-kana`.
- Tests: `test/evolution-2026-12.test.mjs` covers the new behavior; `findingRecord` tests check `out`/`rule` and credential redaction in a child process.
- A Korean word right after a Han span keeps its boundary. Only the first character of the following Hangul was inspected, so `数据이다` came out as 데이터가다 and `修改가능합니다` as 수정이능합니다. The whole Hangul tail now has to match a particle entry, so 이다, 이에요, 가능합니다 and 가이드 are left alone while a real particle is still repaired. 로/으로 also follows the final consonant of the replacement now (파일로, 수정으로, 모듈로).
- The Hanja gloss check reads only the two characters before a Han span. A bracket earlier on the line (참고(1)) no longer protects a Han span later on the same line, which used to leave Han characters on screen.
- The dictionary is split into nouns and phrases. An adverb is replaced only as a whole span, so `可能한` reads 가능한 instead of 아마한, `完全한` reads 완전한, and `一般情况` is no longer 일반적으로상황. A noun still joins the words around it.
- A phrase no longer rides on a span attached to a Korean word: `特别이에요` reads 특별이에요, not 특히이에요, and `必须이수` reads 필수이수, not 반드시이수. True nominals moved to the noun table (我们, 什么, 是否, 贵公司, 上周, …), so they take 的 and Korean particles and copulas like any noun (我们的 목표 → 우리의 목표, 성공 是否입니다 → 성공 여부입니다).
- Dictionary lookups fold Japanese-only character forms too: 関於 and 対於 reach the 关于/对于 entries and 経常 reaches 经常, so a shinjitai spelling cannot dodge the table.
- One entry per word: every character is mapped to its canonical simplified form before lookup, so a traditional or Japanese-only spelling reaches the same entry (緩存 → 캐시, 代碼 → 코드, 服務器 → 서버, 數據庫 → 데이터베이스, 錯誤處理 → 오류처리). The 46 traditional keys that only duplicated an existing entry are gone, so the spellings cannot drift apart.
- A compound is read as the words it is made of, and only the unknown half is reported: `缓存管理` reads 캐시관리 with nothing flagged, `内存清理` reads 메모리청리 and reports 清理. One unknown root converges across every compound it appears in instead of adding an entry per compound.
- Compound splitting reads the span as written: traditional characters survive it (數據機上 → 데이터기상, 數據乾涸 → 데이터건학), and a guessed prefix takes the word-initial dueum (路由配置 → 노유설정).
- Character readings apply word-initial dueum (盧武鉉 → 노무현, 羅氏 → 나씨) and stay out of the middle of a word (行列 → 행열), so no surname needs an entry of its own. NFKC and the Japanese character map are consulted before the single-character table.
- Two entries whose Korean was a truncated stem were corrected: 避免 → 회피 and 应该 → 마땅히.
- Spans mined from this machine's own session files (487 Korean replies) were added as nouns and phrases where a Korean writer types them: 身子 → 몸, 的看法 → 견해, 下一步 → 다음 단계, 以内 → 이내, plus 定居, 实际操作 and the halves and whole compounds a local model wrote whole (处理, 审查, 系统架构, 数据仓库, 部署脚本, …). Conjugated forms stay out.
- Personal names that came from one private session are out of the package. Personal names belong in `~/.pi/agent/ko-sanitizer-lexicon.json`; the extension reads it once at startup, ignores a missing or broken file, and skips an entry with an empty key.
- A leak harvest loop: `npm run leaks` reads the diagnostic log and lists every span worth adding, most frequent first. The default `--min 2` separates a real word from a name or a quotation, because the half-split converges compounds onto one root; `--min 1` still offers the tail. The known check folds traditional and Japanese-only spellings (緩存, 數據), so older logs are not offered again. Raw spans need `PI_KO_SANITIZER_LOG_TEXT=1`, and its redaction path now has a test.
- Decided against banning Han tokens at decode time (a grammar or token mask on the model server). Measured on the local gateway it would remove the leak class outright, but the mask covers the whole generation, so it also blocks Chinese inside code, tool-call arguments and a translation the user asked for. The reply pass stays the only mechanism; the README records the decision.
- The diagnostic log is created `0600` inside a `0700` directory, and an existing `0644` log is corrected on the next write: the `mode` option only applies when the file is created. A rotated log is set to `0600` as well.
- Corrected the README and CHANGELOG: 丢 does have a reading in the single-character table (주), so the "stays in Chinese" case is a character missing from both tables, not a specific example.
- Two dead tests removed: they asserted a rule that no longer exists and passed only because their input had no Hangul.

## 0.1.6 - 2026-12-04

- The model correction step is removed, together with `src/rewrite.ts` and its four test files. Reading a span character by character leaves nothing for a model to decide, so the step could only cost a provider round trip: the request covered the whole text part, not just the leak, and every reply that hit it paid a second model call. The dictionary pass is now the only pass. `PI_KO_SANITIZER_LLM`, `PI_KO_SANITIZER_LLM_TIMEOUT` and `PI_KO_SANITIZER_VERIFY` are gone, and `/zh-ko` reports replaced and flagged only.
- `candidates()` and `protectedMask()` were the model step's inputs and are gone too. A span no table can read is still logged as `zh-unknown` or `ja-kana`.
- A Han span that no table entry covers is now read character by character: each character takes the reading it carries most often in the 236k word table, so a Chinese-only word leaves no Han character in the reply (身子 → 신자, 造字 → 조자, 后台 → 후태, 广州市 → 광주시). The substitution is logged as `zh-guess`, so a wrong guess stays in the log instead of being hidden.
- This replaces the old rule that an unreadable or ambiguous span was only reported and left in Chinese. Reading the span is the goal, not reporting it.
- A span a postposition follows is now read too, so a Chinese proper name arrives in Hangul (广州市처럼 → 광주시처럼).
- Hanja glosses (개명(改名)), middle-dot citation lists (調사·연結), terms the user asked about, code, and URLs keep their characters, as before. The guards are now also applied per run, because a run is only part of a gloss and a protected term.
- New table `src/data/hanja-chars.tsv.gz` (27,540 rows, 101 KB) from the same pinned libhangul snapshot: the one-character entries the word table drops, so a character the 236k words never spell (概, 丢) still has a reading. Built by `scripts/build-hanja-chars.py`, which checks the pinned hash. A simplified character with no entry of its own is then read through its traditional forms and then through this table. Only a character missing from both tables stays in Chinese and is reported as `zh-unknown`.
- A whole Han sentence and a line with more than twelve distinct replacements used to be skipped as translated text (`foreign-line`, `cap-trip`). Both now read, because a reply with no Han characters is the goal; the kinds are gone from the diagnostic log and the tests assert the reading instead. Awkward Korean from a machine-translated sentence is louder than a silent Chinese pass-through.
- A Korean word right after a Han span keeps its boundary. Only the first character of the following Hangul was inspected, so `数据이다` came out as 데이터가다 and `修改가능합니다` as 수정이능합니다. The whole Hangul tail now has to match a particle entry, so 이다, 이에요, 가능합니다 and 가이드 are left alone while a real particle is still repaired. 로/으로 also follows the final consonant of the replacement now (파일로, 수정으로, 모듈로).
- A particle that rode on a Han token kept the final consonant of the original Chinese word: `消息를` came out as 소식를 instead of 소식을. The word-table path now repairs the particle the same way the span path already did, so `讨论를` reads 토론을 and `集团를` reads 집단을.
- The Hanja gloss check reads only the two characters before a Han span. A bracket earlier on the line (참고(1)) no longer protects a Han span later on the same line, which used to leave Han characters on screen.
- The dictionary is split into nouns and phrases. An adverb is replaced only as a whole span, so `可能한` reads 가능한 instead of 아마한, `完全한` reads 완전한, and `一般情况` is no longer 일반적으로상황. A noun still joins the words around it.
- A phrase no longer rides on a span attached to a Korean word: `特别이에요` reads 특별이에요, not 특히이에요, and `必须이수` reads 필수이수, not 반드시이수. True nominals moved to the noun table (我们, 什么, 是否, 贵公司, 上周, …), so they take 的 and Korean particles and copulas like any noun (我们的 목표 → 우리의 목표, 성공 是否입니다 → 성공 여부입니다).
- Dictionary lookups fold Japanese-only character forms too: 関於 and 対於 reach the 关于/对于 entries and 経常 reaches 经常, so a shinjitai spelling cannot dodge the table.
- One entry per word: every character is mapped to its canonical simplified form before lookup, so a traditional or Japanese-only spelling reaches the same entry (緩存 → 캐시, 代碼 → 코드, 服務器 → 서버, 數據庫 → 데이터베이스, 錯誤處理 → 오류처리). The 46 traditional keys that only duplicated an existing entry are gone, so the spellings cannot drift apart.
- A compound is read as the words it is made of, and only the unknown half is reported: `缓存管理` reads 캐시관리 with nothing flagged, `内存清理` reads 메모리청리 and reports 清理. One unknown root converges across every compound it appears in instead of adding an entry per compound.
- Compound splitting reads the span as written: traditional characters survive it (數據機上 → 데이터기상, 數據乾涸 → 데이터건학), and a guessed prefix takes the word-initial dueum (路由配置 → 노유설정).
- Character readings apply word-initial dueum (盧武鉉 → 노무현, 羅氏 → 나씨) and stay out of the middle of a word (行列 → 행열), so no surname needs an entry of its own. NFKC and the Japanese character map are consulted before the single-character table.
- The curated table wins over the literal Hanja reading for 26 modern words a Korean writer actually types (工具 → 도구, 结构 → 구조, 响应 → 응답, 限制 → 제한, 请求 → 요청, 发现 → 발견, 显示 → 표시, 提高 → 향상, 消息 → 메시지, 接收 → 수신, 内核 → 커널, 协议 → 프로토콜, 约束 → 제약, 会话 → 세션), plus 40 common leaked technical words that had no dictionary entry (数据 → 데이터, 分析 → 분석, 逻辑 → 로직, 超时 → 타임아웃, 脚本 → 스크립트, 模板 → 템플릿, 流程 → 절차, 风险 → 위험, 校验 → 검증, 看法 → 견해, 下载 → 다운로드, 成本 → 비용, 反馈 → 피드백, 分支, 回滚, 阈值, 权重, 管道, 选项, 许可证, 仓库, 通知, 信号).
- Two entries whose Korean was a truncated stem were corrected: 避免 → 회피 and 应该 → 마땅히. `没有` is left out of the curated table on purpose because it needs a sentence-level negation rule rather than a word substitution.
- Spans mined from this machine's own session files (487 Korean replies) were added as nouns and phrases where a Korean writer types them: 身子 → 몸, 的看法 → 견해, 下一步 → 다음 단계, 以内 → 이내, plus 定居, 实际操作 and the halves and whole compounds a local model wrote whole (处理, 审查, 系统架构, 数据仓库, 部署脚本, …). Conjugated forms stay out.
- Personal names that came from one private session are out of the package. Personal names belong in `~/.pi/agent/ko-sanitizer-lexicon.json`; the extension reads it once at startup, ignores a missing or broken file, and skips an entry with an empty key.
- A leak harvest loop: `npm run leaks` reads the diagnostic log and lists every span worth adding, most frequent first. The default `--min 2` separates a real word from a name or a quotation, because the half-split converges compounds onto one root; `--min 1` still offers the tail. The known check folds traditional and Japanese-only spellings (緩存, 數據), so older logs are not offered again. Raw spans need `PI_KO_SANITIZER_LOG_TEXT=1`, and its redaction path now has a test.
- Decided against banning Han tokens at decode time (a grammar or token mask on the model server). Measured on the local gateway it would remove the leak class outright, but the mask covers the whole generation, so it also blocks Chinese inside code, tool-call arguments and a translation the user asked for. The reply pass stays the only mechanism; the README records the decision.
- The diagnostic log is created `0600` inside a `0700` directory, and an existing `0644` log is corrected on the next write: the `mode` option only applies when the file is created. A rotated log is set to `0600` as well.
- Two dead tests removed: they asserted a rule that no longer exists and passed only because their input had no Hangul.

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
