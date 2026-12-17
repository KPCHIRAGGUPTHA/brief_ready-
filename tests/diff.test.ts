import { describe, expect, it } from "vitest";
import { carryOverrides, diffReviews, mergeVersion } from "@/lib/reply";
import { DECISION_IDS, type DecisionState, type Item, type Review } from "@/lib/schema";
import { emptyOverrides } from "@/lib/state";

const missing: DecisionState = { status: "missing" };
function review(over: Partial<Review> & { d?: Partial<Record<string, DecisionState>> } = {}): Review {
  const { d = {}, ...rest } = over;
  return {
    items: [],
    decisions: Object.fromEntries(DECISION_IDS.map((id) => [id, d[id] ?? missing])) as Review["decisions"],
    vagueTerms: [],
    questions: [],
    summary: "",
    degraded: false,
    ...rest,
  };
}
const item = (id: string, text: string, status: Item["status"], source?: string, decision?: Item["decision"]): Item =>
  ({ id, kind: "feature", text, status, quote: text, source, decision });

const v1 = review({
  items: [item("item-1", "Online menu", "confirmed", "request"), item("item-2", "Speed of delivery", "unclear", "request", "deadline")],
  d: {
    features: { status: "confirmed", quote: "online menu", source: "request" },
    deadline: { status: "unclear", quote: "quickly", source: "request" },
  },
});

// The new analysis: re-reads the request slightly differently (noise) and the reply answers 3 decisions.
const v2raw = review({
  replies: 1,
  items: [
    item("item-1", "Online menu page", "unclear", "request"), // noise: request reading changed
    item("item-2", "Launch 15 January", "confirmed", "reply-1", "deadline"),
  ],
  d: {
    features: { status: "unclear", quote: "menu", source: "request" }, // noise
    deadline: { status: "confirmed", quote: "15 January", source: "reply-1" },
    platform: { status: "confirmed", quote: "WordPress", source: "reply-1" },
    revisions: { status: "confirmed", quote: "Two rounds of revisions", source: "reply-1" },
  },
});

describe("mergeVersion", () => {
  const m = mergeVersion(v1, v2raw);
  it("only a reply can change a decision; the request reading is kept", () => {
    expect(m.decisions.features).toEqual(v1.decisions.features);
    expect(m.decisions.deadline.source).toBe("reply-1");
    expect(m.decisions.platform.status).toBe("confirmed");
  });
  it("replaces the v1 item the reply settles and keeps the rest", () => {
    expect(m.items.map((i) => i.text)).toEqual(["Online menu", "Launch 15 January"]);
    expect(m.items[1].id).toBe("r1-item-2");
  });
  it("answered questions drop off", () => {
    expect(m.questions.some((q) => q.relatesTo === "deadline")).toBe(false);
    expect(m.questions.some((q) => q.relatesTo === "budget")).toBe(true);
  });
  it("a rules-only reply never overrides a verified Confirmed point", () => {
    const deg = review({ degraded: true, replies: 1, d: { features: { status: "unclear", quote: "menu", source: "reply-1" } } });
    expect(mergeVersion(v1, deg).decisions.features.status).toBe("confirmed");
  });
});

describe("diffReviews", () => {
  it("R01 shape: lists exactly the 3 decisions the reply moved to Confirmed, without repeating them as items", () => {
    const changes = diffReviews(v1, mergeVersion(v1, v2raw));
    const dec = changes.filter((c) => c.key.startsWith("decision:"));
    expect(dec.map((c) => c.key)).toEqual(["decision:deadline", "decision:platform", "decision:revisions"]);
    expect(dec.every((c) => c.to === "confirmed" && c.toSource === "reply-1")).toBe(true);
    expect(dec[0]).toMatchObject({ from: "unclear", fromQuote: "quickly", toQuote: "15 January" });
    expect(changes.filter((c) => c.key.startsWith("item:"))).toHaveLength(0);
  });
  it("a new reply item with no decision behind it is listed", () => {
    const next = mergeVersion(v1, review({ replies: 1, items: [item("item-9", "Gallery page", "confirmed", "reply-1")] }));
    expect(diffReviews(v1, next).map((c) => c.label)).toEqual(["Gallery page"]);
  });
  it("uses the user's effective labels from v1", () => {
    const eff = { ...v1, decisions: { ...v1.decisions, platform: { status: "confirmed" as const, quote: "WordPress" } } };
    const changes = diffReviews(eff, mergeVersion(v1, v2raw));
    expect(changes.some((c) => c.key === "decision:platform")).toBe(false);
  });
  it("no reply content → no changes", () => {
    expect(diffReviews(v1, mergeVersion(v1, review({ replies: 1 })))).toEqual([]);
  });
});

describe("carryOverrides", () => {
  it("keeps edits the reply didn't touch and reports the ones it replaced", () => {
    const o = { ...emptyOverrides(), decisionStatus: { deadline: "missing" as const, budget: "unclear" as const }, brief: { deadline: "ASAP", budget: "£500" }, questions: ["custom"] };
    const m = mergeVersion(v1, v2raw);
    const { overrides, replaced } = carryOverrides(o, m, diffReviews(v1, m));
    expect(overrides.decisionStatus).toEqual({ budget: "unclear" });
    expect(overrides.brief).toEqual({ budget: "£500" });
    expect(replaced).toEqual(["Deadline"]);
    expect(overrides.questions).toBeNull();
  });
});
