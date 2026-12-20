# pi-ko-sanitizer

**English** · [한국어](README-ko.md) · [日本語](README-ja.md) · [简体中文](README-zh-CN.md) · [Français](README-fr.md) · [Español](README-es.md) · [Português (Brasil)](README-pt-BR.md)

A [Pi](https://pi.dev) extension that replaces stray Chinese and Japanese words in otherwise Korean replies. This is post-processing, not a translator or a character blacklist.

```
문서에 使用된 용어를 확인하세요 → 문서에 사용된 용어를 확인하세요
표의 页面을 열어 주세요 → 표의 페이지를 열어 주세요
```

## Install

Requires Node.js 22.19.0 or newer.

```bash
pi install npm:pi-ko-sanitizer
pi -e npm:pi-ko-sanitizer
```

The extension runs on `message_end`. If you also use a Hanja-to-Hangul converter, load this extension first so it can match the original text.

## How it works

- **Dictionary correction is on by default.** It runs locally with no model call at all. It replaces only spans it can read in full, adjusts some Korean particles, and can read short kana tails attached to Hangul words.
- **Hanja words.** A bundled table of 236k Korean headwords with their Hanja spelling reads a word that mixes Han characters with its Hangul, and a Hanja word followed by a Korean particle. Initial-sound rules and the 렬/률 rule after a vowel or ㄴ are applied per word. A word with two surviving readings and a word without a Korean particle or Hangul are read by the fallback below instead of a word entry.
- **Unreadable spans.** When no table entry matches, each character is read with the reading it carries most often in the 236k table, so a Chinese-only word the dictionary has never seen (身子 → 신자) still leaves no Han character on screen. The substitution is logged as `zh-guess` so a wrong guess stays visible in the log. A span is left in Chinese only when a character has no reading in either table, which the single-character table makes rare; that span is reported as `zh-unknown`.
- **Japanese headings.** A bundled table of 7.6k Japanese to Korean noun pairs corrects a heading that introduces Korean text, including Markdown headings and bold labels. It needs a colon or a heading marker, and skips a Japanese body, a quotation, a code block, a tie between equally supported readings, a kana string that is only the reading of a kanji word, and a word that also translates a Korean adverb.
- **Japanese-only character forms.** Japanese-only character forms such as 変 and 総 are mapped to the Hanja form the bundled table holds, so 変化 is read as 변화. When no whole-word entry matches, each character is still read through the character tables (`団体` → 단체, logged as `zh-guess`); a span stays untouched and is reported as `ja-shinjitai` only when a character has no reading in either table, and a kana run with no reading is reported as `ja-kana`.
- **Simplified characters.** The word table holds the traditional spelling Korean writes, so a simplified character is in no entry. A simplified span is read through its traditional forms, so 复元 becomes 복원 and 活跃 becomes 활약. A character with several traditional forms (干: 幹/乾/干) is read only when every readable form gives the same Korean word, so 干扰 falls back to the character-by-character reading instead of being guessed from a form. A simplified span is read even between spaces, because a Korean Hanja gloss keeps the traditional spelling. A span a postposition follows is read too, so a Chinese proper name arrives in Hangul (广州市처럼).
- **One entry per word.** Every character is mapped to its canonical simplified form before the dictionary is consulted, so 緩存, 缓存 and the Japanese-only spelling all reach the same entry (緩存 → 캐시, 服務器 → 서버, 錯誤處理 → 오류처리). Traditional spellings need no entries of their own, so the two spellings cannot drift apart.
- **Compounds.** A Chinese compound is read as the words it is made of (缓存管理 → 캐시관리, 数据迁移 → 데이터천이, 模块化 → 모듈화). When only one half is in the tables, the known half is kept and the other half is read per character and reported alone (内存清理 → 메모리청리, reported as `zh-guess` 清理), so one unknown word converges across every compound it appears in.
- **Word start.** A character reading applies the initial-sound rule at the start of a word (盧武鉉 → 노무현, 羅氏 → 나씨) and never inside it (行列 → 행열). A curated noun entry also outranks a literal reading, while an adverb keeps the word-table reading when a Korean ending follows (可能합니다 → 가능합니다, 完全한 → 완전한).
- The dictionary pass skips code, URLs, Japanese prose, Hanja glosses, and terms the user asked about. It reads an uncertain span rather than deleting it, and never drops text.
- **Not doing: banning Han tokens at decode time.** A grammar or token mask on the model server removes the leak class at the source, but it is applied to the whole generation: it also blocks Chinese inside code, tool-call arguments and a translation request the user asked for. The reply pass stays the only mechanism, so the model keeps its full range and only the displayed text is corrected.

## Bundled data and licensing

The code is MIT. The four tables are derived data under their own licenses, described in [`src/data/NOTICE.md`](src/data/NOTICE.md): Hanja word readings and single-character readings from libhangul's data files, Japanese–Korean pairs from the National Institute of Korean Language's Korean Basic Dictionary (CC BY-SA 2.0 KR), and simplified-to-traditional character pairs from OpenCC (Apache-2.0). The tables hold written word pairs only. Definitions, example sentences, media, prompts and model output are not included. `scripts/build-lexicons.py`, `scripts/build-variants.py` and `scripts/build-hanja-chars.py` rebuild them from pinned sources and check their hashes.

## Configuration

| Variable | Default | Behavior |
|---|---|---|
| `PI_KO_SANITIZER_OFF` | off | Set to `1` to disable correction and logging. |
| `PI_KO_SANITIZER_DEBUG` | off | Enable extra diagnostic logging. |
| `PI_KO_SANITIZER_LOG_TEXT` | off | Set to `1` to include leak text in the local diagnostic log. By default, findings are represented by digests. |

Use `/zh-ko` to see session counters and the local log path. Keep raw logging off for sensitive conversations. When `PI_KO_SANITIZER_LOG_TEXT=1` is enabled, `npm run leaks` (or `npm run leaks -- --min 1`) lists repeated spans from the diagnostic log that are not yet in the bundled or local lexicons.

The diagnostic log is created with `0600` permissions inside a `0700` directory, and an existing log is corrected on the next write.

### Your own names

A personal name does not belong in a published table. Put it in `~/.pi/agent/ko-sanitizer-lexicon.json` instead, and the extension reads it once at startup:

```json
{ "山田太郎": "야마다 타로" }
```

A missing or broken file is ignored, and nothing is written to it. Entries are nouns: they join compounds and take a Korean particle like any bundled entry.

## Development

```bash
npm ci
npm run typecheck
npm test
```

Tests use synthetic examples only. Do not commit conversation transcripts, search history, prompts captured from real sessions, or diagnostic logs. The dictionary core itself does not depend on Pi: see `src/sanitize.ts`. There is no separate npm entry point for the core.

## Hanja references

The mixed-script rules were implemented without external dependencies, with reference to [rockpicado/hanja](https://github.com/rockpicado/hanja) (MIT) and selected readings from [masoris/hanja_hangul](https://github.com/masoris/hanja_hangul) (CC0 1.0). Neither repository's full character table is bundled.

## License

MIT.
