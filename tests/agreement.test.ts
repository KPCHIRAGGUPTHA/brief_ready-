import { describe, expect, it } from "vitest";
import { cohensKappa } from "../scripts/kappa";

describe("cohensKappa", () => {
  it("is 1 for perfect agreement and 0 for chance-level", () => {
    expect(cohensKappa(["Y", "N", "P"], ["Y", "N", "P"]).kappa).toBe(1);
    expect(cohensKappa(["Y", "Y", "N", "N"], ["Y", "N", "Y", "N"]).kappa).toBeCloseTo(0);
  });
  it("matches a textbook example (κ = 0.4)", () => {
    // 50 items: both yes 20, both no 15, a-yes/b-no 5, a-no/b-yes 10 → po 0.7, pe 0.5
    const a = [...Array(20).fill("Y"), ...Array(15).fill("N"), ...Array(5).fill("Y"), ...Array(10).fill("N")];
    const b = [...Array(20).fill("Y"), ...Array(15).fill("N"), ...Array(5).fill("N"), ...Array(10).fill("Y")];
    expect(cohensKappa(a, b).kappa).toBeCloseTo(0.4);
  });
  it("handles a single shared category", () => {
    expect(cohensKappa(["N", "N"], ["N", "N"]).kappa).toBe(1);
  });
});
