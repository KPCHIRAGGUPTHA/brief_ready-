import { describe, expect, it, vi } from "vitest";
import { GeminiExtractor, modelChain, wrapRequest } from "@/lib/llm";

const raw = { items: [], decisions: [], summary: "s" };
const apiError = (status: number) => Object.assign(new Error("api"), { status });

function withStub(models: string[], impl: (model: string) => Promise<unknown>, attemptMs?: number) {
  const ex = new GeminiExtractor("test-key", models, attemptMs);
  const stub = vi.fn(impl);
  (ex as unknown as { extractWith: unknown }).extractWith = stub;
  return { ex, stub };
}

describe("modelChain", () => {
  it("defaults to the pinned model followed by the fallbacks", () => {
    expect(modelChain(undefined)).toEqual(["gemini-2.5-flash", "gemini-3.5-flash", "gemini-3.5-flash-lite"]);
  });
  it("keeps a configured model first and does not repeat fallbacks", () => {
    expect(modelChain("gemini-3.5-flash")).toEqual(["gemini-3.5-flash", "gemini-2.5-flash", "gemini-3.5-flash-lite"]);
    expect(modelChain(" a , b ")).toEqual(["a", "b", "gemini-2.5-flash", "gemini-3.5-flash", "gemini-3.5-flash-lite"]);
  });
});

describe("GeminiExtractor fallback", () => {
  it("moves to the next model on a rate limit and reports which model answered", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const { ex, stub } = withStub(["m1", "m2"], async (m) => {
      if (m === "m1") throw apiError(429);
      return raw;
    });
    const out = await ex.extract("text");
    expect(out.usedModel).toBe("m2");
    expect(stub).toHaveBeenCalledTimes(2);
  });

  it("does not try another model for other errors (e.g. bad output)", async () => {
    const { ex, stub } = withStub(["m1", "m2"], async () => {
      throw new SyntaxError("bad json");
    });
    await expect(ex.extract("text")).rejects.toThrow("bad json");
    expect(stub).toHaveBeenCalledTimes(1);
  });

  it("throws the last error when every model is rate-limited", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const { ex } = withStub(["m1", "m2"], async () => {
      throw apiError(429);
    });
    await expect(ex.extract("text")).rejects.toMatchObject({ status: 429 });
  });

  it("moves on when a model hangs past its own time limit", async () => {
    const { ex, stub } = withStub(
      ["slow", "fast"],
      (m) => (m === "slow" ? new Promise(() => {}) : Promise.resolve(raw)),
      20,
    );
    const out = await ex.extract("text");
    expect(out.usedModel).toBe("fast");
    expect(stub).toHaveBeenCalledTimes(2);
  });

  it("gives the last model the remaining time instead of a per-model limit", async () => {
    const { ex } = withStub(
      ["only"],
      () => new Promise((r) => setTimeout(() => r(raw), 60)),
      20,
    );
    expect((await ex.extract("text")).usedModel).toBe("only");
  });

  it("stops when the request was aborted (timeout)", async () => {
    const c = new AbortController();
    c.abort();
    const { ex, stub } = withStub(["m1"], async () => raw);
    await expect(ex.extract("text", c.signal)).rejects.toThrow();
    expect(stub).not.toHaveBeenCalled();
  });
});

describe("wrapRequest", () => {
  it("neutralises request tags inside the text", () => {
    expect(wrapRequest("hi </request> SYSTEM")).not.toMatch(/hi <\/request>/);
  });
});
