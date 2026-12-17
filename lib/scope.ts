/**
 * Scope-creep guard (pure): check a later client message against the brief the
 * freelancer locked as agreed.
 *
 * The AI may *propose* how each request in the message relates to the brief.
 * This module decides what it may claim, with the same rule as the review:
 *  - every request must quote the message word for word, or it is dropped;
 *  - "in scope" and "conflicts" must point at a real locked point AND share
 *    real content with it (a decision keyword found in both, or most of the
 *    request's content words) — otherwise it falls to "new scope: not in the
 *    agreed brief, confirm before doing it";
 *  - "clarifies" must name a decision the brief still has open.
 * Nothing is ever In scope without the AI plus this check.
 */
import { z } from "zod";
import { detectDecisions } from "./rules";
import { DECISION_IDS, DECISION_LABELS, DecisionIdSchema, type DecisionId } from "./schema";
import type { Derived } from "./state";
import { combine, locateInSegments } from "./sources";
import { locateQuote, normalise } from "./verify";

export const ScopeKindSchema = z.enum(["in_scope", "new_scope", "conflict", "clarifies", "review"]);
export type ScopeKind = z.infer<typeof ScopeKindSchema>;

export const KIND_LABEL: Record<ScopeKind, string> = {
  in_scope: "In scope",
  new_scope: "New scope",
  conflict: "Conflicts with the brief",
  clarifies: "Clarifies an open point",
  review: "Check against the brief",
};

/** One Confirmed point of the agreed brief, with the exact words it rests on. */
export const LockedPointSchema = z.object({
  id: z.string().min(1).max(80),
  label: z.string().min(1).max(300),
  quote: z.string().min(1).max(1000),
  decision: DecisionIdSchema.optional(),
  source: z.string().max(20).optional(),
});
export type LockedPoint = z.infer<typeof LockedPointSchema>;

export interface Locked {
  version: number;
  lockedAt: number;
  points: LockedPoint[];
  /** Decisions still Unclear or Missing when the brief was locked. */
  open: DecisionId[];
}

export const NOTE_NOT_AGREED = "Not in the agreed brief — confirm before doing it";
export const NOTE_NO_MATCH = "The AI called this in scope, but it doesn't match the brief point it cited";

export const ScopeAskSchema = z.object({
  quote: z.string(),
  start: z.number().int().nonnegative(),
  end: z.number().int().nonnegative(),
  kind: ScopeKindSchema,
  /** The locked point it matches or conflicts with. */
  pointId: z.string().optional(),
  /** The open decision it answers (kind "clarifies"). */
  decision: DecisionIdSchema.optional(),
  note: z.string(),
  /** True when the verifier changed the AI's claim. */
  demoted: z.boolean().optional(),
});
export type ScopeAsk = z.infer<typeof ScopeAskSchema>;

export const ScopeResultSchema = z.object({
  asks: z.array(ScopeAskSchema),
  degraded: z.boolean(),
  degradedReason: z.enum(["no_key", "error", "timeout", "offline"]).optional(),
  model: z.string().optional(),
  stats: z.object({ dropped: z.number().int(), demoted: z.number().int() }),
});
export type ScopeResult = z.infer<typeof ScopeResultSchema>;

/** Raw AI proposal, validated before anything else touches it. */
export const RawScopeSchema = z.object({
  asks: z
    .array(
      z.object({
        quote: z.string().max(1000),
        kind: z.enum(["in_scope", "new_scope", "conflict", "clarifies"]),
        ref: z.string().max(80).optional().default(""),
        note: z.string().max(500).optional().default(""),
      }),
    )
    .max(30),
});
export type RawScope = z.infer<typeof RawScopeSchema>;

/** API input: the conversation the brief came from, the locked points, the open decisions and the new message. */
export const ScopeInputSchema = z.object({
  request: z.string().trim().min(1).max(5000),
  replies: z.array(z.string().trim().min(1).max(5000)).max(4).optional().default([]),
  points: z.array(LockedPointSchema).max(80),
  open: z.array(DecisionIdSchema).max(DECISION_IDS.length).optional().default([]),
  message: z
    .string()
    .transform((s) => s.trim())
    .pipe(z.string().min(1, "Paste the client's new message first.").max(5000, "Messages are limited to 5,000 characters.")),
});
export type ScopeInput = z.infer<typeof ScopeInputSchema>;

// ---------------------------------------------------------------------------

/** Build the locked brief from the effective review (the user's own labels included). */
export function lockBrief(view: Pick<Derived, "items" | "decisions">, version: number, now = Date.now()): Locked {
  const points: LockedPoint[] = [];
  for (const id of DECISION_IDS) {
    const d = view.decisions[id];
    if (d.status === "confirmed" && d.quote) points.push({ id: `decision:${id}`, label: DECISION_LABELS[id], quote: d.quote, decision: id, source: d.source });
  }
  for (const i of view.items) {
    if (i.status === "confirmed" && i.quote) points.push({ id: `item:${i.id}`, label: i.text, quote: i.quote, decision: i.decision, source: i.source });
  }
  // Open = not Confirmed by a quote (a label the user set without the client's words is not an agreement to hold them to).
  const open = DECISION_IDS.filter((id) => !(view.decisions[id].status === "confirmed" && view.decisions[id].quote));
  return { version, lockedAt: now, points, open };
}

/** Keep only locked points whose quote really is in the conversation (the client sends them; never trust them blindly). */
export function verifiedPoints(request: string, replies: string[], points: LockedPoint[]): LockedPoint[] {
  const { text, segments } = combine(request, replies);
  return points.filter((p) => locateInSegments(text, segments, p.quote));
}

const STOP = new Set(
  ("the and for with that this you your our can could would should will also just please want need make sure " +
    "have has into from about some more like then them they there what when which while been being very really " +
    "thanks thank hi hello okay yes add adding able its it's we're i'd we'd let get site website page").split(" "),
);
const contentWords = (s: string) => (s.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []).filter((w) => w.length > 2 && !STOP.has(w));

/** Share of the ask's content words that appear in the brief point (0–1). */
export function coverage(ask: string, point: string): number {
  const A = [...new Set(contentWords(ask))];
  if (!A.length) return 0;
  const P = new Set(contentWords(point));
  return A.filter((w) => P.has(w)).length / A.length;
}

const decisionsIn = (s: string): Set<DecisionId> => {
  const sig = detectDecisions(s);
  return new Set(DECISION_IDS.filter((id) => sig[id].status !== "missing"));
};

/**
 * Deterministic check that an ask and a locked point are about the same thing.
 * - In scope: a shared decision keyword, or at least half of the ask's content
 *   words are in the point (so "add a blog" is never covered by "website").
 * - Conflict: the same, or the ask names the agreed point in full (e.g. "drop
 *   the screenshots" against the agreed "screenshots") — a change must at least
 *   name what it changes.
 */
export function matchesPoint(ask: string, p: LockedPoint, kind: "in_scope" | "conflict" = "in_scope"): boolean {
  if (p.decision && decisionsIn(ask).has(p.decision)) return true;
  if (coverage(ask, `${p.label} ${p.quote}`) >= 0.5) return true;
  return kind === "conflict" && contentWords(p.quote).length > 0 && coverage(p.quote, ask) === 1;
}

export function verifyScope(message: string, locked: { points: LockedPoint[]; open: DecisionId[] }, raw: RawScope): Omit<ScopeResult, "degraded" | "model"> {
  const M = normalise(message);
  const stats = { dropped: 0, demoted: 0 };
  const asks: ScopeAsk[] = [];
  const seen = new Set<string>();
  for (const a of raw.asks) {
    const loc = locateQuote(message, a.quote, M);
    if (!loc) {
      stats.dropped++;
      continue;
    }
    const key = `${loc.start}:${loc.end}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const base = { quote: loc.quote, start: loc.start, end: loc.end };
    const demote = (note: string): ScopeAsk => {
      stats.demoted++;
      return { ...base, kind: "new_scope", note, demoted: true };
    };
    if (a.kind === "in_scope" || a.kind === "conflict") {
      const p = locked.points.find((x) => x.id === a.ref);
      if (!p || !matchesPoint(loc.quote, p, a.kind)) {
        asks.push(demote(a.kind === "in_scope" ? `${NOTE_NOT_AGREED}. ${NOTE_NO_MATCH}.` : NOTE_NOT_AGREED));
        continue;
      }
      asks.push({ ...base, kind: a.kind, pointId: p.id, note: a.note || (a.kind === "in_scope" ? "Matches the agreed brief." : "Changes what was agreed.") });
    } else if (a.kind === "clarifies") {
      const id = a.ref.replace(/^decision:/, "") as DecisionId;
      if (!locked.open.includes(id)) {
        asks.push(demote(NOTE_NOT_AGREED));
        continue;
      }
      asks.push({ ...base, kind: "clarifies", decision: id, note: a.note || `Answers the open point: ${DECISION_LABELS[id]}.` });
    } else {
      asks.push({ ...base, kind: "new_scope", note: a.note || NOTE_NOT_AGREED });
    }
  }
  asks.sort((x, y) => x.start - y.start);
  return { asks, stats };
}

const ASKY = /\b(?:add|also|change|can you|could you|would you|please|need|want|include|remove|instead|extra|another|more|update|move|switch|replace)\b/i;

/**
 * Rules-only fallback (no AI, or offline): split the message into sentences and
 * flag the ones that look like requests. A sentence touching an agreed decision
 * is "check against the brief"; nothing is ever marked In scope here.
 */
export function rulesOnlyScope(
  message: string,
  locked: { points: LockedPoint[]; open: DecisionId[] },
  reason: NonNullable<ScopeResult["degradedReason"]>,
): ScopeResult {
  const asks: ScopeAsk[] = [];
  const agreed = new Map(locked.points.filter((p) => p.decision).map((p) => [p.decision!, p]));
  const re = /[^.!?\n]+[.!?]*/g;
  for (const m of message.matchAll(re)) {
    const raw = m[0];
    const lead = raw.length - raw.trimStart().length;
    const quote = raw.trim();
    if (!contentWords(quote).length) continue; // greetings, "thanks!"
    const start = (m.index ?? 0) + lead;
    const ds = [...decisionsIn(quote)];
    const hit = ds.find((d) => agreed.has(d));
    if (hit) {
      asks.push({ quote, start, end: start + quote.length, kind: "review", pointId: agreed.get(hit)!.id, note: `Touches the agreed ${DECISION_LABELS[hit].toLowerCase()} — check it against the brief.` });
    } else if (ASKY.test(quote)) {
      asks.push({ quote, start, end: start + quote.length, kind: "review", note: `Not checked by the AI. Treat it as new until you've compared it with the brief.` });
    }
  }
  return { asks, degraded: true, degradedReason: reason, stats: { dropped: 0, demoted: 0 } };
}

