/**
 * npm run eval
 *
 * Runs the deterministic rule engine on the 20 audited requests in
 * tests/fixtures and compares it with the manual Round 1 audit
 * (tests/fixtures/audit.csv). Audit Y or P = "stated", N = "missing".
 *
 * Reports, per decision: agreement with the audit, and gap recall (of the
 * decisions the audit found missing, how many the rules also flag as missing).
 * Also reports vague-term recall against the terms logged in the audit.
 *
 * Pass --json to print machine-readable results.
 */
import { readFileSync, existsSync } from "node:fs";
import path from "node:path";
import { detectDecisions, findVagueTerms } from "../lib/rules";
import { DECISION_LABELS, type DecisionId } from "../lib/schema";
import { AUDIT_COLUMNS, readAudit } from "./audit";

// --set=heldout scores the held-out requests (tests/fixtures/heldout, files H01.txt…);
// --set=heldout2 the human-labelled set (tests/fixtures/heldout2, K01.txt…, labels-human.csv).
const SETS = {
  tuning: { dir: "../tests/fixtures", prefix: "", audit: "audit.csv" },
  heldout: { dir: "../tests/fixtures/heldout", prefix: "H", audit: "audit.csv" },
  heldout2: { dir: "../tests/fixtures/heldout2", prefix: "K", audit: "labels-human.csv" },
};
const setArg = process.argv.find((a) => a.startsWith("--set="))?.slice(6) ?? "tuning";
if (!(setArg in SETS)) throw new Error(`unknown --set=${setArg}`);
const set = SETS[setArg as keyof typeof SETS];
const dir = path.resolve(import.meta.dirname, set.dir);
const prefix = set.prefix;
const rows = readAudit(readFileSync(path.join(dir, set.audit), "utf8"));
const ids = Object.values(AUDIT_COLUMNS) as DecisionId[];
const short: Record<string, string> = {
  pages: "Pg", features: "Ft", content_owner: "Co", deadline: "Dl",
  platform: "Pf", hosting_domain: "Ho", definition_of_done: "DoD", revisions: "Rv",
};

type Cell = { audit: boolean; rules: boolean };
const results: { n: number; title: string; cells: Record<string, Cell>; vagueFound: number; vagueTotal: number; missed: string[] }[] = [];

for (const row of rows) {
  const file = path.join(dir, `${prefix}${String(row.n).padStart(2, "0")}.txt`);
  if (!existsSync(file)) {
    console.warn(`skip #${row.n}: ${file} not found`);
    continue;
  }
  const text = readFileSync(file, "utf8");
  const decisions = detectDecisions(text);
  const cells: Record<string, Cell> = {};
  for (const id of ids) {
    cells[id] = { audit: row.marks[id] !== "N", rules: decisions[id].status !== "missing" };
  }
  const flagged = findVagueTerms(text).map((v) => v.term.toLowerCase().replace(/[\s-]+/g, " "));
  const norm = (s: string) => s.toLowerCase().replace(/[\s-]+/g, " ");
  const missed = row.vagueTerms.filter((t) => !flagged.some((f) => f.includes(norm(t)) || norm(t).includes(f)));
  results.push({
    n: row.n, title: row.title, cells,
    vagueFound: row.vagueTerms.length - missed.length, vagueTotal: row.vagueTerms.length, missed,
  });
}

// ---- aggregate ----
const perDecision = ids.map((id) => {
  let agree = 0, auditGaps = 0, caughtGaps = 0, rulesGaps = 0, correctGaps = 0;
  for (const r of results) {
    const c = r.cells[id];
    if (c.audit === c.rules) agree++;
    if (!c.audit) { auditGaps++; if (!c.rules) caughtGaps++; }
    if (!c.rules) { rulesGaps++; if (!c.audit) correctGaps++; }
  }
  return { id, agree, auditGaps, caughtGaps, rulesGaps, correctGaps };
});
const N = results.length;
const sum = (f: (d: (typeof perDecision)[number]) => number) => perDecision.reduce((a, d) => a + f(d), 0);
const totalCells = N * ids.length;
const summary = {
  requests: N,
  agreement: sum((d) => d.agree) / totalCells,
  gapRecall: sum((d) => d.caughtGaps) / Math.max(1, sum((d) => d.auditGaps)),
  gapPrecision: sum((d) => d.correctGaps) / Math.max(1, sum((d) => d.rulesGaps)),
  avgGapsAudit: sum((d) => d.auditGaps) / N,
  avgGapsRules: sum((d) => d.rulesGaps) / N,
  avgGapsCaught: sum((d) => d.caughtGaps) / N,
  vagueRecall:
    results.reduce((a, r) => a + r.vagueFound, 0) / Math.max(1, results.reduce((a, r) => a + r.vagueTotal, 0)),
};

if (process.argv.includes("--json")) {
  console.log(JSON.stringify({ summary, perDecision, results }, null, 2));
  process.exit(0);
}

// ---- table ----
const pct = (x: number) => `${(x * 100).toFixed(0)}%`;
const mark = (c: Cell) => (c.audit === c.rules ? (c.rules ? " ✓ " : " · ") : c.rules ? " +" + " " : " - ");
console.log("\nRules engine vs manual audit   (✓ both stated, · both missing, + rules stated/audit missing, - rules missing/audit stated)\n");
console.log(["#".padStart(2), ...ids.map((id) => short[id].padStart(4)), "  vague", "  request"].join(" "));
for (const r of results) {
  console.log(
    [String(r.n).padStart(2), ...ids.map((id) => mark(r.cells[id]).padStart(4)),
      `  ${r.vagueFound}/${r.vagueTotal}`.padEnd(7), `  ${r.title}`].join(" "),
  );
}
console.log("\nPer decision");
for (const d of perDecision) {
  console.log(
    `  ${DECISION_LABELS[d.id].padEnd(24)} agreement ${pct(d.agree / N).padStart(4)}   gaps caught ${d.caughtGaps}/${d.auditGaps}`,
  );
}
console.log(`
Summary over ${N} requests
  Agreement with audit (all cells)   ${pct(summary.agreement)}
  Gap recall (audit gaps flagged)    ${pct(summary.gapRecall)}
  Gap precision (flags that are gaps)${pct(summary.gapPrecision).padStart(4)}
  Avg gaps per request: audit ${summary.avgGapsAudit.toFixed(1)} / 8, rules flag ${summary.avgGapsRules.toFixed(1)}, of which correct ${summary.avgGapsCaught.toFixed(1)}
  Vague-term recall vs audit         ${results.some((r) => r.vagueTotal) ? pct(summary.vagueRecall) : "n/a (no vague terms labelled)"}
`);
const missedAll = results.flatMap((r) => r.missed.map((m) => `#${r.n} ${m}`));
if (missedAll.length) console.log(`  Vague terms missed: ${missedAll.join(", ")}\n`);
