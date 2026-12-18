import { readWordTable } from "./word-data.ts";

// The 236k Hanja word table holds the traditional spellings Korean writers use,
// so a simplified character is in no entry. This table maps each simplified
// character to the traditional forms the word tables can read.
// Source: OpenCC STCharacters.txt (Apache-2.0), see src/data/NOTICE.md.
const SEP = "\u0001";
const FORMS = new Map<string, string[]>();
// Reverse direction, so the whole table can be looked up under one spelling:
// traditional char -> canonical simplified char.
const TRAD_TO_SIMP = new Map<string, string>();
// STCharacters lists two simplified forms for some characters (劃 -> 划, 㓰), and the
// Extension A form is not what anyone types. Standard BMP ideographs win.
const BMP = /[\u4e00-\u9fff]/u;
// Modern PRC/TW traditional glyphs mapped onto the KS X 1001 orthodox Hanja form
// that libhangul's 236k word table indexes. Every key has 0 entries in hanja.tsv.gz
// while its target has active Korean words (e.g. 教→敎 1,328 words, 產→産 1,187,
// 真→眞 676, 清→淸 587, 查→査 511, 絕→絶 458).
export const KOREAN_HANJA_VARIANTS: ReadonlyArray<readonly [string, string]> = [
  ["教", "敎"], ["產", "産"], ["青", "靑"], ["証", "證"], ["真", "眞"],
  ["清", "淸"], ["查", "査"], ["衞", "衛"], ["強", "强"], ["絕", "絶"],
  ["為", "爲"], ["眾", "衆"], ["鄉", "鄕"], ["羣", "群"], ["冰", "氷"],
  ["研", "硏"], ["尚", "尙"], ["鎮", "鎭"], ["祕", "秘"], ["啟", "啓"],
  ["值", "値"], ["概", "槪"], ["即", "卽"], ["豐", "豊"], ["晚", "晩"],
  ["妝", "粧"], ["污", "汚"], ["汙", "汚"], ["敘", "敍"], ["既", "旣"],
  ["迴", "廻"], ["慎", "愼"], ["填", "塡"], ["耻", "恥"], ["艷", "艶"],
  ["豔", "艶"], ["緒", "緖"], ["麪", "麵"], ["顛", "顚"], ["燄", "焰"],
  ["敕", "勅"], ["併", "倂"], ["戻", "戾"], ["吞", "呑"], ["抬", "擡"],
  ["綫", "線"], ["嶋", "島"], ["窗", "窓"], ["滙", "匯"],
];
const KOREAN_VARIANT_MAP = new Map<string, string>(KOREAN_HANJA_VARIANTS);
// A run with many ambiguous characters multiplies into dozens of lookups, so the
// cap keeps one leak from stalling the pass. An over-long run keeps the direct
// reading it already had.
const MAX_FORMS = 12;
const RETRY_DELAY_MS = 5_000;
let loaded = false;
let retryAt = 0;

function load(): void {
  if (loaded || Date.now() < retryAt) return;
  const table = readWordTable("hanzi-simplified");
  if (!table) {
    retryAt = Date.now() + RETRY_DELAY_MS;
    return;
  }
  for (const row of table.split("\n")) {
    const [char, values] = row.split("\t");
    if (!char || char.length !== 1 || !values) continue;
    const rawForms = values.split(SEP).filter((form) => form.length === 1);
    // Fold dead modern glyphs onto their KS X 1001 equivalents so OpenCC outputs
    // like 产→產 and 绝→絕 land on 産 and 絶 in the Korean word table.
    const forms = [...new Set(rawForms.map((form) => KOREAN_VARIANT_MAP.get(form) ?? form))]
      .filter((form) => form !== char);
    if (forms.length) FORMS.set(char, forms);
    for (const form of rawForms) {
      const seen = TRAD_TO_SIMP.get(form);
      if (seen === undefined || (!BMP.test(seen) && BMP.test(char))) TRAD_TO_SIMP.set(form, char);
    }
    for (const form of forms) {
      const seen = TRAD_TO_SIMP.get(form);
      if (seen === undefined || (!BMP.test(seen) && BMP.test(char))) TRAD_TO_SIMP.set(form, char);
    }
  }
  // Bridge modern glyphs that OpenCC leaves unchanged (真, 清, 即, 查, 教, ...).
  for (const [modern, korean] of KOREAN_HANJA_VARIANTS) {
    const existing = FORMS.get(modern);
    if (!existing) FORMS.set(modern, [korean]);
    else if (!existing.includes(korean)) existing.push(korean);
    if (!TRAD_TO_SIMP.has(korean)) {
      TRAD_TO_SIMP.set(korean, TRAD_TO_SIMP.get(modern) ?? modern);
    }
  }
  if (FORMS.size === 0) retryAt = Date.now() + RETRY_DELAY_MS;
  else loaded = true;
}

export function isVariantsLoaded(): boolean {
  load();
  return loaded;
}

/**
 * One spelling per word, for dictionary lookup.
 *
 * The dictionary is written in simplified characters, so a traditional (緩存) or
 * Japanese-only (関連) spelling of the same word would miss every entry. Mapping
 * each character to its canonical simplified form first makes all three
 * spellings land on one key. Character-for-character, so positions in the result
 * still measure the original text.
 */
export function canonicalHan(run: string, shinjitai?: ReadonlyMap<string, string>): string {
  if (!run) return run;
  load();
  if (TRAD_TO_SIMP.size === 0) return run;
  let out = "";
  for (const char of run) {
    const hanja = shinjitai?.get(char) ?? char;
    out += TRAD_TO_SIMP.get(hanja) ?? hanja;
  }
  return out;
}

/**
 * Traditional spellings of a Han run, without the run itself.
 *
 * Each position keeps the original character as well, because the same
 * character can be both scripts (后 is 후 and 後). An empty result means the run
 * is already traditional or too ambiguous to enumerate.
 */
export function traditionalForms(run: string): string[] {
  if (!run) return [];
  load();
  if (FORMS.size === 0) return [];
  let runs = [""];
  for (const char of run) {
    const forms = FORMS.get(char);
    const options = forms ? [...new Set([char, ...forms])] : [char];
    if (runs.length * options.length > MAX_FORMS) return [];
    const grown: string[] = [];
    for (const prefix of runs) for (const option of options) grown.push(prefix + option);
    runs = grown;
  }
  return runs.filter((form) => form !== run);
}
