/**
 * One-off (Round 3): collect held-out set 2 with the SAME fixed selection rule
 * as tests/fixtures/heldout/README.md, newest first, skipping anything already
 * in the tuning set or held-out set 1. Saves only the description text.
 *
 *   npx tsx scripts/fetch-heldout2.ts
 */
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

const fx = path.resolve(import.meta.dirname, "../tests/fixtures");
const out = path.join(fx, "heldout2");
const QUERIES = ["website", "wordpress website", "landing page", "shopify store", "web app"];
const TITLE_OK = /\b(website|site|store|shop|landing page|web ?app|platform|portal)\b/i;
const TITLE_BAD = /\b(fix|test|marketing|seo|migration|migrate|writing|writer|video|ads?|assistant|manager|maintenance|update|listing)\b/i;
const WANT = 20;

const norm = (s: string) => s.toLowerCase().replace(/\s+/g, " ").trim().slice(0, 120);
const seen = new Set<string>();
for (const d of [fx, path.join(fx, "heldout")]) {
  for (const f of readdirSync(d).filter((f) => f.endsWith(".txt"))) seen.add(norm(readFileSync(path.join(d, f), "utf8")));
}

interface P { id: number; title: string; description?: string; language?: string; time_submitted: number }

async function main() {
  const pool = new Map<number, P>();
  for (const q of QUERIES) {
    const url = `https://www.freelancer.com/api/projects/0.1/projects/active/?query=${encodeURIComponent(q)}&full_description=true&limit=100`;
    const res = await fetch(url, { headers: { "User-Agent": "briefready-fixture-fetch" } });
    const json = await res.json();
    for (const p of (json?.result?.projects ?? []) as P[]) pool.set(p.id, p);
  }
  const kept: P[] = [];
  const titles = new Set<string>();
  for (const p of [...pool.values()].sort((a, b) => b.time_submitted - a.time_submitted)) {
    const d = (p.description ?? "").trim();
    const n = d.split(/\s+/).length;
    if (p.language && p.language !== "en") continue;
    if (n < 40 || n > 350) continue;
    if (!TITLE_OK.test(p.title) || TITLE_BAD.test(p.title)) continue;
    if (seen.has(norm(d)) || titles.has(p.title.toLowerCase())) continue; // reposts counted once
    titles.add(p.title.toLowerCase());
    seen.add(norm(d));
    kept.push(p);
    if (kept.length === WANT) break;
  }
  const rows = ["#,Request,Words,Submitted (UTC)"];
  kept.forEach((p, i) => {
    const id = `K${String(i + 1).padStart(2, "0")}`;
    writeFileSync(path.join(out, `${id}.txt`), p.description!.trim() + "\n");
    rows.push(`${i + 1},"${p.title.replace(/"/g, "'")}",${p.description!.trim().split(/\s+/).length},${new Date(p.time_submitted * 1000).toISOString()}`);
    console.log(`${id}  ${p.title}`);
  });
  writeFileSync(path.join(out, "sources.csv"), rows.join("\n") + "\n");
  console.log(`kept ${kept.length} of ${pool.size} fetched`);
}

main();
