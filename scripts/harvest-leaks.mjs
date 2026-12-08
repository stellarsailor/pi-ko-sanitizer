#!/usr/bin/env node
// List the spans that leaked in real replies, so the curated table grows from
// what actually happened instead of from guesses.
//
// The extension logs a redacted digest unless PI_KO_SANITIZER_LOG_TEXT=1, so a
// log written without it carries no text and this prints nothing to add.
import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { LEXICON, JAPANESE_LEAKS, SHINJITAI } from "../src/lexicon.ts";
import { canonicalHan } from "../src/variants.ts";

const LOG = join(homedir(), ".pi", "agent", "logs", "ko-sanitizer-diag.jsonl");
// zh-guess was rewritten from character readings: still worth reviewing, because
// a wrong reading lands in the reply.
const ACTIONABLE = new Set(["zh-unknown", "zh-spaced", "ja-unknown", "ja-shinjitai", "ja-kana", "zh-guess"]);

export function harvest(lines) {
  const counts = new Map();
  let withText = 0;
  for (const line of lines) {
    let record;
    try {
      record = JSON.parse(line);
    } catch {
      continue;
    }
    if (record?.msg !== "findings" || !Array.isArray(record.findings)) continue;
    for (const finding of record.findings) {
      if (typeof finding?.text !== "string" || !finding.text) continue;
      if (!ACTIONABLE.has(finding.kind)) continue;
      withText++;
      const key = `${finding.kind}\t${finding.text}`;
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
  }
  // Older logs can hold traditional or Japanese-only spellings (緩存, 數據), so
  // both sides are canonicalized before the known check.
  const shinjitaiMap = new Map(SHINJITAI);
  const known = new Set([
    ...LEXICON.map(([key]) => canonicalHan(key, shinjitaiMap)),
    ...JAPANESE_LEAKS.map(([key]) => canonicalHan(key, shinjitaiMap)),
  ]);
  return [...counts]
    .map(([key, count]) => {
      const [kind, text] = key.split("\t");
      return { kind, text, count, known: known.has(canonicalHan(text, shinjitaiMap)) };
    })
    .sort((a, b) => b.count - a.count || a.text.localeCompare(b.text))
    .map((row) => ({ ...row, spans: withText }));
}

function readLog() {
  const lines = [];
  for (const path of [`${LOG}.1`, LOG]) {
    try {
      lines.push(...readFileSync(path, "utf8").split("\n"));
    } catch {
      // A missing rotated file is normal on a fresh setup.
    }
  }
  return lines;
}

if (import.meta.main) {
  // A span seen twice or more is what to add first: an unknown root now converges
  // across the compounds it appears in (缓存清理, 内存清理 → 清理), so the repeat
  // count separates a real word from a name or a quote. --min 1 lists the tail too.
  const args = process.argv.slice(2);
  const minIndex = args.indexOf("--min");
  const min = minIndex === -1 ? 2 : Number(args[minIndex + 1] ?? 2);
  const limit = Number(args.find((arg, at) => !arg.startsWith("--") && args[at - 1] !== "--min") ?? 40);
  const rows = harvest(readLog());
  if (!rows.length) {
    console.log(`원문이 담긴 기록이 없습니다. PI_KO_SANITIZER_LOG_TEXT=1 로 Pi를 다시 시작한 뒤 다시 실행하세요.\n로그: ${LOG}`);
    process.exit(0);
  }
  const addable = rows.filter((row) => !row.known && row.count >= min);
  console.log(`표에 넣을 후보 (원문 기록 ${rows[0].spans}건, ${min}회 이상)\n`);
  if (!addable.length) console.log("없습니다.");
  for (const row of addable.slice(0, limit)) {
    console.log(`${String(row.count).padStart(3)}  ${row.kind.padEnd(12)} ${row.text}`);
  }
  const rare = rows.filter((row) => !row.known && row.count < min).length;
  if (rare) console.log(`\n${min}회 미만인 ${rare}종은 건너뛰었습니다(--min 1로 실행하면 전부 나옵니다).`);
}
