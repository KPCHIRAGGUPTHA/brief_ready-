/**
 * rules → LLM → Zod → quote verifier → questions.
 * If the LLM is unavailable, fails, returns junk or takes longer than the
 * timeout, a rules-only review is returned with `degraded: true` so the core
 * flow never breaks.
 */
import type { Extractor } from "./llm";
import { buildQuestions } from "./questions";
import { detectDecisions, findVagueTerms, type DecisionSignal } from "./rules";
import { DECISION_IDS, type DecisionId, type DecisionState, type Review, type VagueTerm } from "./schema";
import { rulesOnlyScope, verifiedPoints, verifyScope, type ScopeInput, type ScopeResult } from "./scope";
import { combine, segmentAt, type Segment } from "./sources";
import { NOTE_NOT_MENTIONED, verifyReview } from "./verify";

export const LLM_TIMEOUT_MS = 15_000;
export const NOTE_RULES_ONLY = "Found by keyword rules (AI step unavailable) — confirm with the client";

/**
 * Rules over the combined text (request + replies). Anything a rule finds that
 * is not inside one message body (e.g. a match touching a reply header) is
 * dropped; every kept span is tagged with the message it came from.
 */
function rulesFor(text: string, segments: Segment[]) {
  const vague = findVagueTerms(text).filter((v) => segmentAt(segments, v.start, v.end));
  const signals = detectDecisions(text);
  for (const id of DECISION_IDS) {
    const s = signals[id];
    if (s.status !== "missing" && s.start !== undefined && s.end !== undefined && !segmentAt(segments, s.start, s.end)) {
      signals[id] = { status: "missing" };
    }
  }
  return { vague, signals };
}

/** Tag every located item/decision with the message its quote is in (only when there are replies). */
function tagSources(review: Review, segments: Segment[]): Review {
  if (segments.length < 2) return review;
  const tag = <T extends { start?: number; end?: number; source?: string }>(x: T): T => {
    if (x.source || x.start === undefined || x.end === undefined) return x;
    const seg = segmentAt(segments, x.start, x.end);
    return seg ? { ...x, source: seg.id } : x;
  };
  return {
    ...review,
    items: review.items.map(tag),
    decisions: Object.fromEntries(DECISION_IDS.map((id) => [id, tag(review.decisions[id])])) as Review["decisions"],
    replies: segments.length - 1,
  };
}

export function rulesOnlyReview(
  text: string,
  reason: NonNullable<Review["degradedReason"]>,
  vague: VagueTerm[] = findVagueTerms(text),
  signals: Record<DecisionId, DecisionSignal> = detectDecisions(text),
): Review {
  const decisions = {} as Record<DecisionId, DecisionState>;
  for (const id of DECISION_IDS) {
    const s = signals[id];
    // Keyword matches are evidence of a mention, not of an agreement: Unclear at most.
    decisions[id] =
      s.status !== "missing" && s.quote
        ? { status: "unclear", quote: s.quote, start: s.start, end: s.end, note: NOTE_RULES_ONLY }
        : { status: "missing", note: NOTE_NOT_MENTIONED };
  }
  return {
    items: [],
    decisions,
    vagueTerms: vague,
    questions: buildQuestions(decisions, vague),
    summary: "",
    degraded: true,
    degradedReason: reason,
  };
}

class TimeoutError extends Error {}

/** Rules-only review of a request plus replies (used offline and when the AI step fails). */
export function rulesOnlyConversation(
  request: string,
  replies: string[],
  reason: NonNullable<Review["degradedReason"]>,
): Review {
  const { text, segments } = combine(request, replies);
  const { vague, signals } = rulesFor(text, segments);
  return tagSources(rulesOnlyReview(text, reason, vague, signals), segments);
}

export async function analyze(
  request: string,
  extractor: Extractor | null,
  timeoutMs = LLM_TIMEOUT_MS,
  replies: string[] = [],
): Promise<Review> {
  const { text, segments } = combine(request, replies);
  const { vague, signals } = rulesFor(text, segments);
  if (!extractor) return tagSources(rulesOnlyReview(text, "no_key", vague, signals), segments);

  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const raw = await Promise.race([
      extractor.extract(request, controller.signal, replies),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => {
          controller.abort();
          reject(new TimeoutError());
        }, timeoutMs);
      }),
    ]);
    const { items, decisions, stats } = verifyReview(text, raw, signals, segments);
    return tagSources({
      items,
      decisions,
      vagueTerms: vague,
      questions: buildQuestions(decisions, vague),
      summary: raw.summary,
      degraded: false,
      model: raw.usedModel ?? extractor.model,
      verifier: stats,
    }, segments);
  } catch (e) {
    // Never log the request text; the error class and message are enough.
    console.warn(`[analyze] LLM step failed: ${e instanceof TimeoutError ? "timeout" : (e as Error)?.name}`);
    return tagSources(rulesOnlyReview(text, e instanceof TimeoutError ? "timeout" : "error", vague, signals), segments);
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Scope-creep guard: AI proposal → Zod → verifyScope. Locked points are first
 * re-checked against the conversation (they come from the browser). Any
 * failure or timeout gives the rules-only scope check, which never says In scope.
 */
export async function scopeCheck(input: ScopeInput, extractor: Extractor | null, timeoutMs = LLM_TIMEOUT_MS): Promise<ScopeResult> {
  const locked = { points: verifiedPoints(input.request, input.replies, input.points), open: input.open };
  if (!extractor?.checkScope) return rulesOnlyScope(input.message, locked, "no_key");
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const raw = await Promise.race([
      extractor.checkScope({ points: locked.points, open: locked.open, message: input.message }, controller.signal),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => {
          controller.abort();
          reject(new TimeoutError());
        }, timeoutMs);
      }),
    ]);
    const { asks, stats } = verifyScope(input.message, locked, raw);
    return { asks, stats, degraded: false, model: raw.usedModel ?? extractor.model };
  } catch (e) {
    console.warn(`[scope] LLM step failed: ${e instanceof TimeoutError ? "timeout" : (e as Error)?.name}`);
    return rulesOnlyScope(input.message, locked, e instanceof TimeoutError ? "timeout" : "error");
  } finally {
    clearTimeout(timer);
  }
}
