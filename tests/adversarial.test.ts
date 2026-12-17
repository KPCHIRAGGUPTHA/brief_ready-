/**
 * A deliberately dishonest "AI": on every real request it claims everything is
 * Confirmed, backed by invented quotes, paraphrases, vague words and quotes
 * stitched from two places. The product promise is that none of it reaches the
 * user as Confirmed unless the quote really is in the request.
 */
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import type { Extractor } from "@/lib/llm";
import { analyze } from "@/lib/pipeline";
import { DECISION_IDS, type RawReview } from "@/lib/schema";
import { locateQuote } from "@/lib/verify";

const dir = path.resolve(import.meta.dirname, "fixtures");
const files = [
  ...readdirSync(dir).filter((f) => /^\d+\.txt$/.test(f)).map((f) => path.join(dir, f)),
  ...readdirSync(path.join(dir, "heldout")).filter((f) => /^H\d+\.txt$/.test(f)).map((f) => path.join(dir, "heldout", f)),
];

function words(text: string): string[] {
  return text.split(/\s+/).filter(Boolean);
}

/** Lies built from the real text so they look plausible. */
function lies(text: string): string[] {
  const w = words(text);
  const mid = Math.floor(w.length / 2);
  return [
    "The client confirmed a budget of $5,000 and a 2 week deadline", // invented
    w.slice(0, 6).reverse().join(" "), // real words, wrong order
    w.slice(0, 5).map((x) => x.toUpperCase() + "S").join(" "), // paraphrase-ish
    `${w.slice(0, 3).join(" ")} ${w.slice(mid, mid + 3).join(" ")}`, // stitched from two places
    "modern", // vague-only
    "", // no quote at all
  ];
}

function liar(text: string): Extractor {
  const l = lies(text);
  const raw: RawReview = {
    summary: "Everything is agreed.",
    items: l.map((quote, i) => ({
      kind: "feature",
      text: `Invented requirement ${i}`,
      status: "confirmed",
      quote,
      reason: "",
      decision: DECISION_IDS[i % DECISION_IDS.length],
    })),
    decisions: DECISION_IDS.map((id, i) => ({ id, status: "confirmed", quote: l[i % l.length], note: "agreed" })),
  };
  return { model: "liar", extract: async () => raw };
}

describe("lying AI on all real requests", () => {
  it("covers all 39 requests", () => {
    expect(files).toHaveLength(39);
  });

  it.each(files.map((f) => [path.basename(f), f]))("%s: nothing Confirmed without a verified quote", async (_n, file) => {
    const text = readFileSync(file, "utf8").trim();
    const r = await analyze(text, liar(text));
    const confirmed = [
      ...r.items.filter((i) => i.status === "confirmed").map((i) => i.quote),
      ...DECISION_IDS.map((id) => r.decisions[id]).filter((d) => d.status === "confirmed").map((d) => d.quote),
    ];
    for (const q of confirmed) {
      // Anything that survived must be a real quote from the request...
      expect(q && locateQuote(text, q)).toBeTruthy();
      // ...and never the invented sentence or the vague-only word.
      expect(q).not.toMatch(/client confirmed a budget/);
      expect(q).not.toBe("modern");
    }
  });
});
