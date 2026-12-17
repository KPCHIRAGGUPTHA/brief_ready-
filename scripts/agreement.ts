/**
 * npm run agreement
 *
 * Held-out set 2 has one human labeller (no second labeller was available).
 * As a substitute, the same person blind-relabelled tuning requests 01–10
 * (tests/fixtures/heldout2/relabel-tuning.csv) without looking at the Round 2
 * labels (tests/fixtures/audit.csv, made by the developer with an AI). This
 * reports Cohen's kappa per decision and overall between the two: a check
 * that the earlier labels can be reproduced, NOT agreement between two
 * independent people. Writes eval-results/label-agreement.json.
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { AUDIT_COLUMNS, readAudit } from "./audit";
import { cohensKappa } from "./kappa";

const root = path.resolve(import.meta.dirname, "..");
const blind = readAudit(readFileSync(path.join(root, "tests/fixtures/heldout2/relabel-tuning.csv"), "utf8"));
const r2 = readAudit(readFileSync(path.join(root, "tests/fixtures/audit.csv"), "utf8"));
const ids = Object.values(AUDIT_COLUMNS);

if (blind.some((r) => ids.some((id) => !r.marks[id]))) {
  console.error("relabel-tuning.csv still has empty cells — fill in Y / P / N for every decision first.");
  process.exit(1);
}
const pairs = blind.map((b) => ({ b, a: r2.find((x) => x.n === b.n)! }));
const perDecision = ids.map((id) => {
  const k = cohensKappa(pairs.map((p) => p.a.marks[id]!), pairs.map((p) => p.b.marks[id]!));
  return { id, ...k, disagreements: pairs.filter((p) => p.a.marks[id] !== p.b.marks[id]).map((p) => `#${p.b.n}: Round 2 ${p.a.marks[id]} / blind ${p.b.marks[id]}`) };
});
const all = cohensKappa(
  pairs.flatMap((p) => ids.map((id) => p.a.marks[id]!)),
  pairs.flatMap((p) => ids.map((id) => p.b.marks[id]!)),
);
// The evals score "mentioned" as Y or P vs N, so report that binary view too,
// and which way the disagreements lean (blind label more or less generous).
const stated = (m: string) => (m === "N" ? "N" : "S");
const binary = cohensKappa(
  pairs.flatMap((p) => ids.map((id) => stated(p.a.marks[id]!))),
  pairs.flatMap((p) => ids.map((id) => stated(p.b.marks[id]!))),
);
const rank: Record<string, number> = { N: 0, P: 1, Y: 2 };
const cells = pairs.flatMap((p) => ids.map((id) => rank[p.b.marks[id]!] - rank[p.a.marks[id]!]));
const lean = { blindHigher: cells.filter((d) => d > 0).length, blindLower: cells.filter((d) => d < 0).length };
const f = (x: number | null) => (x === null ? "n/a" : x.toFixed(2));
for (const d of perDecision) console.log(`${d.id.padEnd(20)} kappa ${f(d.kappa).padStart(5)}  agreement ${(d.observed * 100).toFixed(0)}%  ${d.disagreements.join("; ")}`);
console.log(`\nOverall (${all.n} cells, Y/P/N): kappa ${f(all.kappa)}, raw agreement ${(all.observed * 100).toFixed(0)}%`);
console.log(`Stated (Y or P) vs not stated (N): kappa ${f(binary.kappa)}, raw agreement ${(binary.observed * 100).toFixed(0)}%`);
console.log(`Disagreements: blind label higher ${lean.blindHigher}, lower ${lean.blindLower}`);
mkdirSync(path.join(root, "eval-results"), { recursive: true });
writeFileSync(
  path.join(root, "eval-results/label-agreement.json"),
  JSON.stringify({ note: "One person's blind relabel of tuning 01–10 vs the Round 2 labels (developer + AI). Not two independent labellers.", overall: all, stated: binary, lean, perDecision }, null, 2) + "\n",
);
