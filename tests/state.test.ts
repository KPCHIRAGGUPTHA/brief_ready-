import { describe, expect, it } from "vitest";
import { analyze } from "@/lib/pipeline";
import { derive, emptyOverrides, reducer, vagueKey } from "@/lib/state";
import type { Review } from "@/lib/schema";

const base = async (): Promise<Review> => ({
  ...(await analyze("Build a modern website quickly", null)),
  items: [{ id: "item-1", kind: "deliverable", text: "A website", status: "unclear", quote: "Build a modern website", start: 0, end: 22 }],
});

describe("derive + reducer", () => {
  it("relabelling an item to Confirmed updates the brief and checklist", async () => {
    const r = await base();
    expect(derive(r, emptyOverrides()).brief.project).toBe("To be confirmed");
    const o = reducer(emptyOverrides(), { type: "relabelItem", id: "item-1", status: "confirmed" });
    const v = derive(r, o);
    expect(v.brief.project).toBe("A website");
    expect(v.checklist).toHaveLength(1);
    expect(v.items[0].userSet).toBe(true);
  });

  it("dismissing a vague flag removes it and regenerates questions", async () => {
    const r = await base();
    const modern = r.vagueTerms.find((v) => v.term === "modern")!;
    const before = derive(r, emptyOverrides());
    const o = reducer(emptyOverrides(), { type: "dismiss", key: vagueKey(modern) });
    const after = derive(r, o);
    expect(after.vague.map((v) => v.term)).toEqual(["quickly"]);
    expect(after.questions.join(" ")).not.toContain('"modern"');
    expect(before.questions.join(" ")).toContain('"modern"');
  });

  it("edited questions and brief fields override generated ones until reset", async () => {
    const r = await base();
    let o = reducer(emptyOverrides(), { type: "setQuestions", questions: ["Only this?"] });
    o = reducer(o, { type: "editBrief", key: "budget", value: "₹20,000" });
    let v = derive(r, o);
    expect(v.questions).toEqual(["Only this?"]);
    expect(v.brief.budget).toBe("₹20,000");
    o = reducer(o, { type: "reset" });
    v = derive(r, o);
    expect(v.questionsEdited).toBe(false);
    expect(v.brief.budget).toBe("To be confirmed");
  });
});
