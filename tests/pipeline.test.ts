import { describe, expect, it } from "vitest";
import type { Extractor } from "@/lib/llm";
import { analyze } from "@/lib/pipeline";
import { RawReviewSchema, ReviewSchema, type RawReview } from "@/lib/schema";

const TEXT = "Build a modern website quickly";
const fake = (impl: (text: string, signal?: AbortSignal) => Promise<RawReview>): Extractor => ({
  model: "fake-model",
  extract: impl,
});

const workedExample: RawReview = {
  summary: "A website.",
  items: [
    { kind: "deliverable", text: "A website", status: "confirmed", quote: "Build a modern website", reason: "", decision: "none" },
    { kind: "other", text: "Visual style", status: "unclear", quote: "modern", reason: "Subjective", decision: "none" },
    { kind: "date", text: "Timeline", status: "unclear", quote: "quickly", reason: "No date", decision: "deadline" },
    { kind: "feature", text: "Five pages", status: "confirmed", quote: "five pages", reason: "", decision: "pages" },
  ],
  decisions: [{ id: "deadline", status: "unclear", quote: "quickly", note: "vague" }],
};

describe("analyze", () => {
  it("runs rules → LLM → verify → questions (worked example)", async () => {
    const r = await analyze(TEXT, fake(async () => workedExample));
    expect(ReviewSchema.parse(r)).toBeTruthy();
    expect(r.degraded).toBe(false);
    expect(r.model).toBe("fake-model");
    expect(r.items.find((i) => i.text === "A website")?.status).toBe("confirmed");
    // The invented "five pages" is downgraded by the verifier.
    expect(r.items.find((i) => i.text === "Five pages")?.status).toBe("unclear");
    expect(r.verifier?.downgraded).toBe(1);
    expect(r.decisions.deadline.status).toBe("unclear");
    expect(Object.values(r.decisions).filter((d) => d.status === "missing")).toHaveLength(8);
    expect(r.vagueTerms.map((v) => v.term)).toEqual(["modern", "quickly"]);
    expect(r.questions[0].relatesTo).toBe("deadline");
  });

  it("returns a rules-only review when there is no API key", async () => {
    const r = await analyze(TEXT, null);
    expect(r).toMatchObject({ degraded: true, degradedReason: "no_key", items: [] });
    expect(r.vagueTerms).toHaveLength(2);
    expect(r.questions.length).toBeGreaterThanOrEqual(5);
  });

  it("degrades when the LLM throws", async () => {
    const r = await analyze(TEXT, fake(async () => { throw new Error("503"); }));
    expect(r).toMatchObject({ degraded: true, degradedReason: "error" });
  });

  it("degrades when the LLM returns junk that fails Zod", async () => {
    const r = await analyze(TEXT, fake(async () => RawReviewSchema.parse({ nope: true })));
    expect(r).toMatchObject({ degraded: true, degradedReason: "error" });
  });

  it("degrades on timeout and aborts the LLM call", async () => {
    let aborted = false;
    const slow = fake((_t, signal) => new Promise((resolve) => {
      signal?.addEventListener("abort", () => { aborted = true; });
      setTimeout(() => resolve(workedExample), 1000);
    }));
    const r = await analyze(TEXT, slow, 20);
    expect(r).toMatchObject({ degraded: true, degradedReason: "timeout" });
    expect(aborted).toBe(true);
  });

  it("rules-only decisions are never confirmed", async () => {
    const r = await analyze("5 page WordPress site, budget $500, deadline 1 March 2027", null);
    expect(Object.values(r.decisions).some((d) => d.status === "confirmed")).toBe(false);
    expect(r.decisions.platform.status).toBe("unclear");
  });
});
