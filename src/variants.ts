import { readWordTable } from "./word-data.ts";

// The 236k Hanja word table holds the traditional spellings Korean writers use,
// so a simplified character is in no entry. This table maps each simplified
// character to the traditional forms the word tables can read.
// Source: OpenCC STCharacters.txt (Apache-2.0), see src/data/NOTICE.md.
const SEP = "\u0001";
const FORMS = new Map<string, string[]>();
// A run with many ambiguous characters multiplies into dozens of lookups, so the
// cap keeps one leak from stalling the pass. An over-long run keeps the direct
// reading it already had.
const MAX_FORMS = 12;
let loaded = false;

function load(): void {
  if (loaded) return;
  loaded = true;
  try {
    for (const row of readWordTable("hanzi-simplified").split("\n")) {
      const [char, values] = row.split("\t");
      if (!char || char.length !== 1 || !values) continue;
      FORMS.set(char, values.split(SEP));
    }
  } catch {
    // A missing supplemental table must not drop or delay the reply.
    FORMS.clear();
  }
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
