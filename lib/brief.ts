/**
 * Brief + checklist builders. Fields are filled ONLY from Confirmed items and
 * Confirmed decisions; everything else reads "To be confirmed".
 */
import type { DecisionId, DecisionState, Item } from "./schema";

export const TBC = "To be confirmed";
/** Added to a filled field whose decision is still Unclear, so partial facts don't read as settled. */
export const PARTLY = "(Partly stated: the rest is to be confirmed with the client)";

export const BRIEF_FIELDS = [
  { key: "project", label: "Project" },
  { key: "deliverables", label: "Deliverables" },
  { key: "pages", label: "Pages", decision: "pages" },
  { key: "features", label: "Features", decision: "features" },
  { key: "content_owner", label: "Content owner", decision: "content_owner" },
  { key: "deadline", label: "Deadline", decision: "deadline" },
  { key: "budget", label: "Budget", decision: "budget" },
  { key: "platform", label: "Platform", decision: "platform" },
  { key: "hosting_domain", label: "Hosting & domain", decision: "hosting_domain" },
  { key: "definition_of_done", label: "Definition of done", decision: "definition_of_done" },
  { key: "revisions", label: "Revisions", decision: "revisions" },
] as const satisfies readonly { key: string; label: string; decision?: DecisionId }[];

export type BriefKey = (typeof BRIEF_FIELDS)[number]["key"];
export type Brief = Record<BriefKey, string>;

/**
 * Trimmed, non-empty, de-duplicated ignoring case (keeps the first spelling).
 * A value contained in a longer one ("15 January" vs "15 January launch
 * deadline") is dropped, so a decision quote and the item built on it don't
 * both appear.
 */
const uniq = (xs: string[]) => {
  const seen = new Set<string>();
  const vals: string[] = [];
  for (const x of xs.map((s) => s.trim()).filter(Boolean)) {
    const k = x.toLowerCase();
    if (seen.has(k)) continue;
    seen.add(k);
    vals.push(x);
  }
  const lower = vals.map((v) => v.toLowerCase());
  return vals.filter((_, i) => !lower.some((o, j) => j !== i && o.length > lower[i].length && o.includes(lower[i])));
};
const bullets = (xs: string[]) => (xs.length > 1 ? xs.map((x) => `• ${x}`).join("\n") : xs[0] ?? "");

export function buildBrief(items: Item[], decisions: Record<DecisionId, DecisionState>): Brief {
  const confirmed = items.filter((i) => i.status === "confirmed");
  const deliverables = uniq(confirmed.filter((i) => i.kind === "deliverable").map((i) => i.text));
  const features = uniq(confirmed.filter((i) => i.kind === "feature").map((i) => i.text));

  const forDecision = (id: DecisionId, extra: string[] = []): string => {
    const d = decisions[id];
    const linked = confirmed.filter((i) => i.decision === id && i.kind !== "feature" && i.kind !== "deliverable");
    const vals = uniq([
      ...(d?.status === "confirmed" && d.quote ? [d.quote] : []),
      ...linked.map((i) => i.text),
      ...extra,
    ]);
    return vals.length ? withPartly(bullets(vals), id) : TBC;
  };
  const withPartly = (v: string, id: DecisionId) => (decisions[id]?.status === "unclear" ? `${v}\n${PARTLY}` : v);

  return {
    project: deliverables[0] ?? TBC,
    deliverables: deliverables.length ? bullets(deliverables) : TBC,
    pages: forDecision("pages"),
    features: features.length ? withPartly(bullets(features), "features") : forDecision("features"),
    content_owner: forDecision("content_owner"),
    deadline: forDecision("deadline"),
    budget: forDecision("budget"),
    platform: forDecision("platform"),
    hosting_domain: forDecision("hosting_domain"),
    definition_of_done: forDecision("definition_of_done"),
    revisions: forDecision("revisions"),
  };
}

export interface ChecklistEntry {
  id: string;
  text: string;
}

export function buildChecklist(items: Item[]): ChecklistEntry[] {
  const seen = new Set<string>();
  return items
    .filter((i) => i.status === "confirmed" && (i.kind === "deliverable" || i.kind === "feature"))
    .filter((i) => {
      const k = i.text.trim().toLowerCase();
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    })
    .map((i) => ({ id: i.id, text: i.text }));
}
