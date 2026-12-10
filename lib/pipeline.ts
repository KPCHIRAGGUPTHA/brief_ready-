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
import { NOTE_NOT_MENTIONED, verifyReview } from "./verify";

export const LLM_TIMEOUT_MS = 15_000;
export const NOTE_RULES_ONLY = "Found by keyword rules (AI step unavailable) — confirm with the client";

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

export async function analyze(
  text: string,
  extractor: Extractor | null,
  timeoutMs = LLM_TIMEOUT_MS,
): Promise<Review> {
  const vague = findVagueTerms(text);
  const signals = detectDecisions(text);
  if (!extractor) return rulesOnlyReview(text, "no_key", vague, signals);

  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const raw = await Promise.race([
      extractor.extract(text, controller.signal),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => {
          controller.abort();
          reject(new TimeoutError());
        }, timeoutMs);
      }),
    ]);
    const { items, decisions, stats } = verifyReview(text, raw, signals);
    return {
      items,
      decisions,
      vagueTerms: vague,
      questions: buildQuestions(decisions, vague),
      summary: raw.summary,
      degraded: false,
      model: raw.usedModel ?? extractor.model,
      verifier: stats,
    };
  } catch (e) {
    // Never log the request text; the error class and message are enough.
    console.warn(`[analyze] LLM step failed: ${e instanceof TimeoutError ? "timeout" : (e as Error)?.name}`);
    return rulesOnlyReview(text, e instanceof TimeoutError ? "timeout" : "error", vague, signals);
  } finally {
    clearTimeout(timer);
  }
}
