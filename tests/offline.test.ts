import { afterEach, describe, expect, it, vi } from "vitest";
import { offlineReview } from "@/lib/offline";
import { analyze } from "@/lib/pipeline";
import { ReviewSchema } from "@/lib/schema";
import { SAMPLES } from "@/lib/samples";

describe("offline mode", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("makes no network call (fetch throws if touched)", () => {
    const spy = vi.fn(() => {
      throw new Error("network used in offline mode");
    });
    vi.stubGlobal("fetch", spy);
    for (const s of SAMPLES) {
      const r = offlineReview(s.text);
      expect(ReviewSchema.parse(r)).toBeTruthy();
    }
    expect(spy).not.toHaveBeenCalled();
  });

  it("equals the server's rules-only review, apart from the reason", async () => {
    for (const s of SAMPLES) {
      const server = await analyze(s.text.trim(), null);
      const local = offlineReview(s.text);
      expect({ ...local, degradedReason: "no_key" }).toEqual(server);
      expect(local.degradedReason).toBe("offline");
    }
  });

  it("never marks anything Confirmed", () => {
    for (const s of SAMPLES) {
      const r = offlineReview(s.text);
      expect(Object.values(r.decisions).some((d) => d.status === "confirmed")).toBe(false);
      expect(r.items).toHaveLength(0);
    }
  });
});
