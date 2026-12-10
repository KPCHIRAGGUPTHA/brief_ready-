/**
 * Quote verifier: the code that keeps the "never present an assumption as a
 * fact" rule. The LLM may *propose* items and quotes; only this module decides
 * what the review is allowed to call Confirmed.
 *
 *  - Confirmed item whose quote is not in the request  → Unclear
 *  - Unclear item without a valid quote                 → Missing
 *  - Decision without a verified quote                  → Missing
 *  - Confirmed item/decision backed only by vague words → Unclear
 *
 * Matching is done on a normalised copy of both texts (Unicode NFKC, curly →
 * straight quotes, dashes, collapsed whitespace, lower case) with an index map
 * back to the original, so every verified quote gets exact start/end offsets
 * in the text the user pasted.
 */
import { findVagueTerms, type DecisionSignal } from "./rules";
import {
  DECISION_IDS,
  type DecisionId,
  type DecisionState,
  type Item,
  type RawReview,
} from "./schema";

export const REASON_NOT_FOUND = "Quote not found in request — needs confirmation";
export const REASON_VAGUE_ONLY = "Supported only by vague wording — needs confirmation";
export const REASON_NO_QUOTE = "No supporting quote in the request";
export const NOTE_NOT_MENTIONED = "Not mentioned in the request";
export const NOTE_RULES_HINT = "Keyword rules found a possible mention — check it with the client";

const CHAR_MAP: Record<string, string> = {
  "‘": "'", "’": "'", "‚": "'", "‛": "'", "′": "'", "`": "'",
  "“": '"', "”": '"', "„": '"', "‟": '"', "″": '"',
  "‐": "-", "‑": "-", "‒": "-", "–": "-", "—": "-", "−": "-",
  " ": " ",
};

export interface Normalised {
  norm: string;
  /** For each char of `norm`, the start/end code-unit offsets in the original. */
  startMap: number[];
  endMap: number[];
}

export function normalise(input: string): Normalised {
  let norm = "";
  const startMap: number[] = [];
  const endMap: number[] = [];
  let i = 0;
  let lastWasSpace = true; // drops leading whitespace
  for (const ch of input) {
    const start = i;
    const end = i + ch.length;
    i = end;
    let out = (CHAR_MAP[ch] ?? ch).normalize("NFKC").toLowerCase();
    if (/^\s+$/.test(out)) {
      if (lastWasSpace) continue;
      out = " ";
      lastWasSpace = true;
    } else {
      lastWasSpace = false;
    }
    // One map entry per UTF-16 code unit, so indexes line up with String#indexOf.
    norm += out;
    for (let k = 0; k < out.length; k++) {
      startMap.push(start);
      endMap.push(end);
    }
  }
  // Drop one trailing space.
  if (norm.endsWith(" ")) {
    norm = norm.slice(0, -1);
    startMap.pop();
    endMap.pop();
  }
  return { norm, startMap, endMap };
}

/** Strip wrapping quote marks, ellipses and trailing punctuation an LLM may add. */
function cleanQuote(q: string): string {
  return q
    .trim()
    .replace(/^["'‘’“”]+|["'‘’“”]+$/g, "")
    .replace(/^(?:\.\.\.|…)\s*|\s*(?:\.\.\.|…)$/g, "")
    .trim();
}

export interface Located {
  start: number;
  end: number;
  /** The exact slice of the original request. */
  quote: string;
}

/**
 * Find `quote` in `text` after normalisation. Returns exact offsets in the
 * original text, or null if the quote is not a verbatim substring.
 * `cache` lets callers reuse the normalised request across many quotes.
 */
export function locateQuote(text: string, quote: string | undefined, cache?: Normalised): Located | null {
  if (!quote) return null;
  const T = cache ?? normalise(text);
  const candidates = [cleanQuote(quote)];
  const noPunct = candidates[0].replace(/[.,;:!?]+$/, "");
  if (noPunct !== candidates[0]) candidates.push(noPunct);
  for (const c of candidates) {
    const q = normalise(c).norm;
    if (q.replace(/[^\p{L}\p{N}]/gu, "").length < 2) continue; // too short to be evidence
    const idx = T.norm.indexOf(q);
    if (idx === -1) continue;
    const start = T.startMap[idx];
    const end = T.endMap[idx + q.length - 1];
    return { start, end, quote: text.slice(start, end) };
  }
  return null;
}

const STOP_WORDS = new Set(
  ("a an the and or but to be is are was it its this that these those very really more most " +
    "should must will would could can we i you they our my your their need needs want wants " +
    "make made look looks feel feels with of for in on at as by so also just quite please " +
    "something some any all have has had do does design designed overall").split(" "),
);

/** True if the quote carries no information beyond rule-flagged vague terms. */
export function isVagueOnly(quote: string): boolean {
  let rest = quote;
  const vague = findVagueTerms(quote);
  if (!vague.length) return false;
  for (const v of [...vague].reverse()) rest = rest.slice(0, v.start) + " " + rest.slice(v.end);
  const words = rest.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
  return words.every((w) => STOP_WORDS.has(w));
}

export interface VerifyResult {
  items: Item[];
  decisions: Record<DecisionId, DecisionState>;
  /** How many model claims the verifier changed — shown in the UI and README. */
  stats: { downgraded: number; dropped: number };
}

export function verifyReview(
  text: string,
  raw: RawReview,
  ruleSignals?: Record<DecisionId, DecisionSignal>,
): VerifyResult {
  const T = normalise(text);
  const stats = { downgraded: 0, dropped: 0 };

  const items: Item[] = raw.items.map((r, i) => {
    const loc = locateQuote(text, r.quote, T);
    const base: Item = {
      id: `item-${i + 1}`,
      kind: r.kind,
      text: r.text,
      status: r.status,
      decision: r.decision && r.decision !== "none" ? r.decision : undefined,
      reason: r.reason || undefined,
    };
    const withQuote = (item: Item): Item =>
      loc ? { ...item, quote: loc.quote, start: loc.start, end: loc.end } : item;

    if (r.status === "confirmed") {
      if (!loc) {
        stats.downgraded++;
        return { ...base, status: "unclear", reason: REASON_NOT_FOUND };
      }
      if (isVagueOnly(loc.quote)) {
        stats.downgraded++;
        return withQuote({ ...base, status: "unclear", reason: REASON_VAGUE_ONLY });
      }
      return withQuote(base);
    }
    if (r.status === "unclear") {
      if (!loc) {
        stats.downgraded++;
        return { ...base, status: "missing", reason: REASON_NO_QUOTE };
      }
      return withQuote(base);
    }
    // Missing items never carry a quote.
    return { ...base, status: "missing" };
  });

  const decisions = {} as Record<DecisionId, DecisionState>;
  for (const id of DECISION_IDS) {
    const r = raw.decisions.find((d) => d.id === id);
    const loc = r ? locateQuote(text, r.quote, T) : null;
    const note = r?.note || undefined;
    let state: DecisionState;

    if (!r || r.status === "missing") {
      state = { status: "missing", note: note ?? NOTE_NOT_MENTIONED };
    } else if (!loc) {
      if (r.status === "confirmed") stats.downgraded++;
      state = { status: "missing", note: NOTE_NOT_MENTIONED };
    } else if (r.status === "confirmed" && isVagueOnly(loc.quote)) {
      stats.downgraded++;
      state = { status: "unclear", quote: loc.quote, start: loc.start, end: loc.end, note: REASON_VAGUE_ONLY };
    } else {
      state = { status: r.status, quote: loc.quote, start: loc.start, end: loc.end, note };
    }

    // The deterministic rules can still surface a mention the model missed,
    // but only as Unclear — never as Confirmed.
    const sig = ruleSignals?.[id];
    if (state.status === "missing" && sig && sig.status !== "missing" && sig.quote) {
      state = { status: "unclear", quote: sig.quote, start: sig.start, end: sig.end, note: NOTE_RULES_HINT };
    }
    decisions[id] = state;
  }

  return { items, decisions, stats };
}
