/**
 * Simple in-memory sliding-window rate limit (per IP, per server instance).
 * Good enough to stop accidental hammering of the LLM key; not a security
 * boundary across serverless instances.
 */
const hits = new Map<string, number[]>();

export function rateLimit(key: string, limit = 10, windowMs = 60_000, now = Date.now()): boolean {
  const recent = (hits.get(key) ?? []).filter((t) => now - t < windowMs);
  if (recent.length >= limit) {
    hits.set(key, recent);
    return false;
  }
  recent.push(now);
  hits.set(key, recent);
  // Keep the map from growing without bound.
  if (hits.size > 5000) {
    for (const [k, ts] of hits) if (!ts.some((t) => now - t < windowMs)) hits.delete(k);
  }
  return true;
}

export function resetRateLimit() {
  hits.clear();
}
