# Changelog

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
