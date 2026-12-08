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
    const forms = values.split(SEP).filter((form) => form.length === 1);
    FORMS.set(char, forms);
    for (const form of forms) {
      const seen = TRAD_TO_SIMP.get(form);
      if (seen === undefined || (!BMP.test(seen) && BMP.test(char))) TRAD_TO_SIMP.set(form, char);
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
