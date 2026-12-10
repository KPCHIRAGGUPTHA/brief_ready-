/**
 * One-off: download the 20 audited Freelancer.com requests (Round 1 audit,
 * Appendix A) into tests/fixtures/NN.txt using Freelancer's public projects
 * API. Only the client's description text is saved — no owner or bid data.
 *
 *   npx tsx scripts/fetch-fixtures.ts
 */
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { readAudit } from "./audit";

const dir = path.resolve(import.meta.dirname, "../tests/fixtures");
const API = "https://www.freelancer.com/api/projects/0.1/projects/";

async function main() {
  const rows = readAudit(readFileSync(path.join(dir, "audit.csv"), "utf8"));
  const failed: string[] = [];
  for (const row of rows) {
    const seo = new URL(row.url).pathname.replace(/^\/projects\//, "").replace(/\/$/, "");
    const url = `${API}?seo_urls%5B%5D=${encodeURIComponent(seo)}&full_description=true`;
    try {
      const res = await fetch(url, { headers: { "User-Agent": "briefready-fixture-fetch" } });
      const json = await res.json();
      const description: string | undefined = json?.result?.projects?.[0]?.description;
      if (!description) throw new Error(`no description (HTTP ${res.status})`);
      const file = `${String(row.n).padStart(2, "0")}.txt`;
      writeFileSync(path.join(dir, file), description.trim() + "\n");
      console.log(`ok   ${file}  ${row.title} (${description.split(/\s+/).length} words)`);
    } catch (e) {
      failed.push(`${row.n} ${row.title}: ${(e as Error).message}`);
      console.log(`FAIL ${row.n}  ${row.title}`);
    }
  }
  if (failed.length) {
    console.log(`\n${failed.length} failed — paste these by hand:\n${failed.join("\n")}`);
    process.exitCode = 1;
  }
}

main();
