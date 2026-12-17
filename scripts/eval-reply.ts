/**
 * npm run eval:reply   (needs GEMINI_API_KEY in .env.local; 2 AI calls per case)
 *
 * The reply loop on tests/fixtures/replies/R01–R05, through the same code path
 * as the app: v1 = analyze(request); v2 = mergeVersion(v1, analyze(request,
 * [reply])); changes = diffReviews(v1, v2). Checks each case's expected.json
 * and that every Confirmed quote in v2 is found inside the message it claims.
 * Writes eval-results/reply-eval.json.  --offline runs the rules-only path.
 */
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { getExtractor } from "../lib/llm";
import { analyze } from "../lib/pipeline";
import { diffReviews, mergeVersion } from "../lib/reply";
import { DECISION_IDS, type DecisionId } from "../lib/schema";
import { combine, locateInSegments } from "../lib/sources";

const root = path.resolve(import.meta.dirname, "..");
for (const line of (existsSync(path.join(root, ".env.local")) ? readFileSync(path.join(root, ".env.local"), "utf8") : "").split(/\r?\n/)) {
  const m = line.match(/^(\w+)=(.*)$/);
  if (m && !process.env[m[1]]) process.env[m[1]] = m[2].trim();
}
const offline = process.argv.includes("--offline");
const delay = Number(process.argv.find((a) => a.startsWith("--delay="))?.slice(8) ?? 4) * 1000;
const dir = path.join(root, "tests/fixtures/replies");
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

interface Expected {
  moveToConfirmed: DecisionId[];
  mustNotConfirm: DecisionId[];
  changedConfirmed?: Partial<Record<DecisionId, string>>;
}

async function main() {
  const extractor = offline ? null : getExtractor();
  if (!offline && !extractor) throw new Error("GEMINI_API_KEY is not set (use --offline for the rules-only path)");
  const rows = [];
  for (const c of readdirSync(dir).filter((f) => /^R\d+$/.test(f)).sort()) {
    const request = readFileSync(path.join(dir, c, "request.txt"), "utf8").trim();
    const reply = readFileSync(path.join(dir, c, "reply.txt"), "utf8").trim();
    const exp = JSON.parse(readFileSync(path.join(dir, c, "expected.json"), "utf8")) as Expected;

    const v1 = await analyze(request, extractor);
    await sleep(delay);
    const next = await analyze(request, extractor, undefined, [reply]);
    await sleep(delay);
    const v2 = mergeVersion(v1, next);
    const changes = diffReviews(v1, v2);

    const moved = DECISION_IDS.filter((id) => v1.decisions[id].status !== "confirmed" && v2.decisions[id].status === "confirmed");
    const movedFromReply = moved.filter((id) => v2.decisions[id].source === "reply-1");
    const missedMoves = exp.moveToConfirmed.filter((id) => !movedFromReply.includes(id));
    const extraMoves = moved.filter((id) => !exp.moveToConfirmed.includes(id));
    const wrongConfirmed = exp.mustNotConfirm.filter((id) => v2.decisions[id].status === "confirmed");
    const changedOk = Object.entries(exp.changedConfirmed ?? {}).every(
      ([id, q]) => v2.decisions[id as DecisionId].status === "confirmed" && (v2.decisions[id as DecisionId].quote ?? "").includes(q!),
    );

    // Every Confirmed quote must be found inside the message it is attributed to.
    const { text, segments } = combine(request, [reply]);
    const confirmed = [
      ...v2.items.filter((i) => i.status === "confirmed"),
      ...DECISION_IDS.map((id) => v2.decisions[id]).filter((d) => d.status === "confirmed"),
    ];
    const unverifiedConfirmed = confirmed.filter((x) => {
      const seg = segments.find((s) => s.id === (x.source ?? "request"));
      return !seg || !x.quote || !locateInSegments(text, [seg], x.quote);
    }).length;

    const pass = !missedMoves.length && !extraMoves.length && !wrongConfirmed.length && changedOk && !unverifiedConfirmed;
    rows.push({
      case: c, pass, degraded: next.degraded, model: next.model,
      expected: exp.moveToConfirmed, movedFromReply, missedMoves, extraMoves, wrongConfirmed, changedOk,
      unverifiedConfirmed, verifierDowngrades: next.verifier?.downgraded ?? 0,
      changes: changes.map((ch) => `${ch.label}: ${ch.from} → ${ch.to}${ch.toQuote ? ` "${ch.toQuote}"` : ""}`),
    });
    console.log(`${c} ${pass ? "PASS" : "FAIL"}  moved ${movedFromReply.join(", ") || "none"}  (expected ${exp.moveToConfirmed.join(", ") || "none"})` +
      `${extraMoves.length ? `  extra ${extraMoves}` : ""}${wrongConfirmed.length ? `  WRONG ${wrongConfirmed}` : ""}${!changedOk ? "  changed-quote FAIL" : ""}` +
      `${next.degraded ? `  DEGRADED(${next.degradedReason})` : ""}`);
  }
  const summary = {
    mode: offline ? "rules-only" : "ai",
    cases: rows.length,
    passed: rows.filter((r) => r.pass).length,
    unverifiedConfirmed: rows.reduce((a, r) => a + r.unverifiedConfirmed, 0),
    date: new Date().toISOString().slice(0, 10),
  };
  console.log(`\n${summary.passed}/${summary.cases} cases pass; Confirmed without a verified quote: ${summary.unverifiedConfirmed}`);
  mkdirSync(path.join(root, "eval-results"), { recursive: true });
  writeFileSync(path.join(root, "eval-results", offline ? "reply-eval-offline.json" : "reply-eval.json"), JSON.stringify({ summary, rows }, null, 2) + "\n");
}

main();
