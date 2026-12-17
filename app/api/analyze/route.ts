import type { NextRequest } from "next/server";
import { getExtractor } from "@/lib/llm";
import { analyze } from "@/lib/pipeline";
import { rateLimit } from "@/lib/rateLimit";
import { AnalyzeInputSchema } from "@/lib/schema";

// LLM timeout is 15 s; leave headroom for the rules pass and cold starts.
export const maxDuration = 30;

const json = (body: unknown, status = 200) =>
  Response.json(body, { status, headers: { "Cache-Control": "no-store" } });

export async function POST(req: NextRequest) {
  const ip =
    req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || req.headers.get("x-real-ip") || "local";
  if (!rateLimit(ip)) {
    return json({ error: "Too many requests. Please wait a minute and try again." }, 429);
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return json({ error: "Send JSON: { \"text\": \"...\" }" }, 400);
  }
  const parsed = AnalyzeInputSchema.safeParse(body);
  if (!parsed.success) {
    return json({ error: parsed.error.issues[0]?.message ?? "Invalid request." }, 400);
  }

  // The request text is never logged or stored.
  const review = await analyze(parsed.data.text, getExtractor(), undefined, parsed.data.replies);
  return json(review);
}
