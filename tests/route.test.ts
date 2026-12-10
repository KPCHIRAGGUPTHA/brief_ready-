import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/llm", () => ({ getExtractor: () => null }));
const { POST } = await import("@/app/api/analyze/route");
const { resetRateLimit } = await import("@/lib/rateLimit");

const call = (body: unknown, ip = "1.2.3.4") =>
  POST(new Request("http://x/api/analyze", {
    method: "POST",
    headers: { "content-type": "application/json", "x-forwarded-for": ip },
    body: typeof body === "string" ? body : JSON.stringify(body),
  }) as never);

describe("POST /api/analyze", () => {
  beforeEach(() => resetRateLimit());

  it("returns a review", async () => {
    const res = await call({ text: "Build a modern website quickly" });
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.degraded).toBe(true);
    expect(json.vagueTerms).toHaveLength(2);
  });

  it("rejects empty, oversized and malformed input", async () => {
    expect((await call({ text: "   " })).status).toBe(400);
    expect((await call({ text: "x".repeat(5001) })).status).toBe(400);
    expect((await call("not json")).status).toBe(400);
    expect((await call({})).status).toBe(400);
  });

  it("rate-limits to 10 requests per minute per IP", async () => {
    for (let i = 0; i < 10; i++) expect((await call({ text: "site" }, "9.9.9.9")).status).toBe(200);
    expect((await call({ text: "site" }, "9.9.9.9")).status).toBe(429);
    expect((await call({ text: "site" }, "8.8.8.8")).status).toBe(200);
  });
});
