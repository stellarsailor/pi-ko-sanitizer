# pi-ko-sanitizer

**English** | [한국어](README-ko.md)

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
- **Unreadable spans.** When no table entry matches, each character is read with the reading it carries most often in the 236k table, so a Chinese-only word the dictionary has never seen (身子 → 신자) still leaves no Han character on screen. The substitution is logged as `zh-guess` so a wrong guess stays visible in the log. Only a character with no reading in the table at all (丢 has none) leaves a span in Chinese, and that span is reported as `zh-unknown`.
- **Japanese headings.** A bundled table of 7.6k Japanese to Korean noun pairs corrects a heading that introduces Korean text, including Markdown headings and bold labels. It needs a colon or a heading marker, and skips a Japanese body, a quotation, a code block, a tie between equally supported readings, a kana string that is only the reading of a kanji word, and a word that also translates a Korean adverb.
- **Japanese-only character forms.** Japanese-only character forms such as 変 and 総 are mapped to the Hanja form the bundled table holds, so 変化 is read as 변화. A span the table still cannot read is reported as `ja-shinjitai`, and a kana run with no reading as `ja-kana`, instead of disappearing from the count.
- **Simplified characters.** The word table holds the traditional spelling Korean writes, so a simplified character is in no entry. A simplified span is read through its traditional forms, so 复元 becomes 복원 and 活跃 becomes 활약. A character with several traditional forms (干: 幹/乾/干) is read only when every readable form gives the same Korean word, so 干扰 falls back to the character-by-character reading instead of being guessed from a form. A simplified span is read even between spaces, because a Korean Hanja gloss keeps the traditional spelling. A span a postposition follows is read too, so a Chinese proper name arrives in Hangul (广州市처럼).
- The dictionary pass skips code, URLs, Japanese prose, Hanja glosses, and terms the user asked about. It reads an uncertain span rather than deleting it, and never drops text.

## Bundled data and licensing

The code is MIT. The four tables are derived data under their own licenses, described in [`src/data/NOTICE.md`](src/data/NOTICE.md): Hanja word readings and single-character readings from libhangul's data files, Japanese–Korean pairs from the National Institute of Korean Language's Korean Basic Dictionary (CC BY-SA 2.0 KR), and simplified-to-traditional character pairs from OpenCC (Apache-2.0). The tables hold written word pairs only. Definitions, example sentences, media, prompts and model output are not included. `scripts/build-lexicons.py`, `scripts/build-variants.py` and `scripts/build-hanja-chars.py` rebuild them from pinned sources and check their hashes.

## Configuration

| Variable | Default | Behavior |
|---|---|---|
| `PI_KO_SANITIZER_OFF` | off | Set to `1` to disable correction and logging. |
| `PI_KO_SANITIZER_DEBUG` | off | Enable extra diagnostic logging. |
| `PI_KO_SANITIZER_LOG_TEXT` | off | Set to `1` to include leak text in the local diagnostic log. By default, findings are represented by digests. |

Use `/zh-ko` to see session counters and the local log path. Keep raw logging off for sensitive conversations.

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
