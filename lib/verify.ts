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
import { locateInSegments, segmentCaches, type Segment } from "./sources";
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
export const REASON_AGREEMENT_ONLY = "A bare agreement (\"yes\", \"ok\") doesn't state the fact — needs confirmation";
export const REASON_NO_TECHNOLOGY =
  "Says what kind of product or where it runs, but names no technology (for example WordPress, Shopify or React) — needs confirmation";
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

const src = (loc: Located) => ("source" in loc ? { source: (loc as Located & { source: string }).source } : {});

const AGREEMENT = /^(?:yes|yeah|yep|ok|okay|sure|fine|agreed|correct|right|great|perfect|sounds good|that works|no problem|go ahead|confirmed)(?:[\s,.!]+(?:yes|ok|okay|sure|fine|thanks|thank you|great|perfect|sounds good|that works))*[\s,.!]*$/i;

/** True if the quote only agrees ("yes", "ok, sounds good") without stating any fact. */
export function isAgreementOnly(quote: string): boolean {
  return AGREEMENT.test(quote.trim());
}

const weakEvidence = (q: string) => (isVagueOnly(q) ? REASON_VAGUE_ONLY : isAgreementOnly(q) ? REASON_AGREEMENT_ONLY : null);

/**
 * A Confirmed platform must name a technology. "A website and an Android app"
 * or "works on desktop and mobile" say where the product runs, not what it is
 * built with (all 5 false confirmations on held-out set 2 were this). The list
 * is the rules engine's platform lexicon without the device targets
 * android / ios; on the tuning set it separates the labels exactly.
 */
const PLATFORM_TECH =
  /\b(?:wordpress|woocommerce|shopify|wix|squarespace|webflow|framer|react(?:\s+native)?|next\.?js|nextjs|vue(?:\.js)?|nuxt|angular|svelte|laravel|django|flask|fastapi|node(?:\.?js)?|express\.?js|php|python|flutter|swiftui|kotlin|magento|payload(?:\s+cms)?|strapi|firebase|supabase|mongodb|mysql|postgres(?:ql)?|tailwind|bootstrap|elementor|ruby on rails|rails|asp\.net|\.net|java|typescript|javascript|html5?|css3?|mern stack|mern|headless cms|contentful|sanity)\b/i;
export const namesTechnology = (q: string) => PLATFORM_TECH.test(q);
const weakFor = (decision: string | undefined, q: string) =>
  weakEvidence(q) ?? (decision === "platform" && !namesTechnology(q) ? REASON_NO_TECHNOLOGY : null);

export interface VerifyResult {
  items: Item[];
  decisions: Record<DecisionId, DecisionState>;
  /** How many model claims the verifier changed — shown in the UI and README. */
  stats: { downgraded: number };
}

export function verifyReview(
  text: string,
  raw: RawReview,
  ruleSignals?: Record<DecisionId, DecisionSignal>,
  segments?: Segment[],
): VerifyResult {
  const stats = { downgraded: 0 };
  // With client replies, a quote must sit inside ONE message (newest first);
  // without, the whole text is the request.
  const caches = segments && segments.length > 1 ? segmentCaches(text, segments) : null;
  const T = caches ? null : normalise(text);
  const find = (q: string | undefined) =>
    caches ? locateInSegments(text, segments!, q, caches) : locateQuote(text, q, T!);

  const items: Item[] = raw.items.map((r, i) => {
    const loc = find(r.quote);
    const base: Item = {
      id: `item-${i + 1}`,
      kind: r.kind,
      text: r.text,
      status: r.status,
      decision: r.decision && r.decision !== "none" ? r.decision : undefined,
      reason: r.reason || undefined,
    };
    const withQuote = (item: Item): Item =>
      loc ? { ...item, quote: loc.quote, start: loc.start, end: loc.end, ...src(loc) } : item;

    if (r.status === "confirmed") {
      if (!loc) {
        stats.downgraded++;
        return { ...base, status: "unclear", reason: REASON_NOT_FOUND };
      }
      const weak = weakFor(base.decision, loc.quote);
      if (weak) {
        stats.downgraded++;
        return withQuote({ ...base, status: "unclear", reason: weak });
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
    const loc = r ? find(r.quote) : null;
    const note = r?.note || undefined;
    let state: DecisionState;

    if (!r || r.status === "missing") {
      state = { status: "missing", note: note ?? NOTE_NOT_MENTIONED };
    } else if (!loc) {
      if (r.status === "confirmed") stats.downgraded++;
      state = { status: "missing", note: NOTE_NOT_MENTIONED };
    } else if (r.status === "confirmed" && weakFor(id, loc.quote)) {
      stats.downgraded++;
      state = { status: "unclear", quote: loc.quote, start: loc.start, end: loc.end, note: weakFor(id, loc.quote)!, ...src(loc) };
    } else {
      state = { status: r.status, quote: loc.quote, start: loc.start, end: loc.end, note, ...src(loc) };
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
