import { readCharByChar, readJapaneseHeading, readMixedHanja } from "./hanja.ts";
import { JAPANESE_LEAKS, KANA_DIGRAPHS, KANA_READINGS, NOUN_LEXICON, PHRASE_LEXICON, SHINJITAI } from "./lexicon.ts";
import { canonicalHan, isVariantsLoaded, traditionalForms } from "./variants.ts";

const KANA = /[\u3040-\u30ff]/u;
const HANGUL = /[가-힣]/u;
const HAN = /\p{Script=Han}/u;
const KANA_ALL = /[\u3040-\u30ff]/gu;
const HANGUL_ALL = /[가-힣]/gu;
// shortcut: no Markdown container state; use a parser for fences nested in lists or block quotes.
const FENCE_LINE = /^ {0,3}(`{3,}|~{3,})([^\r\n]*)/gm;
const INLINE_OR_URL = /(?<!`)(`+)(?!`)(?:(?!\r?\n[ \t]*\r?\n)[\s\S])*?(?<!`)\1(?!`)|https?:\/\/[^\s<>}"`]+/gi;

function* inlineRanges(text: string, offset: number): Generator<[number, number]> {
  const pattern = new RegExp(INLINE_OR_URL);
  for (let match; (match = pattern.exec(text)); ) {
    let end = pattern.lastIndex;
    if (!match[1]) {
      let depth = 0;
      // Parentheses inside the destination are literal; an unmatched close ends a Markdown link.
      for (let at = match.index; at < end; at++) {
        if (text[at] === "(") depth++;
        else if (text[at] === ")") {
          if (depth === 0) {
            end = at;
            break;
          }
          depth--;
        }
      }
      pattern.lastIndex = end;
    }
    yield [offset + match.index, offset + end];
  }
}

function* protectedRanges(text: string): Generator<[number, number]> {
  let cursor = 0;
  let open: { start: number; marker: string } | undefined;
  for (const match of text.matchAll(FENCE_LINE)) {
    const start = match.index ?? 0;
    const [, marker, rest] = match;
    if (open) {
      if (!marker.startsWith(open.marker) || rest.trim() !== "") continue;
      cursor = start + match[0].length;
      yield [open.start, cursor];
      open = undefined;
    } else if (marker[0] === "~" || !rest.includes("`")) {
      yield* inlineRanges(text.slice(cursor, start), cursor);
      open = { start, marker };
    }
  }
  if (open) yield [open.start, text.length];
  else yield* inlineRanges(text.slice(cursor), cursor);
}
// One contiguous CJK span: Han, hiragana or katakana, in any mix. A span that
// carries kana is a Japanese span, so Han inside it is never treated as Chinese.
const CJK_RUN = /[\p{Script=Han}\u3040-\u30ff]+/gu;
// No trailing lookahead: on a long Han run it made the engine backtrack over every
// prefix. The end of the match is checked in the replacement instead.
const HAN_TOKEN = /(?<![\p{L}\p{N}_/\\])\p{Script=Han}[\p{Script=Han}가-힣]*/gu;
const WORD_CHAR = /[\p{L}\p{N}_/\\]/u;
// 개항(開港): Han inside brackets right after Hangul is a Hanja gloss, not a leak.
// The end anchor keeps this local: a bracket earlier on the line (참고(1)) must not
// protect a Han span that sits much later on the same line.
const GLOSS_BEFORE = /[가-힣][([{<〔「『]$/u;
const CLOSE = /[)\]}>〕」』]/u;
// A quoted span holding kana is a Japanese citation: "これは 修改 입니다" keeps its
// 修改 even though it sits between two spaces. A quote without kana is Korean
// prose quoting something, so leaks inside it are still fixed.
const QUOTED = /"[^"\n]*"|“[^”\n]*”|「[^」\n]*」|『[^』\n]*』/gu;

function japaneseQuotes(line: string): Array<[number, number]> {
  const ranges: Array<[number, number]> = [];
  for (const m of line.matchAll(QUOTED)) {
    if (!KANA.test(m[0])) continue;
    const at = m.index ?? 0;
    ranges.push([at, at + m[0].length]);
  }
  return ranges;
}

interface Matcher {
  map: Map<string, string>;
  // Keyed by first character, so a lookup only inspects keys that can match
  // instead of scanning every key at every position.
  buckets: Map<string, Array<readonly [string, string]>>;
}

const SHINJITAI_MAP = new Map(SHINJITAI);
// One character class for the whole table, built once. Every key is a Han
// character, so none needs escaping inside the class.
const SHINJITAI_ANY = new RegExp(`[${[...SHINJITAI_MAP.keys()].join("")}]`, "u");

// Keys are registered under their canonical simplified spelling, so 緩存, 関連 and
// 缓存 are one entry instead of three.
function matcher(entries: ReadonlyArray<readonly [string, string]>): Matcher {
  const map = new Map<string, string>();
  for (const [key, value] of entries) {
    const canonical = canonicalHan(key, SHINJITAI_MAP);
    if (!map.has(canonical)) map.set(canonical, value);
  }
  const buckets = new Map<string, Array<readonly [string, string]>>();
  for (const entry of map) {
    const first = entry[0][0];
    const bucket = buckets.get(first);
    if (bucket) bucket.push(entry);
    else buckets.set(first, [entry]);
  }
  // Longer keys first so 您的 wins over 您.
  for (const bucket of buckets.values()) bucket.sort((a, b) => b[0].length - a[0].length);
  return { map, buckets };
}

function matchAt(m: Matcher, run: string, at: number): readonly [string, string] | undefined {
  const bucket = m.buckets.get(run[at]);
  if (!bucket) return undefined;
  for (const entry of bucket) if (run.startsWith(entry[0], at)) return entry;
  return undefined;
}

function cachedMatcher(entries: ReadonlyArray<readonly [string, string]>): () => Matcher {
  let built: Matcher | undefined;
  let canonical = false;
  return () => {
    const ready = isVariantsLoaded();
    if (!built || (!canonical && ready)) {
      built = matcher(entries);
      canonical = ready;
    }
    return built;
  };
}

const getNouns = cachedMatcher(NOUN_LEXICON);
const getPhrases = cachedMatcher(PHRASE_LEXICON);
const getJa = cachedMatcher(JAPANESE_LEAKS);
const KANA_MAP = new Map(KANA_READINGS);
const KANA_DIGRAPH_MAP = new Map(KANA_DIGRAPHS);

// The user's local names file, injected as plain data: the core never reads a file.
let extraSource: unknown;
let extraCanonical = false;
let extraNouns: Matcher | undefined;
function nounMatcher(extra?: ReadonlyArray<readonly [string, string]>): Matcher {
  if (!extra?.length) return getNouns();
  const ready = isVariantsLoaded();
  if (extraSource !== extra || (!extraCanonical && ready)) {
    extraSource = extra;
    extraCanonical = ready;
    extraNouns = matcher([...NOUN_LEXICON, ...extra]);
  }
  return extraNouns!;
}

// Japanese particles and endings that must never be read as a name tail: after a
// Korean word they are the sentence, not a truncated name.
const JP_GRAMMAR = new Set([
  "は", "が", "を", "に", "で", "と", "も", "の", "へ", "や", "か", "ね", "よ",
  "な", "だ", "わ", "ぞ", "ぜ", "さ", "し", "て", "た", "ば", "ら", "り", "る",
  "です", "ます", "から", "まで", "より", "ほど", "ので", "のに", "けど",
]);
// What can follow a name in Korean: a particle, punctuation, or nothing.
// A particle after a Korean word is the Japanese sentence, not a truncated name.
export function isJapaneseGrammar(span: string): boolean {
  return JP_GRAMMAR.has(span);
}
const KO_PARTICLE = /^(?:은|는|이|가|을|를|의|에|에게|에서|으로|로|도|만|와|과|께|보다|처럼|까지|부터|이나|이랑)/u;
const END_OK = /^[\s,.!?"')\]:;~…—]/u;

/**
 * Compose a final consonant onto the last Hangul syllable: 카즈 + ㄴ → 카즌.
 * Used for ン/ん (ㄴ) and sokuon ッ/っ (ㄱ/ㅂ/ㅅ).
 */
function composeFinal(word: string, jamo: string): string | null {
  if (!word || !HANGUL.test(word[word.length - 1])) return null;
  const fins = { "ㄱ": 1, "ㄴ": 4, "ㅁ": 16, "ㅂ": 17, "ㅅ": 19, "ㅇ": 21 };
  const fin = fins[jamo as keyof typeof fins];
  if (!fin) return null;
  const code = word.charCodeAt(word.length - 1);
  if ((code - 0xac00) % 28 !== 0) return null; // already has a final
  return word.slice(0, -1) + String.fromCharCode(code + fin);
}

// Sokuon (ッ/っ) assimilates to the following consonant row in Korean foreign-word
// transcription: k-row → ㄱ, p-row → ㅂ, other consonants → ㅅ.
const SOKUON_K = /^[かきくけこカキクケコ]/u;
const SOKUON_P = /^[ぱぴぷぺぽパピプペポ]/u;
const MAX_KANA_TAIL = 6;

/**
 * Read a short kana tail (1-6 kana) attached to a Hangul word as Hangul.
 *
 * Supports digraphs (シャ/ショ/ティ/...), nasal ン/ん, sokuon ッ/っ, and long-vowel ー.
 * A kana tail is treated as part of a Korean-rendered name or loanword fragment,
 * not a Japanese sentence. The rules stay narrow: glued to Hangul on the left,
 * not a Japanese particle, followed by a Korean particle or punctuation, and every
 * kana unit must have a reading.
 */
export function kanaTail(run: string, prev: string, after: string): { text: string; trimPrev: number } | null {
  if (run.length < 1 || run.length > MAX_KANA_TAIL) return null;
  if (!HANGUL.test(prev)) return null;
  if (isJapaneseGrammar(run)) return null;
  if (!KO_PARTICLE.test(after) && !END_OK.test(after) && after !== "") return null;
  let out = "";
  let trimPrev = 0;
  for (let i = 0; i < run.length; ) {
    const pair = run.slice(i, i + 2);
    const digraph = pair.length === 2 ? KANA_DIGRAPH_MAP.get(pair) : undefined;
    if (digraph) {
      out += digraph;
      i += 2;
      continue;
    }
    const ch = run[i];
    i++;
    // Japanese long-vowel mark ー is omitted in Korean transcription.
    if (ch === "ー") continue;
    if (ch === "ッ" || ch === "っ") {
      const nextSlice = run.slice(i);
      if (!nextSlice) return null;
      const jamo = SOKUON_K.test(nextSlice) ? "ㄱ" : SOKUON_P.test(nextSlice) ? "ㅂ" : "ㅅ";
      if (out) {
        const joined = composeFinal(out, jamo);
        if (joined) out = joined;
      } else {
        const joined = composeFinal(prev, jamo);
        if (joined) {
          out = joined;
          trimPrev = 1;
        }
      }
      continue;
    }
    const reading = KANA_MAP.get(ch);
    if (!reading) return null;
    if (reading === "ㄴ") {
      // ン/ん is a final consonant in Korean, so it joins the syllable before it.
      if (out) {
        const joined = composeFinal(out, "ㄴ");
        if (!joined) return null;
        out = joined;
      } else {
        const joined = composeFinal(prev, "ㄴ");
        if (!joined) return null;
        out = joined;
        trimPrev = 1;
      }
      continue;
    }
    out += reading;
  }
  return out || trimPrev ? { text: out, trimPrev } : null;
}

// Context suffixes: a Chinese noun followed by one of these still reads as
// Korean once the suffix is translated, and rewriting the whole span is what
// makes `类型的 규칙` into `타입의 규칙` instead of leaving it untouched.
// 的 們 are possessive/plural and safe after any noun; 是 (copula) is only safe
// after a time adverb, where the Korean is reliably `는`.
const NOUN_SUFFIX: ReadonlyArray<readonly [string, string]> = [["的", "의"], ["們", "들"], ["们", "들"]];
const TIME_ADVERBS = new Set(["目前", "当前", "现在", "已经", "刚才", "之前", "之后", "以后"]);
// Discourse/abstract subject nouns that naturally take 是 as Korean topic marker 은/는
// (结果是 → 결과는, 原因是 → 원인은). Concrete UI nouns like 按钮 stay out so
// 按钮是 is never coerced into a copula.
const TOPIC_COPULA_HEADS = new Set([
  "结果", "原因", "问题", "情况", "目标", "方法", "方式", "方案", "目的",
  "重点", "关键", "核心", "区别", "特点", "条件", "前提", "原则", "真相",
  "事实", "结论", "意思", "含义", "步骤", "效果",
]);
// Phrases that denote a time/scope nominal and may take trailing 的 (之外的 → 이외의).
const NOMINAL_PHRASE_DE = new Set([
  "之外", "之前", "之后", "以前", "以后", "目前", "现在", "刚才",
]);
// Locative single-character suffixes attached to a known noun (过程中 → 과정 중, 记忆里 → 기억 속).
const LOCATIVE_SUFFIX = new Map<string, string>([
  ["中", " 중"], ["下", " 하"], ["里", " 속"], ["裏", " 속"], ["前", " 전"], ["后", " 후"], ["後", " 후"],
]);

function hasFinalConsonant(word: string): boolean | null {
  if (!word) return null;
  const ch = word[word.length - 1];
  if (!HANGUL.test(ch)) return null;
  return (ch.charCodeAt(0) - 0xac00) % 28 !== 0;
}

function withTopicParticle(word: string): string {
  const fin = hasFinalConsonant(word);
  return fin === true ? `${word}은` : `${word}는`;
}

function withAndParticle(word: string): string {
  const fin = hasFinalConsonant(word);
  return fin === true ? `${word}과` : `${word}와`;
}

/**
 * Cover the whole span with dictionary words, longest first.
 * Returns null when any character is left over, so a partial swap can never
 * leave debris like `현재是` behind: 目前是 is 目前 + a stranded 是, and a span
 * we cannot fully read is a span we do not touch.
 */
function cover(run: string, m: Matcher): string | null {
  const text = canonicalHan(run, SHINJITAI_MAP);
  let out = "";
  let last = "";
  for (let at = 0; at < text.length; ) {
    const entry = matchAt(m, text, at);
    if (entry) {
      out += entry[1];
      at += entry[0].length;
      last = entry[0];
      continue;
    }
    const rest = text.slice(at);
    const suffix = NOUN_SUFFIX.find(([s]) => s === rest);
    if (suffix && out) return out + suffix[1];
    if (rest === "是" && out && TIME_ADVERBS.has(last)) return out + "는";
    return null;
  }
  return out;
}

// Korean particles and postpositions as whole tokens only. 하고 is left out on
// purpose: it is also a verb ending, so 完全하고 is a word plus an ending, never
// a word plus a particle.
const EXACT_POSTPOS = /^(?:처럼|보다|마다|조차|마저|부터|까지|이나|이라|으로|에서|에서는|에서도|에게|에게서|라고|라는|라서|라며|이랑|와의|과의|와는|과는|와도|과도|와만|과만|으로서|으로써|으로부터|으로는|으로도|으로만|로서|로써|로부터|로는|로도|로만|이|가|을|를|은|는|의|에|도|만|께|와|과|로)$/u;

/**
 * A phrase is only ever a whole span. An adverb inside a longer run is not one
 * (一般情况 is not 일반적으로상황), and a run attached to a Korean word is read by
 * the token pass instead (可能합니다 reads 가능합니다, not 아마합니다) whenever the
 * word tables can read it. An exact particle after the run is a real boundary.
 */
function matchPhrase(run: string, prev: string, after: string, nouns: Matcher): string | null {
  const tail = /^[가-힣]+/u.exec(after)?.[0] ?? "";
  const attachedToWord = HANGUL.test(prev) || (tail !== "" && !EXACT_POSTPOS.test(tail));
  if (attachedToWord && (readMixedVariant(run) || readShinjitai(run, nouns))) return null;
  const text = canonicalHan(run, SHINJITAI_MAP);
  const phrases = getPhrases();
  const phrase = phrases.map.get(text);
  if (phrase) return phrase;
  // 目前是 → 현재는: a time adverb is the one noun a copula may follow.
  if (text.endsWith("是") && TIME_ADVERBS.has(text.slice(0, -1))) {
    const head = cover(text.slice(0, -1), phrases);
    if (head) return withTopicParticle(head);
  }
  return null;
}

/**
 * Unwrap a single Chinese function-word affix around a known noun or Hanja word.
 *
 * Runs only after whole-span dictionary and 236k word-table lookups fail, so real
 * Hanja words starting or ending with 的/和/请/中/下/里/未 (的確, 和平, 請求, 進行中)
 * always win before this runs.
 */
function readWrapped(run: string, prev: string, nouns: Matcher): string | null {
  if (run.length < 3) return null;
  const first = run[0];
  const lastChar = run[run.length - 1];

  // Leading 的 + known noun/Hanja (的实际 → 의 실제, 的影响 → 의 영향).
  if (first === "的") {
    const body = knownNoun(run.slice(1), nouns);
    if (body) return `의 ${body}`;
  }
  // Trailing 的 after any known noun/Hanja or nominal phrase (可用的 → 가용의, 之外的 → 이외의).
  if (lastChar === "的") {
    const headStr = run.slice(0, -1);
    const body = knownNoun(headStr, nouns)
      ?? (NOMINAL_PHRASE_DE.has(canonicalHan(headStr, SHINJITAI_MAP))
        ? getPhrases().map.get(canonicalHan(headStr, SHINJITAI_MAP)) ?? null
        : null);
    if (body) return `${body}의`;
  }
  // Locative suffix after a known noun (过程中 → 과정 중, 状态下 → 상태 하, 记忆里 → 기억 속).
  const loc = LOCATIVE_SUFFIX.get(lastChar);
  if (loc) {
    const body = knownNoun(run.slice(0, -1), nouns);
    if (body) return body + loc;
  }
  // Discourse/abstract subject noun + 是 (结果是 → 결과는, 原因是 → 원인은).
  if (lastChar === "是") {
    const headStr = run.slice(0, -1);
    if (TOPIC_COPULA_HEADS.has(canonicalHan(headStr, SHINJITAI_MAP))) {
      const body = knownNoun(headStr, nouns);
      if (body) return withTopicParticle(body);
    }
  }
  // 未 + known noun (未发现 → 미발견, 未完成 → 미완료).
  if (first === "未") {
    const body = knownNoun(run.slice(1), nouns);
    if (body) return `미${body}`;
  }
  // 和 + known noun (和密码 → 및 비밀번호 / 와 비밀번호) or known noun + 和 (效果和 → 효과와).
  if (first === "和") {
    const body = knownNoun(run.slice(1), nouns);
    if (body) {
      if (HANGUL.test(prev)) return `${hasFinalConsonant(prev) ? "과" : "와"} ${body}`;
      return `및 ${body}`;
    }
  }
  if (lastChar === "和") {
    const body = knownNoun(run.slice(0, -1), nouns);
    if (body) return withAndParticle(body);
  }
  // Polite 请/請 + known phrase or noun (请直接 → 직접, 请确认 → 확인).
  if (first === "请" || first === "請") {
    const rest = run.slice(1);
    const body = getPhrases().map.get(canonicalHan(rest, SHINJITAI_MAP)) ?? knownNoun(rest, nouns);
    if (body) return body;
  }
  // Known noun/action + aspect 了 (添加了 → 추가됨 instead of 첨가료).
  if (lastChar === "了") {
    const headStr = run.slice(0, -1);
    const body = knownNoun(headStr, nouns);
    if (body) return `${body}됨`;
  }
  return null;
}

// A Chinese compound is usually two words the tables already hold (业务流程 is
// 业务 + 流程), so reading the run as one unit and falling straight to single
// characters turned a readable compound into nonsense (업무류정). Longest known
// word first, curated word before Hanja reading, and every position must read.
// The whole-run word-table lookup runs before any splitting, so a genuine Korean
// Hanja compound (시행착오, 도서목록, 안전성) keeps its table reading.
const MAX_SEGMENT = 16;
const MAX_PARTIAL = 12;
// One-character noun suffixes a Chinese compound may end with.
const NOUN_TAIL = new Map([["化", "화"], ["性", "성"]]);

function knownNoun(segment: string, nouns: Matcher): string | null {
  return cover(segment, nouns) ?? readShinjitai(segment, nouns) ?? readMixedVariant(segment)?.reading ?? null;
}

// A leading connective or adverb phrase that is NOT a Korean Hanja noun modifier
// (但是, 如果, 因为, 即使, 或者, ...). Allowing it at position 0 of a compound turns
// 但是问题 into `하지만 문제` instead of `단시문제`, while leaving Hanja modifiers
// like 一般情况 (`일반상황`) untouched because `knownNoun("一般")` succeeds first.
function leadingConnective(segment: string, nouns: Matcher): string | null {
  if (segment.length < 2 || knownNoun(segment, nouns)) return null;
  return getPhrases().map.get(canonicalHan(segment, SHINJITAI_MAP)) ?? null;
}

// Slices keep the original characters: cover() canonicalizes internally, and
// canonicalizing the whole run up front would hide traditional forms (鬥, 檯)
// from readMixedVariant and readCharByChar.
function readSegments(run: string, nouns: Matcher): string | null {
  if (run.length < 3 || run.length > MAX_SEGMENT) return null;
  const suffix = NOUN_TAIL.get(run[run.length - 1]);
  if (suffix) {
    const head = knownNoun(run.slice(0, -1), nouns);
    if (head) return head + suffix;
  }
  if (run.length < 4) return null;
  const memo = new Map<number, string | null>();
  const read = (at: number): string | null => {
    if (at === run.length) return "";
    const cached = memo.get(at);
    if (cached !== undefined) return cached;
    let out: string | null = null;
    for (let len = Math.min(8, run.length - at); len >= 2 && out === null; len--) {
      const piece = run.slice(at, at + len);
      const head = knownNoun(piece, nouns);
      if (head) {
        const rest = read(at + len);
        if (rest === null) continue;
        out = head + rest;
        continue;
      }
      if (at === 0 && at + len < run.length) {
        const conn = leadingConnective(piece, nouns);
        if (!conn) continue;
        const rest = read(at + len);
        if (rest === null) continue;
        out = `${conn} ${rest}`;
      }
    }
    memo.set(at, out);
    return out;
  };
  return read(0);
}

/**
 * Half a compound: one 2+ character word the tables know, and one 2+ character
 * piece they do not. 缓存清理 is 캐시 + 청리 where only 清理 was guessed, so the
 * report names 清理 and not the whole span, and the same unknown root converges
 * across every compound it appears in (缓存清理, 内存清理, 日志清理).
 */
// Slices keep the original characters, like readSegments. wordInitial applies
// to the prefix only: a guessed first half starts a word (路由 → 노유), a guessed
// tail sits inside one (乾涸 → 건학).
function readPartialCompound(
  run: string,
  nouns: Matcher,
  wordInitial: boolean,
): { reading: string; guess: string; guessReading: string } | null {
  if (run.length < 4 || run.length > MAX_PARTIAL) return null;
  // Standard 2+2..8 compound split (preserves existing partial-compound behavior).
  if (run.length <= 8) {
    for (let len = run.length - 2; len >= 2; len--) {
      const headSlice = run.slice(0, len);
      const tailSlice = run.slice(len);
      const head = knownNoun(headSlice, nouns);
      if (head) {
        const tail = readCharByChar(tailSlice, { wordInitial: false, shinjitai: SHINJITAI_MAP });
        if (tail) return { reading: head + tail, guess: tailSlice, guessReading: tail };
        continue;
      }
      const conn = leadingConnective(headSlice, nouns);
      if (conn) {
        const tail = readCharByChar(tailSlice, { wordInitial: true, shinjitai: SHINJITAI_MAP });
        if (tail) return { reading: `${conn} ${tail}`, guess: tailSlice, guessReading: tail };
        continue;
      }
      const guessed = readCharByChar(headSlice, { wordInitial, shinjitai: SHINJITAI_MAP });
      if (!guessed) continue;
      const rest = knownNoun(tailSlice, nouns);
      if (rest) return { reading: guessed + rest, guess: headSlice, guessReading: guessed };
    }
  }
  // Long clause whose tail is 100% covered by known nouns (e.g. 有两类问题需要修复):
  // keep the known tail intact and guess only the 1-character leading verb/marker.
  if (run.length >= 5) {
    const rest = readSegments(run.slice(1), nouns);
    if (rest) {
      const lead = readCharByChar(run[0], { wordInitial, shinjitai: SHINJITAI_MAP });
      if (lead) return { reading: `${lead}${rest}`, guess: run[0], guessReading: lead };
    }
  }
  return null;
}

/**
 * Read a span that carries Japanese-only character forms: 変化 is in no Korean
 * table because a Korean writer types 변화 or 變化. Mapping the characters to the
 * form the bundled word table holds and reading that keeps a single rule for
 * every span: a word we cannot read uniquely is reported, never guessed.
 */
export function readShinjitai(run: string, nouns: Matcher = getNouns()): string | null {
  let han = "";
  let mapped = false;
  for (const char of run) {
    const korean = SHINJITAI_MAP.get(char);
    if (korean) mapped = true;
    han += korean ?? char;
  }
  if (!mapped) return null;
  return cover(han, nouns) ?? readMixedHanja(han)?.reading ?? null;
}

/**
 * Read a Han span, falling back to the traditional spelling of its simplified
 * characters. A simplified leak (活跃) was in no word entry, so the dictionary
 * could only report it; the traditional form (活躍) is what the table holds.
 *
 * A character with several traditional forms (发: 發/髮) is read only when every
 * readable form agrees on one Korean word, so an ambiguous span is still
 * reported instead of guessed.
 */
function readMixedVariant(token: string): { source: string; reading: string } | undefined {
  const direct = readMixedHanja(token);
  if (direct) return direct;
  const han = /^\p{Script=Han}+/u.exec(token)?.[0] ?? "";
  if (!han) return undefined;
  const tail = token.slice(han.length);
  let found: { source: string; reading: string } | undefined;
  for (const form of traditionalForms(han)) {
    // One character per position, so the form's source length still measures the
    // span in the original text.
    const reading = readMixedHanja(form + tail);
    if (!reading) continue;
    if (found && found.reading !== reading.reading) return undefined;
    found ??= reading;
  }
  return found;
}

// Swapping words swaps the final consonant, so the particle that follows can
// end up wrong: 修改가 becomes 수정가 instead of 수정이.
//
// The whole Hangul tail has to match an entry. Looking at its first character
// only was what turned 修改가능합니다 into 수정이능합니다: 가능 is not a particle,
// and nothing but a whole-token match can tell the two apart.
const PARTICLE_TO_FINAL: Readonly<Record<string, string>> = {
  가: "이", 는: "은", 를: "을", 와: "과",
  와의: "과의", 와는: "과는", 와도: "과도", 와만: "과만",
  랑: "이랑", 라: "이라", 라고: "이라고", 라는: "이라는", 라서: "이라서", 라며: "이라며",
};
const PARTICLE_TO_VOWEL: Readonly<Record<string, string>> = {
  이: "가", 은: "는", 을: "를", 과: "와",
  과의: "와의", 과는: "와는", 과도: "와도", 과만: "와만",
  이랑: "랑", 이라: "라", 이라고: "라고", 이라는: "라는", 이라서: "라서", 이라며: "라며",
};
// 로 is the vowel form and 으로 the consonant form, so the two families mirror
// each other. ㄹ takes the vowel form (파일로, 모듈로), everything else with a
// final consonant takes 으로 (수정으로).
const RO_TO_FINAL: Readonly<Record<string, string>> = {
  로: "으로", 로서: "으로서", 로써: "으로써", 로부터: "으로부터",
  로는: "으로는", 로도: "으로도", 로만: "으로만",
};
const RO_TO_VOWEL: Readonly<Record<string, string>> = {
  으로: "로", 으로서: "로서", 으로써: "로써", 으로부터: "로부터",
  으로는: "로는", 으로도: "로도", 으로만: "로만",
};
const RIEUL = 8;

export function fixParticle(word: string, after: string): { replacement: string; consumed: number } | null {
  // Replacement can end in a loanword (커버), and only Hangul carries a patchim.
  if (!word || !HANGUL.test(word[word.length - 1])) return null;
  const tail = /^[가-힣]+/u.exec(after)?.[0] ?? "";
  if (!tail || WORD_CHAR.test(after[tail.length] ?? "")) return null;
  const fin = (word.charCodeAt(word.length - 1) - 0xac00) % 28;
  // ㄹ keeps the consonant forms for 이/은/을/과 (연결이, 연결을) but takes the vowel
  // form for 로 (연결로, 파일로).
  const replacement = fin === 0
    ? PARTICLE_TO_VOWEL[tail] ?? RO_TO_VOWEL[tail]
    : PARTICLE_TO_FINAL[tail] ?? (fin === RIEUL ? RO_TO_VOWEL[tail] : RO_TO_FINAL[tail]);
  return replacement ? { replacement, consumed: tail.length } : null;
}

/** A leak site. `zh-guess` was rewritten from character readings; the rest were left as they came. */
export interface Finding {
  kind: "zh-unknown" | "ja-unknown" | "ja-shinjitai" | "ja-kana" | "zh-spaced" | "zh-guess";
  text: string;
  why: string;
  /** Rewritten text when the sanitizer guessed a replacement (e.g. `zh-guess`). */
  out?: string;
  /** Which fallback produced the guess. */
  rule?: "char" | "partial";
}

// Particles and postpositions after an unread Han span separate a standalone
// span (`zh-spaced`) from one glued to a Korean stem (`zh-unknown`).
const POSTPOS = /^(?:처럼|보다|마다|조차|마저|부터|까지|이나|이라|으로|에서|라고|라는|이랑|하고|와의|과의|으로서|으로써|이|가|을|를|은|는|의|에|도|만|께|와|과|로)/u;
// Latin characters and digits also count as attachment points for a leak.
const GLUE = /[가-힣A-Za-z0-9]/u;

// A citation list (北京市·上海市·深圳市) is names, not leaks: skip a span that is
// joined to its neighbour by a middle dot or sits inside one.
function cited(line: string, at: number, len: number): boolean {
  const before = line.slice(0, at);
  const after = line.slice(at + len);
  return /[·・]\s*$/.test(before) || /^\s*[·・]/.test(after);
}

export interface ProcessResult {
  text: string;
  count: number;
  findings: Finding[];
}

export interface SanitizeResult {
  text: string;
  count: number;
}

const MAX_FINDINGS = 20;
const clip = (text: string) => (text.length > 40 ? `${text.slice(0, 40)}…` : text);

// A line is Japanese prose (original or quotation) when kana carries it rather
// than the Korean around it. これは…です is 5 kana against 3 Hangul; a single
// leaked新たに in a Korean heading is 2 against 5, so the leak still gets read.
const JA_KANA_MIN = 3;
const JA_DENSITY = 0.4;

function isJapaneseLine(line: string): boolean {
  const kana = line.match(KANA_ALL)?.length ?? 0;
  if (kana < JA_KANA_MIN) return false;
  const hangul = line.match(HANGUL_ALL)?.length ?? 0;
  return kana / (kana + hangul) >= JA_DENSITY;
}

const LABEL = /^(\uFEFF? {0,3}(#{1,6}[ \t]+|[-+*][ \t]+)?(?:\*\*|__)?)([\p{Script=Han}\u3040-\u30ff]+)(?:\*\*|__)?([ \t]*[:：](?:\*\*|__)?)?/u;

function japaneseHeading(line: string, nextLine: string) {
  const match = LABEL.exec(line);
  if (!match) return;
  const [matched, prefix, marker, label, colon] = match;
  const reading = readJapaneseHeading(label);
  if (!reading) return;
  const rest = line.slice(matched.length).trim();
  if (!colon && (!marker?.startsWith("#") || !/^#*$/.test(rest))) return;
  const body = (colon && rest) || nextLine;
  if (/^ {0,3}(?:#{1,6}[ \t]+|>)/u.test(body) || !/[가-힣]{2}/u.test(body) || KANA.test(body)) return;
  return { at: prefix.length, label, reading };
}

/**
 * 개항(開港): Han inside brackets right after Hangul is a Hanja gloss, not a leak.
 * Only the two characters before the span are read, so a bracket earlier on the
 * same line cannot protect it.
 */
function isGloss(line: string, at: number, next: string): boolean {
  return GLOSS_BEFORE.test(line.slice(Math.max(0, at - 2), at)) && CLOSE.test(next);
}

export interface ProcessOptions {
  /** Return true to leave a span alone: the user asked about it. */
  protect?: (span: string) => boolean;
  /**
   * Names the reply must keep in Korean, from the user's own local file. The core
   * takes them as data and never touches the filesystem.
   */
  extraLexicon?: ReadonlyArray<readonly [string, string]>;
}

/**
 * Replace leaked Chinese and Japanese in Korean replies.
 *
 * Japanese lines and quotations holding kana keep their text, as do code blocks,
 * inline code, URLs, Hanja glosses, middle-dot citation lists, and terms the
 * user asked about. Remaining Han leaks are read from the curated and bundled
 * word tables first, then split as compounds or read character by character
 * (`zh-guess`) so only characters with no reading in either table stay as Han.
 */
export function processText(text: string, options: ProcessOptions = {}): ProcessResult {
  if (!text || !HANGUL.test(text)) return { text, count: 0, findings: [] };
  const protect = options.protect;
  const nouns = nounMatcher(options.extraLexicon);

  const findings: Finding[] = [];
  const flag = (kind: Finding["kind"], at: string, why: string, extra?: { out?: string; rule?: Finding["rule"] }) => {
    if (findings.length < MAX_FINDINGS) {
      const entry: Finding = { kind, text: clip(at), why };
      if (extra?.out) entry.out = clip(extra.out);
      if (extra?.rule) entry.rule = extra.rule;
      findings.push(entry);
    }
  };
  let count = 0;

  const passLine = (line: string, nextLine?: string): string => {
    const heading = nextLine === undefined ? undefined : japaneseHeading(line, nextLine);
    if (heading && !protect?.(heading.label)) {
      const { at, label, reading } = heading;
      line = line.slice(0, at) + reading + line.slice(at + label.length);
      count++;
    }
    // Japanese original or quotation: the line reads as Japanese.
    if (isJapaneseLine(line)) return line;
    const original = line;
    const originalQuotes = japaneseQuotes(original);
    line = original.replace(HAN_TOKEN, (token: string, at: number) => {
      if (!HANGUL.test(token)) return token;
      const reading = readMixedVariant(token);
      if (!reading) return token;
      // A curated noun wins over a character reading, but a phrase does not: the
      // token carries a Korean ending (可能합니다, 完全한), and only the word-table
      // reading of the whole token keeps it (가능합니다, 완전한).
      const hanPrefix = /^\p{Script=Han}+/u.exec(token)?.[0] ?? "";
      if (hanPrefix && cover(hanPrefix, nouns)) return token;
      const end = at + token.length;
      if (WORD_CHAR.test(original[end] ?? "")) return token;
      // 개항(開港) is a gloss: a Hangul word, then the bracket, then the Han.
      if (isGloss(original, at, original[end] ?? "")) return token;
      if (cited(original, at, token.length)) return token;
      // Only a quotation that reads as Japanese is out of bounds; Korean prose may
      // quote a Hanja term and still want it read.
      if (originalQuotes.some(([start, stop]) => at >= start && end <= stop)) return token;
      const spelled = token.slice(0, reading.source.length);
      if (protect?.(token) || protect?.(reading.source) || protect?.(spelled)) return token;
      if (protect && [...reading.source.matchAll(CJK_RUN)].some(([span]) => protect(span))) return token;
      // Dictionary word readings are not evidence of a translated passage, so they
      // do not count towards the translation cap.
      count++;
      // A particle riding on the token keeps the final consonant of the Chinese
      // word: 消息를 must read 메시지를, not 소식를.
      const tail = token.slice(reading.source.length);
      const repaired = fixParticle(reading.reading, tail);
      return reading.reading + (repaired ? repaired.replacement + tail.slice(repaired.consumed) : tail);
    });

    let out = "";
    let last = 0;
    const quotes = japaneseQuotes(line);
    for (const match of line.matchAll(CJK_RUN)) {
      const at = match.index ?? 0;
      const run = match[0];
      if (quotes.some(([s, e]) => at >= s && at + run.length <= e)) {
        out += line.slice(last, at) + run;
        last = at + run.length;
        continue;
      }
      out += line.slice(last, at);
      const prev = line[at - 1] ?? "";
      const after = line.slice(at + run.length);
      const next = after[0] ?? "";
      last = at + run.length;

      const gloss = isGloss(line, at, next);
      const touchesKana = KANA.test(prev) || KANA.test(next);
      const attached = GLUE.test(prev) || (HANGUL.test(next) && !POSTPOS.test(after));
      const isJapanese = KANA.test(run);
      if (gloss || touchesKana) {
        out += run;
        continue;
      }
      // A kana tail belongs to the Korean word before it, not to a Japanese
      // sentence: read it and move on. Dictionary entries win when present.
      if (KANA.test(run[0] ?? "") && !cover(run, getJa()) && !protect?.(run)) {
        const tailKana = kanaTail(run, prev, after);
        if (tailKana) {
          if (tailKana.trimPrev) out = out.slice(0, -1);
          out += tailKana.text;
          count++;
          continue;
        }
      }
      if (protect?.(run)) {
        // Content the user asked about: not a leak, and not a finding either.
        out += run;
        continue;
      }
      const shinjitai = SHINJITAI_ANY.test(run);
      // A phrase is a whole span; a noun may fill one. Both beat the 236k table,
      // whose literal reading of a compound is a coinage nobody types (대마심사).
      // A cited name list (青石·白霧·長風) is out of reach either way.
      const korean =
        (isJapanese ? cover(run, getJa()) : matchPhrase(run, prev, after, nouns) ?? cover(run, nouns)) ??
        readShinjitai(run, nouns) ??
        (isJapanese || cited(line, at, run.length) ? null : readMixedVariant(run)?.reading ?? readWrapped(run, prev, nouns));
      if (!korean) {
        // Last resort before the span is left in Chinese: read it character by
        // character. A word the tables know never reaches here, so this only
        // fills the gap they leave, including Chinese-only words (身子) and names
        // (广州市) that have no Korean word entry at all. The guards the token pass
        // applies are repeated on the whole word: a run that is only part of a
        // protected term, a Hanja gloss, or a citation is not guessed at.
        const tailHangul = /^[가-힣]*/u.exec(after)?.[0] ?? "";
        const head = /[\p{Script=Han}가-힣]*$/u.exec(line.slice(0, at))?.[0] ?? "";
        const word = head + run + tailHangul;
        // A term the user asked about can be the word itself or a part of it, so
        // every span that contains this run is offered to the protect predicate.
        let asked = false;
        for (let start = 0; start <= head.length && !asked; start++) {
          for (let end = 0; end <= tailHangul.length && !asked; end++) {
            asked = Boolean(protect?.(word.slice(start, word.length - tailHangul.length + end)));
          }
        }
        const protectedSpan =
          /[·・]\s*$/u.test(line.slice(0, at - head.length)) || /^\s*[·・]/u.test(after.slice(tailHangul.length))
          || isGloss(line, at - head.length, after[tailHangul.length] ?? "")
          || asked;
        if (protectedSpan) {
          out += run;
          continue;
        }
        let guessed: string | undefined;
        // The span to report: only a guess is reported, and only the part that was
        // guessed. A compound the tables split needs no warning.
        let guessSpan: string | null = null;
        let guessOut: string | undefined;
        let guessRule: Finding["rule"];
        if (!isJapanese) {
          const split = readSegments(run, nouns);
          if (split) guessed = split;
          else {
            const partial = readPartialCompound(run, nouns, !HANGUL.test(prev));
            if (partial) {
              guessed = partial.reading;
              guessSpan = partial.guess;
              guessOut = partial.guessReading;
              guessRule = "partial";
            } else {
              // readMixedVariant already ran in the reading chain above.
              guessed = readCharByChar(run, { wordInitial: !HANGUL.test(prev), shinjitai: SHINJITAI_MAP });
              if (guessed) {
                guessSpan = run;
                guessOut = guessed;
                guessRule = "char";
              }
            }
          }
        }
        if (guessed) {
          const fixed = fixParticle(guessed, after);
          out += fixed ? `${guessed}${fixed.replacement}` : guessed;
          if (fixed) last += fixed.consumed;
          count++;
          if (guessSpan) {
            flag("zh-guess", guessSpan, "no dictionary reading, read per character", { out: guessOut, rule: guessRule });
          }
          continue;
        }
        // Attached spans are the leak signature. Spaced spans are reported too,
        // under their own kind, because 造字를 is a leak while 北京市처럼 is a name
        // that no table reads. Kana-bearing spans always classify as Japanese,
        // even when they also carry a shinjitai character (同じ揺れ, 時点で).
        if (isJapanese) {
          if (!HAN.test(run)) {
            flag("ja-kana", run, "kana run, no dictionary reading");
          } else if (attached || shinjitai) {
            flag("ja-unknown", run, "Japanese leak, no dictionary reading");
          }
        } else if (shinjitai) {
          flag("ja-shinjitai", run, "Japanese shinjitai, no word-table reading");
        } else if (attached) {
          flag("zh-unknown", run, "Han leak, no dictionary reading");
        } else {
          const chars = [...run].length;
          if (chars >= 2 && chars <= 4 && !cited(line, at, run.length)) {
            flag("zh-spaced", run, "spaced Han span, needs context");
          }
        }
        out += run;
        continue;
      }
      const fixed = fixParticle(korean, after);
      out += fixed ? `${korean}${fixed.replacement}` : korean;
      if (fixed) last += fixed.consumed;
      count++;
    }
    return out + line.slice(last);
  };

  // Mask code spans and URLs with Private Use Area placeholders instead of
  // slicing lines at their boundaries: an inline code span or URL on the same
  // line must not break heading detection, Japanese line density, or quotes.
  let mark = "\uE000";
  while (text.includes(mark)) mark += "\uE001";
  const encodeId = (n: number) => [...String(n)].map((d) => String.fromCharCode(0xe010 + Number(d))).join("");
  const decodeId = (s: string) => Number([...s].map((c) => String(c.charCodeAt(0) - 0xe010)).join(""));
  const saved: string[] = [];
  let masked = "";
  let last = 0;
  for (const [start, end] of protectedRanges(text)) {
    const slice = text.slice(start, end);
    const id = encodeId(saved.length);
    saved.push(slice);
    const token = slice.includes("\n") ? `${mark}${id}\n${mark}` : `${mark}${id}${mark}`;
    masked += text.slice(last, start) + token;
    last = end;
  }
  masked += text.slice(last);
  if (!HANGUL.test(masked)) return { text, count: 0, findings: [] };

  const processed = masked
    .split("\n")
    .map((line, index, lines) => {
      const next = lines[index + 1];
      return passLine(line, (next?.trim() ? next : lines[index + 2]) ?? "");
    })
    .join("\n");

  const out = saved.length
    ? processed.replace(new RegExp(`${mark}([\\uE010-\\uE019]+)\\n?${mark}`, "gu"), (_, id: string) => saved[decodeId(id)])
    : processed;
  return { text: out, count, findings };
}

/** Existing API: rewrite and report how many words were replaced. */
export function sanitize(text: string): SanitizeResult {
  const { text: fixed, count } = processText(text);
  return { text: fixed, count };
}

/** Leak and character-guess sites recorded during the pass. */
export function diagnose(text: string): Finding[] {
  return processText(text).findings;
}

/**
 * Spans the user's own messages asked about, so an answer must keep them.
 *
 * Accepts either the latest user message (string) or a list of recent user
 * messages ordered most-recent first. A pasted document is not a question about
 * a term: once a message is long, only spans the user actually delimited (quotes,
 * backticks) count. Earlier short messages in the session contribute their
 * CJK/kana spans too so artist names and terms discussed a turn or two ago stay
 * protected instead of being mangled or repeatedly flagged.
 */
export function askedSpans(messages: string | readonly string[]): (span: string) => boolean {
  const list = typeof messages === "string" ? (messages ? [messages] : []) : messages.filter(Boolean);
  if (!list.length) return () => false;
  const delimited = /[`"“‘「『']([^`"”’」』']{1,20})[`"”’」』']/gu;
  const terms = new Set<string>();
  for (let i = 0; i < list.length; i++) {
    const msg = list[i];
    for (const m of msg.matchAll(delimited)) terms.add(m[1].trim());
    // Earlier short turns preserve any CJK/kana terms the user named directly.
    if (i > 0 && msg.length <= 400) {
      for (const m of msg.matchAll(CJK_RUN)) terms.add(m[0]);
    }
  }
  // A short latest question is about its terms even without quotes.
  const latest = list[0];
  const shortLatest = latest.length <= 400;
  return (span: string) => terms.has(span) || (shortLatest && latest.includes(span));
}
