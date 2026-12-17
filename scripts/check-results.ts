/**
 * npm run check:results  (runs in CI, no API key needed)
 *
 * Fails if any committed evaluation result in eval-results/ reports a
 * Confirmed point without a verified quote. The live evals are run by hand
 * (they need a key); this makes sure no published result breaks the promise.
 */
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";

const dir = path.resolve(import.meta.dirname, "../eval-results");
let bad = 0;
let checked = 0;

function walk(v: unknown, file: string, at: string) {
  if (Array.isArray(v)) v.forEach((x, i) => walk(x, file, `${at}[${i}]`));
  else if (v && typeof v === "object") {
    for (const [k, x] of Object.entries(v)) {
      if (k === "unverifiedConfirmed" && typeof x === "number") {
        checked++;
        if (x > 0) {
          bad++;
          console.error(`FAIL ${file} ${at}.${k} = ${x}`);
        }
      } else walk(x, file, `${at}.${k}`);
    }
  }
}

for (const f of readdirSync(dir).filter((f) => f.endsWith(".json"))) {
  walk(JSON.parse(readFileSync(path.join(dir, f), "utf8")), f, "$");
}
console.log(`Checked ${checked} "unverifiedConfirmed" counts in eval-results/: ${bad ? `${bad} FAILED` : "all 0"}`);
if (bad) process.exitCode = 1;
