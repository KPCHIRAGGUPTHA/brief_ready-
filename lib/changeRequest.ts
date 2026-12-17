/**
 * A polite, editable change-request message (pure). It lists the new and
 * conflicting requests in the client's own words, next to what was agreed,
 * and asks the client to confirm the extra time or cost before work starts.
 */
import type { LockedPoint, ScopeAsk } from "./scope";

/** The client's words without trailing sentence punctuation, so the draft reads cleanly inside quotes. */
const q = (s: string) => s.trim().replace(/[.!?,;:]+$/, "");

export function changeRequestDraft(asks: ScopeAsk[], points: LockedPoint[], lockedAt?: number): string {
  const byId = new Map(points.map((p) => [p.id, p]));
  const fresh = asks.filter((a) => a.kind === "new_scope");
  const conflicts = asks.filter((a) => a.kind === "conflict");
  const check = asks.filter((a) => a.kind === "review");
  if (!fresh.length && !conflicts.length && !check.length) return "";

  const when = lockedAt ? ` on ${new Date(lockedAt).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" })}` : "";
  const lines = ["Hi,", "", `Thanks for your message. Before I start, I've compared it with the brief we agreed${when}.`];
  if (fresh.length) {
    lines.push("", "These are new requests that aren't in the agreed brief:");
    for (const a of fresh) lines.push(`- "${q(a.quote)}"`);
    lines.push("I'm happy to do them as an addition. I'll send the extra time and cost once you confirm you'd like them.");
  }
  if (conflicts.length) {
    lines.push("", "These change something we agreed:");
    for (const a of conflicts) {
      const p = a.pointId ? byId.get(a.pointId) : undefined;
      lines.push(`- You wrote "${q(a.quote)}"${p ? `; the brief says "${q(p.quote)}" (${p.label})` : ""}.`);
    }
    lines.push("Could you confirm which one should apply? If it's the new one, I'll update the plan and let you know if it affects the timeline or cost.");
  }
  if (check.length) {
    lines.push("", "I also want to check these against the brief before going ahead:");
    for (const a of check) lines.push(`- "${q(a.quote)}"`);
  }
  lines.push("", "Everything else stays as agreed. Thanks!");
  return lines.join("\n");
}
