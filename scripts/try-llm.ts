// Dev helper: runs the full pipeline with the real Gemini key on one input.
// Usage: npx tsx scripts/try-llm.ts <model> [fixture-number | "request text"]
// Set VERBOSE=1 to print the whole review JSON.
import fs from "node:fs";

async function main() {
  for (const line of fs.readFileSync(".env.local", "utf8").split(/\r?\n/)) {
    const m = line.match(/^(\w+)=(.*)$/);
    if (m) process.env[m[1]] = m[2].trim();
  }
  const [model, arg = "Build a modern website quickly"] = process.argv.slice(2);
  if (model) process.env.GEMINI_MODEL = model;
  const { analyze } = await import("../lib/pipeline");
  const { getExtractor } = await import("../lib/llm");
  const { SAMPLES } = await import("../lib/samples");
  const text = /^s\d$/.test(arg)
    ? SAMPLES[Number(arg[1]) - 1].text
    : /^\d+$/.test(arg)
    ? fs.readFileSync(`tests/fixtures/${arg.padStart(2, "0")}.txt`, "utf8")
    : arg;
  const t0 = Date.now();
  const r = await analyze(text, getExtractor());
  const ms = Date.now() - t0;
  const count = (s: string) => r.items.filter((i) => i.status === s).length;
  const dec = Object.entries(r.decisions)
    .map(([k, v]) => `${k}:${v.status[0]}`)
    .join(" ");
  console.log(
    JSON.stringify({
      model: r.model,
      ms,
      degraded: r.degraded,
      reason: r.degradedReason,
      confirmed: count("confirmed"),
      unclear: count("unclear"),
      missing: count("missing"),
      downgraded: r.verifier?.downgraded,
    }),
  );
  console.log(dec);
  if (process.env.VERBOSE) console.log(JSON.stringify(r, null, 2));
}

main();
