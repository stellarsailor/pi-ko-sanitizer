import { appendFileSync, chmodSync, mkdirSync, readFileSync, renameSync, statSync } from "node:fs";
import { createHash } from "node:crypto";
import { homedir } from "node:os";
import { join } from "node:path";
import type { ExtensionAPI, ExtensionContext } from "@earendil-works/pi-coding-agent";
import { preloadWordTables } from "./hanja.ts";
import { processText, askedSpans, type Finding } from "./sanitize.ts";

// Uncertain leaks go here, never into the reply. One JSON object per line.
const DIR = join(homedir(), ".pi", "agent", "logs");
const LOG = join(DIR, "ko-sanitizer-diag.jsonl");
// Names that must survive in Korean, kept out of the published package: the reply
// log and this file are the only place a personal name belongs.
const LOCAL_LEXICON = join(homedir(), ".pi", "agent", "ko-sanitizer-lexicon.json");
const MAX_LOG = 512 * 1024;
const DEBUG = Boolean(process.env.PI_KO_SANITIZER_DEBUG);
// Raw leak text is off by default: the log is a counter, not a copy of the
// reply. Set PI_KO_SANITIZER_LOG_TEXT=1 when you need to read the spans.
const LOG_TEXT = process.env.PI_KO_SANITIZER_LOG_TEXT === "1";
// PI_KO_SANITIZER_OFF=1 loads the package but does not edit or log replies.
const OFF = process.env.PI_KO_SANITIZER_OFF === "1";

// The log holds model text inside 40-character windows, so a key that rode
// along in a reply would be written to disk. Nothing here is worth that risk:
// anything shaped like a credential becomes a marker before it is logged.
const SECRET = new RegExp(
  [
    // vendor prefixes with a separator, anchored so task_manager stays text
    "\\b(?:sk|ghp|gho|ghu|ghs|ghr|glpat|xox[abprs])[-_][A-Za-z0-9_-]{6,}",
    "(?:AKIA|ASIA|AIza)[A-Za-z0-9_-]{8,}|ya29\\.[A-Za-z0-9_\\-]{8,}",
    "eyJ[A-Za-z0-9_\\-.]{10,}",
    "\\b(?:[A-Za-z0-9]{3,}[_-])?(?:api[_-]?key|apikey|access[_-]?token|access[_-]?key|secret[_-]?key|client[_-]?secret|password|passwd|pwd)\\b\\s*[=:]\\s*\\S+",
    "\\bbearer\\s+[A-Za-z0-9._-]{8,}",
    "\\b\\d{8,10}:AA[A-Za-z0-9_-]{30,}",
  ].join("|"),
  "gi",
);

export function redact(value: unknown): string {
  const text = String(value ?? "");
  return text.replace(SECRET, (m) => `<redacted:${m.slice(0, 4)}…${m.length}>`);
}

function safe(value: unknown): unknown {
  if (typeof value === "string") return redact(value);
  if (Array.isArray(value)) return value.map(safe);
  if (value && typeof value === "object") {
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, safe(v)]));
  }
  return value;
}

let logModeSet = false;

function log(record: Record<string, unknown>) {
  const line = JSON.stringify(safe(record));
  try {
    if (statSync(LOG).size > MAX_LOG) {
      renameSync(LOG, `${LOG}.1`);
      // The rotated file inherits the old mode, so tighten it here and re-apply
      // 0600 to the newly created log below.
      try { chmodSync(`${LOG}.1`, 0o600); } catch { /* no POSIX modes */ }
      logModeSet = false;
    }
    appendFileSync(LOG, `${line}\n`, { mode: 0o600 });
  } catch {
    try {
      mkdirSync(DIR, { recursive: true, mode: 0o700 });
      appendFileSync(LOG, `${line}\n`, { mode: 0o600 });
    } catch {
      // A missing diagnostic log must never cost the user their reply.
      return;
    }
  }
  // mode is only applied when the file is created, so an existing 0644 log keeps
  // its permissions until chmod runs. Once per process, and after a rotation.
  if (logModeSet) return;
  try {
    chmodSync(LOG, 0o600);
    logModeSet = true;
  } catch {
    // A log on a filesystem without POSIX modes is not worth a failed reply.
  }
}

/** Read the optional local names file: {"山田太郎": "야마다 타로"} or [[key, value]]. */
export function localLexicon(): ReadonlyArray<readonly [string, string]> | undefined {
  try {
    const raw: unknown = JSON.parse(readFileSync(LOCAL_LEXICON, "utf8"));
    const entries = Array.isArray(raw) ? raw : Object.entries(raw as Record<string, unknown>);
    const pairs = entries.filter(
      (entry): entry is [string, string] => Array.isArray(entry) && entry.length === 2
        && typeof entry[0] === "string" && typeof entry[1] === "string"
        && entry[0].trim().length > 0 && entry[1].length > 0,
    );
    return pairs.length ? pairs : undefined;
  } catch {
    // No file, no permission, or a broken file: the bundled tables still work.
    return undefined;
  }
}

/** Store a fingerprint of the leak instead of the leak itself. */
export function findingRecord(finding: Finding): Record<string, unknown> {
  const digest = createHash("sha1").update(finding.text).digest("hex").slice(0, 10);
  if (!LOG_TEXT) return { kind: finding.kind, len: finding.text.length, digest };
  const record: Record<string, unknown> = {
    kind: finding.kind,
    len: finding.text.length,
    digest,
    text: redact(finding.text),
  };
  if (finding.out) record.out = redact(finding.out);
  if (finding.rule) record.rule = finding.rule;
  return record;
}

// The user asked about a term, so the answer must keep it: 造字 in a question about
// Chinese characters is content, not a leak. Collect recent user messages from the
// session (most recent first) so names and terms discussed earlier in the thread
// stay protected across follow-up turns.
const RECENT_USER_TURNS = 12;

export function recentUserTexts(ctx: ExtensionContext, limit = RECENT_USER_TURNS): string[] {
  const texts: string[] = [];
  try {
    const entries = ctx.sessionManager?.getBranch?.() ?? [];
    for (let i = entries.length - 1; i >= 0 && texts.length < limit; i--) {
      const message = (entries[i] as { message?: { role?: string; content?: unknown } } | undefined)?.message;
      if (!message || message.role !== "user") continue;
      const parts = typeof message.content === "string"
        ? [{ type: "text", text: message.content }]
        : Array.isArray(message.content) ? message.content : [];
      const text = parts
        .filter(
          (p): p is { type: "text"; text: string } =>
            Boolean(p) &&
            typeof p === "object" &&
            (p as { type?: string }).type === "text" &&
            typeof (p as { text?: unknown }).text === "string",
        )
        .map((p) => p.text)
        .join("\n");
      if (text) texts.push(text);
    }
  } catch {
    // A missing session must not stop the pass.
  }
  return texts;
}

export default function (pi: ExtensionAPI) {
  // The tables cost about 250 ms to build; pay it while Pi finishes starting.
  if (!OFF) setImmediate(preloadWordTables);
  const extraLexicon = OFF ? undefined : localLexicon();
  let replaced = 0;
  let flagged = 0;

  pi.on("message_end", async ({ message }, ctx) => {
    if (OFF || message.role !== "assistant") return;
    let changed = 0;
    const found: Finding[] = [];
    const protect = askedSpans(recentUserTexts(ctx));
    const content = message.content.map((part) => {
      if (part.type !== "text") return part;
      const result = processText(part.text, { protect, extraLexicon });
      changed += result.count;
      found.push(...result.findings);
      return result.count ? { ...part, text: result.text } : part;
    });
    replaced += changed;
    flagged += found.length;

    const chars = content.reduce((n, p) => n + (p.type === "text" ? p.text.length : 0), 0);
    // Skip empty tool-call turns that carry no text and no findings so the
    // diagnostic log is not filled with zero-signal rows.
    if (chars > 0 || changed > 0 || found.length > 0) {
      const model = typeof (message as { model?: unknown }).model === "string"
        ? (message as { model: string }).model
        : undefined;
      const entry: Record<string, unknown> = {
        t: new Date().toISOString(),
        pid: process.pid,
        msg: "reply",
        chars,
        changed,
        flagged: found.length,
      };
      if (model) entry.model = model;
      log(entry);
    }
    if (DEBUG) log({ t: new Date().toISOString(), pid: process.pid, msg: "inspect", parts: content.length });
    if (found.length) log({ t: new Date().toISOString(), pid: process.pid, msg: "findings", count: found.length, findings: found.map(findingRecord) });
    if (changed === 0) return;
    return { message: { ...message, content } };
  });

  // The package is judged by how often it fires, so the counter ships with it.
  pi.registerCommand("zh-ko", {
    description: "Show replaced and flagged counts for this session",
    handler: async (_args, ctx) => {
      ctx.ui.notify(`replaced ${replaced}, flagged ${flagged} (log: ${LOG})`, "info");
    },
  });
}
