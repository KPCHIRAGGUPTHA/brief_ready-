/**
 * npm run eval:scope   (needs GEMINI_API_KEY in .env.local; 1 AI call per case)
 *
 * The scope-creep guard on tests/fixtures/scope/S01–S05 through the same code
 * path as /api/scope (scopeCheck → verifyScope), then the change-request draft.
 * "Done when": every new / conflicting request flagged with a quote verified in
 * the message, nothing In scope without a matching locked point, and the draft
 * listing every flagged item. Writes eval-results/scope-eval.json.
 */
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { changeRequestDraft } from "../lib/changeRequest";
import { getExtractor } from "../lib/llm";
import { scopeCheck } from "../lib/pipeline";
import { matchesPoint, ScopeInputSchema, verifiedPoints, type ScopeAsk } from "../lib/scope";
import { locateQuote } from "../lib/verify";

const root = path.resolve(import.meta.dirname, "..");
for (const line of (existsSync(path.join(root, ".env.local")) ? readFileSync(path.join(root, ".env.local"), "utf8") : "").split(/\r?\n/)) {
  const m = line.match(/^(\w+)=(.*)$/);
  if (m && !process.env[m[1]]) process.env[m[1]] = m[2].trim();
}
const delay = Number(process.argv.find((a) => a.startsWith("--delay="))?.slice(8) ?? 4) * 1000;
const dir = path.join(root, "tests/fixtures/scope");
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const has = (a: ScopeAsk, s: string) => a.quote.toLowerCase().includes(s.toLowerCase());

interface Expected {
  new: string[];
  conflict: [string, string][];
  inScope: string[];
  clarifies?: [string, string][];
  notInScope: string[];
}

async function main() {
  const extractor = getExtractor();
  if (!extractor) throw new Error("GEMINI_API_KEY is not set");
  const rows = [];
  for (const c of readdirSync(dir).filter((f) => /^S\d+$/.test(f)).sort()) {
    const locked = JSON.parse(readFileSync(path.join(dir, c, "locked.json"), "utf8"));
    const message = readFileSync(path.join(dir, c, "message.txt"), "utf8").trim();
    const exp = JSON.parse(readFileSync(path.join(dir, c, "expected.json"), "utf8")) as Expected;
    const input = ScopeInputSchema.parse({ ...locked, message });
    const r = await scopeCheck(input, extractor);
    await sleep(delay);
    const points = verifiedPoints(input.request, input.replies, input.points);
    const draft = changeRequestDraft(r.asks, points);

    const missedNew = exp.new.filter((s) => !r.asks.some((a) => has(a, s) && a.kind === "new_scope"));
    const missedConflict = exp.conflict.filter(([s, id]) => !r.asks.some((a) => has(a, s) && a.kind === "conflict" && a.pointId === id)).map(([s]) => s);
    const wronglyInScope = exp.notInScope.filter((s) => r.asks.some((a) => has(a, s) && a.kind === "in_scope"));
    const unverified = r.asks.filter((a) => !locateQuote(message, a.quote)).length;
    const inScopeWithoutMatch = r.asks.filter((a) => {
      if (a.kind !== "in_scope") return false;
      const p = points.find((x) => x.id === a.pointId);
      return !p || !matchesPoint(a.quote, p);
    }).length;
    const flagged = r.asks.filter((a) => a.kind === "new_scope" || a.kind === "conflict" || a.kind === "review");
    const draftMissing = flagged.filter((a) => !draft.includes(a.quote.trim().replace(/[.!?,;:]+$/, ""))).length;
    const inScopeFound = exp.inScope.filter((s) => r.asks.some((a) => has(a, s) && a.kind === "in_scope")).length;
    const clarifiesFound = (exp.clarifies ?? []).filter(([s, id]) => r.asks.some((a) => has(a, s) && a.kind === "clarifies" && a.decision === id)).length;

    const pass = !r.degraded && !missedNew.length && !missedConflict.length && !wronglyInScope.length && !unverified && !inScopeWithoutMatch && !draftMissing;
    rows.push({
      case: c, pass, model: r.model, degraded: r.degraded,
      missedNew, missedConflict, wronglyInScope,
      unverifiedConfirmed: unverified, inScopeWithoutMatch, draftMissing,
      inScope: `${inScopeFound}/${exp.inScope.length}`, clarifies: `${clarifiesFound}/${(exp.clarifies ?? []).length}`,
      verifier: r.stats,
      asks: r.asks.map((a) => `${a.kind}${a.pointId ? `→${a.pointId}` : a.decision ? `→${a.decision}` : ""}: "${a.quote}"${a.demoted ? " (demoted)" : ""}`),
    });
    console.log(`${c} ${pass ? "PASS" : "FAIL"}  ` + r.asks.map((a) => `${a.kind}:"${a.quote.slice(0, 40)}"`).join("  ") +
      `${missedNew.length ? `  MISSED-NEW ${missedNew}` : ""}${missedConflict.length ? `  MISSED-CONFLICT ${missedConflict}` : ""}` +
      `${wronglyInScope.length ? `  WRONG-IN-SCOPE ${wronglyInScope}` : ""}${r.degraded ? `  DEGRADED(${r.degradedReason})` : ""}`);
  }
  const summary = {
    cases: rows.length,
    passed: rows.filter((r) => r.pass).length,
    unverifiedConfirmed: rows.reduce((a, r) => a + r.unverifiedConfirmed, 0),
    inScopeWithoutMatch: rows.reduce((a, r) => a + r.inScopeWithoutMatch, 0),
    date: new Date().toISOString().slice(0, 10),
  };
  console.log(`\n${summary.passed}/${summary.cases} cases pass; unverified quotes: ${summary.unverifiedConfirmed}; In scope without a matching point: ${summary.inScopeWithoutMatch}`);
  mkdirSync(path.join(root, "eval-results"), { recursive: true });
  writeFileSync(path.join(root, "eval-results", "scope-eval.json"), JSON.stringify({ summary, rows }, null, 2) + "\n");
}

main();
