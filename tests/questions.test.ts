import { describe, expect, it } from "vitest";
import { buildQuestions, MAX_QUESTIONS } from "@/lib/questions";
import { findVagueTerms } from "@/lib/rules";
import { DECISION_IDS, type DecisionId, type DecisionState } from "@/lib/schema";

const all = (status: DecisionState["status"]) =>
  Object.fromEntries(DECISION_IDS.map((id) => [id, { status }])) as Record<DecisionId, DecisionState>;

describe("buildQuestions", () => {
  it("orders by delivery risk: deadline first, then scope, content owner, done, budget, platform, revisions", () => {
    const qs = buildQuestions(all("missing"));
    expect(qs.map((q) => q.relatesTo)).toEqual([
      "deadline", "pages", "features", "content_owner", "definition_of_done", "budget", "platform",
    ]);
  });

  it("covers every missing decision while staying within 8 questions", () => {
    const qs = buildQuestions(all("missing"), findVagueTerms("modern, simple, etc., best, ASAP"));
    expect(qs.length).toBeLessThanOrEqual(MAX_QUESTIONS);
    const text = qs.map((q) => q.text).join(" ");
    expect(text).toMatch(/revisions/); // merged into definition of done
    expect(text).toMatch(/hosting/); // merged into platform
  });

  it("matches the Round 1 worked example's first question", () => {
    const text = "Build a modern website quickly";
    const qs = buildQuestions(all("missing"), findVagueTerms(text));
    expect(qs[0].text).toContain("quickly");
    expect(qs[0].text).toContain("What date does the site need to be live, and is that date fixed?");
    expect(qs.length).toBeGreaterThanOrEqual(5);
    expect(qs.some((q) => q.relatesTo === "vague:subjective")).toBe(true);
  });

  it("quotes vague terms in the client's own spelling", () => {
    const qs = buildQuestions(all("confirmed"), findVagueTerms("Launch by 15 January, so ASAP please"));
    const text = qs.map((q) => q.text).join(" ");
    expect(text).toContain('"ASAP"');
    expect(text).not.toContain('"asap"');
  });

  it("asks nothing about confirmed decisions", () => {
    const d = all("confirmed");
    d.budget = { status: "missing" };
    const qs = buildQuestions(d);
    expect(qs.map((q) => q.relatesTo)).toEqual(["budget"]);
  });

  it("quotes the client's own words for unclear decisions", () => {
    const d = all("confirmed");
    d.pages = { status: "unclear", quote: "a few pages" };
    expect(buildQuestions(d)[0].text).toContain('"a few pages"');
  });

  it("quotes the client's own wording for an unclear budget", () => {
    const d = all("confirmed");
    d.budget = { status: "unclear", quote: "around ₹25,000" };
    expect(buildQuestions(d)[0].text).toContain('"around ₹25,000"');
  });

  it("does not ask about a vague term twice", () => {
    const d = all("confirmed");
    d.features = { status: "unclear", quote: "etc." };
    const qs = buildQuestions(d, findVagueTerms("menu, gallery etc."));
    expect(qs.filter((q) => q.text.includes('"etc."'))).toHaveLength(1);
  });
});
