import { describe, expect, it } from "vitest";
import { detectDecisions, findVagueTerms } from "@/lib/rules";

const terms = (t: string) => findVagueTerms(t).map((v) => [v.term, v.category]);

describe("findVagueTerms", () => {
  it("flags the Round 1 worked example", () => {
    expect(terms("Build a modern website quickly")).toEqual([
      ["modern", "subjective"],
      ["quickly", "time"],
    ]);
  });

  it("returns exact offsets into the original text", () => {
    const text = "We need a CLEAN, user friendly site ASAP.";
    for (const v of findVagueTerms(text)) {
      expect(text.slice(v.start, v.end)).toBe(v.term);
    }
    expect(terms(text)).toEqual([
      ["CLEAN", "subjective"],
      ["user friendly", "subjective"],
      ["ASAP", "time"],
    ]);
  });

  it("prefers multi-word phrases and never overlaps", () => {
    const found = findVagueTerms("It must be easy to use and easy.");
    expect(found.map((f) => f.term)).toEqual(["easy to use", "easy"]);
  });

  it("matches on word boundaries only", () => {
    expect(terms("A basketball site for the modernist museum")).toEqual([]);
  });

  it("catches loopholes, superlatives and style references", () => {
    expect(terms("Pages: home, about etc. Make it the best, Hostiko-style, like Amazon.")).toEqual([
      ["etc.", "loophole"],
      ["best", "superlative"],
      ["Hostiko-style", "loophole"],
      ["like Amazon", "loophole"],
    ]);
  });

  it("does not treat 'I would like' as a reference site", () => {
    expect(terms("I would like Shopify for the store")).toEqual([]);
  });

  it("only flags 'responsive' when no breakpoints are given", () => {
    expect(terms("Responsive layout")).toEqual([["Responsive", "ambiguous"]]);
    expect(terms("Responsive at 375px and 1280px")).toEqual([]);
  });

  it("gives every flag a reason", () => {
    for (const v of findVagueTerms("simple, sleek, ASAP, etc., perfect")) {
      expect(v.reason.length).toBeGreaterThan(10);
    }
  });
});

describe("detectDecisions", () => {
  it("finds nothing settled in the worked example except nothing", () => {
    const d = detectDecisions("Build a modern website quickly");
    for (const s of Object.values(d)) expect(s.status).toBe("missing");
  });

  it("detects explicit decisions with verbatim quotes", () => {
    const text =
      "We need a 5 page WordPress site with a contact form and blog. " +
      "Deadline is 20 January 2027. Budget: $800. We already have hosting and the domain. " +
      "I will provide all text and photos. Two rounds of revisions included.";
    const d = detectDecisions(text);
    expect(d.pages.status).toBe("stated");
    expect(d.features.status).toBe("stated");
    expect(d.platform.quote).toBe("WordPress");
    expect(d.deadline.status).toBe("stated");
    expect(d.budget.quote).toBe("$800");
    expect(d.hosting_domain.status).toBe("stated");
    expect(d.content_owner.status).toBe("stated");
    expect(d.revisions.status).toBe("stated");
    expect(d.definition_of_done.status).toBe("missing");
    for (const s of Object.values(d)) {
      if (s.quote) expect(text.slice(s.start, s.end)).toBe(s.quote);
    }
  });

  it("detects relative deadlines", () => {
    expect(detectDecisions("Need it delivered within 2 weeks").deadline.status).toBe("stated");
    expect(detectDecisions("Launch by end of the month").deadline.status).toBe("stated");
  });

  it("marks a bare mention of hosting as partial", () => {
    expect(detectDecisions("Hosting is important.").hosting_domain.status).toBe("partial");
  });
});
