import { describe, expect, it } from "vitest";
import { buildBrief, buildChecklist, TBC } from "@/lib/brief";
import { DECISION_IDS, type DecisionId, type DecisionState, type Item } from "@/lib/schema";

const decisions = (over: Partial<Record<DecisionId, DecisionState>> = {}) =>
  ({ ...Object.fromEntries(DECISION_IDS.map((id) => [id, { status: "missing" }])), ...over }) as Record<DecisionId, DecisionState>;

const items: Item[] = [
  { id: "1", kind: "deliverable", text: "Marketing website", status: "confirmed", quote: "marketing website" },
  { id: "2", kind: "feature", text: "Contact form", status: "confirmed", quote: "contact form" },
  { id: "3", kind: "feature", text: "Online shop", status: "unclear", quote: "maybe a shop" },
  { id: "4", kind: "date", text: "Two weeks", status: "missing" },
];

describe("buildBrief", () => {
  it("fills fields only from confirmed items and decisions", () => {
    const b = buildBrief(items, decisions({
      deadline: { status: "confirmed", quote: "within 2 weeks" },
      budget: { status: "unclear", quote: "cheap" },
    }));
    expect(b.project).toBe("Marketing website");
    expect(b.features).toBe("Contact form");
    expect(b.features).not.toContain("shop");
    expect(b.deadline).toBe("within 2 weeks");
    expect(b.budget).toBe(TBC);
    expect(b.revisions).toBe(TBC);
  });

  it("does not repeat a value that differs only in case", () => {
    const b = buildBrief(
      [{ id: "d", kind: "date", text: "Launch by 15 January", status: "confirmed", quote: "launch by 15 January", decision: "deadline" }],
      decisions({ deadline: { status: "confirmed", quote: "launch by 15 January" } }),
    );
    expect(b.deadline).toBe("launch by 15 January");
  });

  it("shows To be confirmed everywhere when nothing is confirmed", () => {
    const b = buildBrief([], decisions());
    for (const v of Object.values(b)) expect(v).toBe(TBC);
  });
});

describe("buildChecklist", () => {
  it("lists confirmed deliverables and features only", () => {
    expect(buildChecklist(items).map((c) => c.text)).toEqual(["Marketing website", "Contact form"]);
  });
});
