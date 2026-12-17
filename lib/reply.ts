/**
 * Versions in the reply loop (pure, no React).
 *
 * v(n+1) = v(n) plus what the client's replies settle. The request has not
 * changed, so its reading is kept: a decision or item only changes when the
 * new analysis cites a *reply* for it. This keeps re-analysis noise out of the
 * diff, so "What changed" lists what the client actually answered.
 */
import { BRIEF_FIELDS, type BriefKey } from "./brief";
import { buildQuestions } from "./questions";
import { DECISION_IDS, DECISION_LABELS, type DecisionId, type DecisionState, type Item, type Review, type Status } from "./schema";
import { emptyOverrides, type Overrides } from "./state";

export interface Change {
  /** "decision:<id>" or "item:<id>" (the id in the new version). */
  key: string;
  label: string;
  from: Status | "absent";
  to: Status | "absent";
  fromQuote?: string;
  toQuote?: string;
  toSource?: string;
}

const fromReply = (x: { source?: string }) => !!x.source && x.source !== "request";

const tokens = (s: string) =>
  new Set((s.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []).filter((w) => w.length > 2));

/** Share of the smaller token set found in the other (0–1). */
export function overlap(a: string, b: string): number {
  const A = tokens(a);
  const B = tokens(b);
  if (!A.size || !B.size) return 0;
  let n = 0;
  for (const w of A) if (B.has(w)) n++;
  return n / Math.min(A.size, B.size);
}

const sameThing = (a: Item, b: Item) => (a.decision && a.decision === b.decision) || overlap(a.text, b.text) >= 0.6;

export function mergeVersion(prev: Review, next: Review): Review {
  // A rules-only v1 read the request weakly; a real AI read replaces it outright.
  if (prev.degraded && !next.degraded) return next;

  const decisions = {} as Record<DecisionId, DecisionState>;
  for (const id of DECISION_IDS) {
    const n = next.decisions[id];
    const p = prev.decisions[id];
    // A rules-only reading of a reply never overrides a verified Confirmed point.
    const take = fromReply(n) && !(next.degraded && p.status === "confirmed");
    decisions[id] = take ? n : p;
  }

  const v = next.replies ?? 0;
  const replyItems = next.items.filter(fromReply).map((i) => ({ ...i, id: `r${v}-${i.id}` }));
  const items = [...prev.items.filter((p) => !replyItems.some((r) => sameThing(p, r))), ...replyItems];

  return {
    ...next,
    items,
    decisions,
    questions: buildQuestions(decisions, next.vagueTerms),
    summary: next.summary || prev.summary,
  };
}

export function diffReviews(
  prev: { items: Item[]; decisions: Record<DecisionId, DecisionState> },
  next: Review,
): Change[] {
  const out: Change[] = [];
  for (const id of DECISION_IDS) {
    const p = prev.decisions[id];
    const n = next.decisions[id];
    const quoteChanged = n.status === "confirmed" && p.status === "confirmed" && (p.quote ?? "") !== (n.quote ?? "");
    if (p.status !== n.status || quoteChanged) {
      out.push({
        key: `decision:${id}`,
        label: DECISION_LABELS[id],
        from: p.status,
        to: n.status,
        fromQuote: p.quote,
        toQuote: n.quote,
        toSource: n.source,
      });
    }
  }
  // Items: only what the decisions above don't already say, and only real status changes.
  const decided = new Set(out.map((c) => c.key.slice("decision:".length)));
  for (const n of next.items.filter(fromReply)) {
    if (n.decision && decided.has(n.decision)) continue;
    const p = prev.items.find((x) => sameThing(x, n));
    if (p && p.status === n.status) continue;
    out.push({
      key: `item:${n.id}`,
      label: n.text,
      from: p?.status ?? "absent",
      to: n.status,
      fromQuote: p?.quote,
      toQuote: n.quote,
      toSource: n.source,
    });
  }
  return out;
}

/**
 * The user's edits from the previous version carry over, except where the
 * client's reply changed that point: then the new answer wins and the edit is
 * reported in `replaced` so the UI can say so.
 */
export function carryOverrides(
  prev: Overrides,
  merged: Review,
  changes: Change[],
): { overrides: Overrides; replaced: string[] } {
  const changedDecisions = new Set(changes.filter((c) => c.key.startsWith("decision:")).map((c) => c.key.slice(9)));
  const itemIds = new Set(merged.items.map((i) => i.id));
  const o = emptyOverrides();
  o.dismissed = [...prev.dismissed];
  o.ticked = { ...prev.ticked };
  for (const [id, s] of Object.entries(prev.itemStatus)) if (itemIds.has(id)) o.itemStatus[id] = s;
  for (const id of DECISION_IDS) {
    const s = prev.decisionStatus[id];
    if (s && !changedDecisions.has(id)) o.decisionStatus[id] = s;
  }
  const replaced: string[] = [];
  const itemsChanged = changes.some((c) => c.key.startsWith("item:"));
  for (const f of BRIEF_FIELDS) {
    const val = prev.brief[f.key as BriefKey];
    if (val === undefined) continue;
    const touched = "decision" in f ? changedDecisions.has(f.decision) : itemsChanged;
    if (touched) replaced.push(f.label);
    else o.brief[f.key as BriefKey] = val;
  }
  // Questions are regenerated: answered ones drop off.
  o.questions = null;
  return { overrides: o, replaced };
}

export const sourceLabel = (source?: string) =>
  !source || source === "request" ? "the request" : `client reply ${source.replace("reply-", "")}`;
