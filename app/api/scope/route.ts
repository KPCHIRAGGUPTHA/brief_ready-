import type { NextRequest } from "next/server";
import { getExtractor } from "@/lib/llm";
import { scopeCheck } from "@/lib/pipeline";
import { rateLimit } from "@/lib/rateLimit";
import { ScopeInputSchema } from "@/lib/scope";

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
    return json({ error: "Send JSON: { \"request\", \"points\", \"message\" }" }, 400);
  }
  const parsed = ScopeInputSchema.safeParse(body);
  if (!parsed.success) {
    return json({ error: parsed.error.issues[0]?.message ?? "Invalid request." }, 400);
  }
  // Neither the brief nor the message is ever logged or stored.
  return json(await scopeCheck(parsed.data, getExtractor()));
}
