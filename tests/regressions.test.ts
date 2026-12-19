/**
 * Regression cases: every false confirmation found in an evaluation becomes a
 * test here, so the same mistake can't come back (reviewer suggestion, 19 Dec).
 *
 * Platform, held-out set 2: in 5 of 60 AI answers, gemini-2.5-flash confirmed the
 * platform with a real quote that names no technology (K13 in three runs, K19
 * in two). The quote existed, so the existence check let it through; the
 * verifier now also requires a named technology for a Confirmed platform.
 *
 * Note: these two cases come from held-out set 2, so after this fix that set
 * no longer measures the platform rule blind (see README).
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import type { RawReview } from "@/lib/schema";
import { REASON_NO_TECHNOLOGY, namesTechnology, verifyReview } from "@/lib/verify";

const fixture = (f: string) => readFileSync(path.join(import.meta.dirname, "fixtures", f), "utf8");
const platform = (text: string, quote: string) =>
  verifyReview(text, { summary: "", items: [], decisions: [{ id: "platform", status: "confirmed", quote, note: "" }] } as RawReview)
    .decisions.platform;

describe("platform needs a named technology", () => {
  it("K13: 'a website and an Android app' is where it runs, not the technology → Unclear", () => {
    const d = platform(fixture("heldout2/K13.txt"), "a website and an Android app");
    expect(d.status).toBe("unclear");
    expect(d.note).toBe(REASON_NO_TECHNOLOGY);
  });

  it("K19: 'responsive across desktop and mobile devices' → Unclear", () => {
    const d = platform(fixture("heldout2/K19.txt"), "responsive across desktop and mobile devices");
    expect(d.status).toBe("unclear");
  });

  it("a named technology still confirms (tuning #2 WordPress, the Fitness sample's Flutter)", () => {
    const text = "We'd like it built in Flutter with Firebase. The site runs on WordPress.";
    expect(platform(text, "built in Flutter with Firebase").status).toBe("confirmed");
    expect(platform(text, "runs on WordPress").status).toBe("confirmed");
  });

  it("the same rule applies to items tagged with the platform decision", () => {
    const text = "We need a website and an Android app.";
    const raw: RawReview = {
      summary: "",
      items: [{ kind: "constraint", text: "Android app", status: "confirmed", quote: "a website and an Android app", decision: "platform", reason: "" }],
      decisions: [],
    } as RawReview;
    expect(verifyReview(text, raw).items[0].status).toBe("unclear");
  });

  it("device targets alone don't count as a technology", () => {
    expect(namesTechnology("an Android and iOS app")).toBe(false);
    expect(namesTechnology("React Native app for Android")).toBe(true);
  });
});
