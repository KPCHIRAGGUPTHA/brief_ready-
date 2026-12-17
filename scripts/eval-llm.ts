/**
 * npm run eval:llm
 *
 * Runs the FULL pipeline (rules → Gemini → Zod → quote verifier → questions)
 * on the 20 audited requests in tests/fixtures and compares the result with
 * the manual Round 1 audit (Y = stated, P = partial, N = not stated).
 *
 * Needs GEMINI_API_KEY (read from .env.local). Calls run one at a time, spaced
 * by --delay=<seconds> (default 13, to stay under the free tier's 5 requests
 * per minute). Each row records which model answered (fallbacks may answer).
 * Writes eval-results/llm-eval.json and prints a summary.
 *
 * Metrics
 * - Mention agreement: pipeline "not missing" vs audit Y/P (same basis as `npm run eval`).
 * - 3-way agreement: confirmed↔Y, unclear↔P, missing↔N.
 * - Open-gap recall: of the decisions the audit marks N or P (needs a client
 *   question), how many the pipeline leaves open (unclear or missing).
 * - False confirmations: decisions the pipeline marks confirmed where the audit
 *   says N. This is the "assumption shown as fact" error the product exists to avoid.
 * - Quote check: every confirmed item and decision must carry a quote that
 *   locateQuote finds in the request.
 */
import { readFileSync, existsSync, mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { DECISION_LABELS, type DecisionId, type Review } from "../lib/schema";
import { AUDIT_COLUMNS, readAudit, type AuditMark } from "./audit";

const root = path.resolve(import.meta.dirname, "..");
for (const line of (existsSync(path.join(root, ".env.local")) ? readFileSync(path.join(root, ".env.local"), "utf8") : "").split(/\r?\n/)) {
  const m = line.match(/^(\w+)=(.*)$/);
  if (m && !process.env[m[1]]) process.env[m[1]] = m[2].trim();
}

// --set=heldout scores the held-out requests (tests/fixtures/heldout, files H01.txt…);
// --set=heldout2 the human-labelled set (tests/fixtures/heldout2, K01.txt…, labels-human.csv).
// --runs=N repeats the whole set N times and reports mean and range per metric.
// --model=<id> pins one model (no fallbacks), so runs are comparable.
const arg = (k: string) => process.argv.find((a) => a.startsWith(`--${k}=`))?.split("=")[1];
const set = arg("set") ?? "tuning";
const SETS: Record<string, { dir: string; prefix: string; audit: string; out: string }> = {
  tuning: { dir: "tests/fixtures", prefix: "", audit: "audit.csv", out: "llm-eval" },
  heldout: { dir: "tests/fixtures/heldout", prefix: "H", audit: "audit.csv", out: "llm-eval-heldout" },
  heldout2: { dir: "tests/fixtures/heldout2", prefix: "K", audit: "labels-human.csv", out: "llm-eval-heldout2" },
};
if (!SETS[set]) throw new Error(`Unknown --set=${set}`);
const dir = path.join(root, SETS[set].dir);
const prefix = SETS[set].prefix;
const runs = Math.max(1, Number(arg("runs") ?? 1));
const pinned = arg("model");
const outName = `${SETS[set].out}${pinned ? `-${pinned}` : ""}${runs > 1 ? `-runs${runs}` : ""}.json`;
const ids = Object.values(AUDIT_COLUMNS) as DecisionId[];
const short: Record<string, string> = {
  pages: "Pg", features: "Ft", content_owner: "Co", deadline: "Dl",
  platform: "Pf", hosting_domain: "Ho", definition_of_done: "DoD", revisions: "Rv",
};
const letter = { confirmed: "C", unclear: "U", missing: "M" } as const;

async function main() {
  const { analyze } = await import("../lib/pipeline");
  const { getExtractor, GeminiExtractor } = await import("../lib/llm");
  const { locateQuote } = await import("../lib/verify");
  const extractor =
    pinned && process.env.GEMINI_API_KEY ? new GeminiExtractor(process.env.GEMINI_API_KEY, [pinned]) : getExtractor();
  if (!extractor) {
    console.error("GEMINI_API_KEY is not set (put it in .env.local). Aborting.");
    process.exit(1);
  }
  const ex = extractor;
  const rows = readAudit(readFileSync(path.join(dir, SETS[set].audit), "utf8"));
  if (rows.some((r) => Object.values(r.marks).some((m) => !m))) throw new Error(`${SETS[set].audit} has empty labels`);

  type Row = {
    n: number; title: string; model?: string; ms: number; degraded: boolean; reason?: string;
    downgraded: number; confirmedItems: number; unclearItems: number;
    unverifiedConfirmed: number; questions: number;
    cells: Record<string, { audit: AuditMark; got: "C" | "U" | "M" }>;
  };
  async function runOnce(run: number) {
  const results: Row[] = [];

  const delayArg = process.argv.find((a) => a.startsWith("--delay="));
  const delayMs = (delayArg ? Number(delayArg.split("=")[1]) : 13) * 1000;
  for (const [i, row] of rows.entries()) {
    if (i > 0 && delayMs > 0) await new Promise((r) => setTimeout(r, delayMs));
    const file = path.join(dir, `${prefix}${String(row.n).padStart(2, "0")}.txt`);
    if (!existsSync(file)) continue;
    const text = readFileSync(file, "utf8");
    const t0 = Date.now();
    const r: Review = await analyze(text, extractor);
    const ms = Date.now() - t0;

    const confirmedQuotes = [
      ...r.items.filter((i) => i.status === "confirmed").map((i) => i.quote),
      ...Object.values(r.decisions).filter((d) => d.status === "confirmed").map((d) => d.quote),
    ];
    const unverifiedConfirmed = confirmedQuotes.filter((q) => !q || !locateQuote(text, q)).length;

    const cells: Row["cells"] = {};
    for (const id of ids) cells[id] = { audit: row.marks[id] as AuditMark, got: letter[r.decisions[id].status] };
    const res: Row = {
      n: row.n, title: row.title, model: r.degraded ? undefined : r.model, ms, degraded: r.degraded, reason: r.degradedReason,
      downgraded: r.verifier?.downgraded ?? 0,
      confirmedItems: r.items.filter((i) => i.status === "confirmed").length,
      unclearItems: r.items.filter((i) => i.status === "unclear").length,
      unverifiedConfirmed, questions: r.questions.length, cells,
    };
    results.push(res);
    console.log(
      `#${String(row.n).padStart(2)} ${String(ms).padStart(6)} ms ${r.degraded ? `DEGRADED(${r.degradedReason})` : r.model}  ` +
        ids.map((id) => `${short[id]}:${cells[id].audit}/${cells[id].got}`).join(" "),
    );
  }

  // ---- aggregate ----
  const live = results.filter((r) => !r.degraded);
  const perDecision = ids.map((id) => {
    let mention = 0, exact = 0, openGaps = 0, openCaught = 0, auditN = 0, falseConfirmed = 0, confirmed = 0, confirmedOk = 0;
    for (const r of live) {
      const { audit, got } = r.cells[id];
      if ((audit !== "N") === (got !== "M")) mention++;
      if ((audit === "Y" && got === "C") || (audit === "P" && got === "U") || (audit === "N" && got === "M")) exact++;
      if (audit !== "Y") { openGaps++; if (got !== "C") openCaught++; }
      if (audit === "N") { auditN++; if (got === "C") falseConfirmed++; }
      if (got === "C") { confirmed++; if (audit !== "N") confirmedOk++; }
    }
    return { id, mention, exact, openGaps, openCaught, auditN, falseConfirmed, confirmed, confirmedOk };
  });
  const sum = (f: (d: (typeof perDecision)[number]) => number) => perDecision.reduce((a, d) => a + f(d), 0);
  const cellsN = live.length * ids.length;
  const lat = results.map((r) => r.ms).sort((a, b) => a - b);
  const q = (p: number) => lat[Math.min(lat.length - 1, Math.ceil(p * lat.length) - 1)];
  const modelsUsed: Record<string, number> = {};
  for (const r of live) if (r.model) modelsUsed[r.model] = (modelsUsed[r.model] ?? 0) + 1;
  const summary = {
    model: ex.model,
    modelsUsed,
    requests: results.length,
    fallbacks: results.length - live.length,
    mentionAgreement: sum((d) => d.mention) / cellsN,
    exactAgreement: sum((d) => d.exact) / cellsN,
    openGapRecall: sum((d) => d.openCaught) / Math.max(1, sum((d) => d.openGaps)),
    confirmedPrecision: sum((d) => d.confirmedOk) / Math.max(1, sum((d) => d.confirmed)),
    falseConfirmations: sum((d) => d.falseConfirmed),
    auditNotStated: sum((d) => d.auditN),
    confirmedWithVerifiedQuote: `${results.reduce((a, r) => a + r.confirmedItems, 0) - results.reduce((a, r) => a + r.unverifiedConfirmed, 0)}` +
      ` / ${results.reduce((a, r) => a + r.confirmedItems, 0)} items (+ confirmed decisions; unverified total: ${results.reduce((a, r) => a + r.unverifiedConfirmed, 0)})`,
    unverifiedConfirmed: results.reduce((a, r) => a + r.unverifiedConfirmed, 0),
    verifierDowngrades: results.reduce((a, r) => a + r.downgraded, 0),
    questionsRange: [Math.min(...results.map((r) => r.questions)), Math.max(...results.map((r) => r.questions))],
    latencyMs: { p50: q(0.5), p95: q(0.95), max: lat[lat.length - 1] },
    date: new Date().toISOString().slice(0, 10),
  };
  if (runs > 1) console.log(`run ${run}: mention ${(summary.mentionAgreement * 100).toFixed(0)}%  open-gap recall ${(summary.openGapRecall * 100).toFixed(0)}%  confirmed precision ${(summary.confirmedPrecision * 100).toFixed(0)}%  false conf ${summary.falseConfirmations}  fallbacks ${summary.fallbacks}`);
  return { summary, perDecision, results, live };
  }

  const all: Awaited<ReturnType<typeof runOnce>>[] = [];
  for (let r = 1; r <= runs; r++) all.push(await runOnce(r));
  const { summary, perDecision, results, live } = all[all.length - 1];
  const stat = (f: (x: (typeof all)[number]["summary"]) => number) => {
    const v = all.map((a) => f(a.summary));
    return { mean: v.reduce((a, b) => a + b, 0) / v.length, min: Math.min(...v), max: Math.max(...v), values: v };
  };
  // Per decision: gap recall (open gaps kept open) and confirmed precision (Confirmed where the audit says Y/P), pooled over runs.
  const pooled = ids.map((id) => {
    const ds = all.map((a) => a.perDecision.find((d) => d.id === id)!);
    const t = (k: "openCaught" | "openGaps" | "confirmedOk" | "confirmed" | "falseConfirmed") => ds.reduce((a, d) => a + d[k], 0);
    return {
      id,
      gapRecall: t("openGaps") ? t("openCaught") / t("openGaps") : null,
      confirmedPrecision: t("confirmed") ? t("confirmedOk") / t("confirmed") : null,
      falseConfirmed: t("falseConfirmed"),
    };
  });
  const aggregate = runs > 1 ? {
    runs,
    model: pinned ?? ex.model,
    mentionAgreement: stat((s) => s.mentionAgreement),
    exactAgreement: stat((s) => s.exactAgreement),
    openGapRecall: stat((s) => s.openGapRecall),
    confirmedPrecision: stat((s) => s.confirmedPrecision),
    falseConfirmations: stat((s) => s.falseConfirmations),
    fallbacks: stat((s) => s.fallbacks),
    unverifiedConfirmed: all.reduce((a, x) => a + x.summary.unverifiedConfirmed, 0),
    perDecision: pooled,
  } : undefined;

  mkdirSync(path.join(root, "eval-results"), { recursive: true });
  writeFileSync(path.join(root, `eval-results/${outName}`), JSON.stringify(aggregate ? { aggregate, runs: all.map((a) => ({ summary: a.summary, perDecision: a.perDecision })) } : { summary, perDecision, results }, null, 2) + "\n");

  const pct = (x: number) => `${(x * 100).toFixed(0)}%`;
  if (aggregate) {
    const r = (x: { mean: number; min: number; max: number }, p = true) =>
      p ? `${pct(x.mean)} (range ${pct(x.min)}–${pct(x.max)})` : `${x.mean.toFixed(1)} (range ${x.min}–${x.max})`;
    console.log(`\n${runs} runs of ${aggregate.model} on ${set}:
  Mention agreement      ${r(aggregate.mentionAgreement)}
  Exact 3-way agreement  ${r(aggregate.exactAgreement)}
  Open-gap recall        ${r(aggregate.openGapRecall)}
  Confirmed precision    ${r(aggregate.confirmedPrecision)}
  False confirmations    ${r(aggregate.falseConfirmations, false)}
  Fallbacks/run          ${r(aggregate.fallbacks, false)}
  Unverified confirmed   ${aggregate.unverifiedConfirmed}
  Saved: eval-results/${outName}`);
    return;
  }
  console.log(`\nPer decision (${live.length} requests without fallback)`);
  for (const d of perDecision) {
    console.log(
      `  ${DECISION_LABELS[d.id].padEnd(24)} mention ${pct(d.mention / live.length).padStart(4)}  exact ${pct(d.exact / live.length).padStart(4)}` +
        `  open gaps kept open ${d.openCaught}/${d.openGaps}  false confirmed ${d.falseConfirmed}/${d.auditN}`,
    );
  }
  console.log(`
Full pipeline (primary ${summary.model}; answered by ${JSON.stringify(summary.modelsUsed)}) over ${summary.requests} requests, ${summary.fallbacks} fallbacks
  Mention agreement with audit       ${pct(summary.mentionAgreement)}
  Exact 3-way agreement (C/U/M=Y/P/N) ${pct(summary.exactAgreement)}
  Open-gap recall (N/P left open)    ${pct(summary.openGapRecall)}
  Confirmed precision (audit Y/P)    ${pct(summary.confirmedPrecision)}
  False confirmations (audit N)      ${summary.falseConfirmations} / ${summary.auditNotStated}
  Confirmed without verified quote   ${summary.unverifiedConfirmed}
  Verifier downgrades (total)        ${summary.verifierDowngrades}
  Questions per request              ${summary.questionsRange.join("–")}
  Latency p50 / p95 / max            ${summary.latencyMs.p50} / ${summary.latencyMs.p95} / ${summary.latencyMs.max} ms
  Saved: eval-results/${outName}
`);
}

main();
