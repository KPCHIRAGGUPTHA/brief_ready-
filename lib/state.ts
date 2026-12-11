/**
 * Client-side review state: the server's review plus the user's overrides.
 * Derived views (brief, checklist, questions) are recomputed from the
 * effective labels, so relabelling an item immediately updates the brief.
 */
import { buildBrief, buildChecklist, type Brief, type BriefKey } from "./brief";
import { buildQuestions } from "./questions";
import { DECISION_IDS, type DecisionId, type DecisionState, type Item, type Review, type Status } from "./schema";

export interface Overrides {
  itemStatus: Record<string, Status>;
  decisionStatus: Partial<Record<DecisionId, Status>>;
  /** Dismissed vague flags, keyed by "start:end". */
  dismissed: string[];
  brief: Partial<Brief>;
  ticked: Record<string, boolean>;
  /** null = follow the generated questions; array = user-edited list. */
  questions: string[] | null;
}

export const emptyOverrides = (): Overrides => ({
  itemStatus: {},
  decisionStatus: {},
  dismissed: [],
  brief: {},
  ticked: {},
  questions: null,
});

export const vagueKey = (v: { start: number; end: number }) => `${v.start}:${v.end}`;

export type Action =
  | { type: "relabelItem"; id: string; status: Status }
  | { type: "relabelDecision"; id: DecisionId; status: Status }
  | { type: "dismiss"; key: string }
  | { type: "restoreDismissed" }
  | { type: "editBrief"; key: BriefKey; value: string }
  | { type: "resetBrief" }
  | { type: "tick"; id: string; value: boolean }
  | { type: "setQuestions"; questions: string[] | null }
  | { type: "reset" };

export function reducer(o: Overrides, a: Action): Overrides {
  switch (a.type) {
    case "relabelItem":
      return { ...o, itemStatus: { ...o.itemStatus, [a.id]: a.status } };
    case "relabelDecision":
      return { ...o, decisionStatus: { ...o.decisionStatus, [a.id]: a.status } };
    case "dismiss":
      return o.dismissed.includes(a.key) ? o : { ...o, dismissed: [...o.dismissed, a.key] };
    case "restoreDismissed":
      return { ...o, dismissed: [] };
    case "editBrief":
      return { ...o, brief: { ...o.brief, [a.key]: a.value } };
    case "resetBrief":
      return { ...o, brief: {} };
    case "tick":
      return { ...o, ticked: { ...o.ticked, [a.id]: a.value } };
    case "setQuestions":
      return { ...o, questions: a.questions };
    case "reset":
      return emptyOverrides();
  }
}

export interface Derived {
  items: (Item & { userSet: boolean })[];
  decisions: Record<DecisionId, DecisionState & { userSet: boolean }>;
  vague: Review["vagueTerms"];
  brief: Brief;
  generatedBrief: Brief;
  checklist: ReturnType<typeof buildChecklist>;
  questions: string[];
  questionsEdited: boolean;
}

/**
 * Groups vague-term flags with the Unclear row whose quote contains them, so the
 * same words are not listed twice ("clean" as an Unclear item and again as a
 * vague flag). Items are matched before decisions; each flag joins at most one
 * row. Flags inside no Unclear row stay standalone.
 */
export function groupVague(view: Pick<Derived, "items" | "decisions" | "vague">): {
  byRow: Record<string, Review["vagueTerms"]>;
  standalone: Review["vagueTerms"];
} {
  const rows: { key: string; start: number; end: number }[] = [];
  for (const i of view.items) {
    if (i.status === "unclear" && i.start !== undefined && i.end !== undefined) rows.push({ key: `item:${i.id}`, start: i.start, end: i.end });
  }
  for (const id of DECISION_IDS) {
    const d = view.decisions[id];
    if (d.status === "unclear" && d.start !== undefined && d.end !== undefined) rows.push({ key: `decision:${id}`, start: d.start, end: d.end });
  }
  const byRow: Record<string, Review["vagueTerms"]> = {};
  const standalone: Review["vagueTerms"] = [];
  for (const v of view.vague) {
    const row = rows.find((r) => r.start <= v.start && v.end <= r.end);
    if (row) (byRow[row.key] ??= []).push(v);
    else standalone.push(v);
  }
  return { byRow, standalone };
}

export function derive(review: Review, o: Overrides): Derived {
  const items = review.items.map((i) => {
    const s = o.itemStatus[i.id];
    return { ...i, status: s ?? i.status, userSet: !!s && s !== i.status };
  });
  const decisions = Object.fromEntries(
    DECISION_IDS.map((id) => {
      const d = review.decisions[id];
      const s = o.decisionStatus[id];
      return [id, { ...d, status: s ?? d.status, userSet: !!s && s !== d.status }];
    }),
  ) as Derived["decisions"];
  const vague = review.vagueTerms.filter((v) => !o.dismissed.includes(vagueKey(v)));
  const generatedBrief = buildBrief(items, decisions);
  const brief = { ...generatedBrief, ...o.brief };
  const generatedQuestions = buildQuestions(decisions, vague).map((q) => q.text);
  return {
    items,
    decisions,
    vague,
    brief,
    generatedBrief,
    checklist: buildChecklist(items),
    questions: o.questions ?? generatedQuestions,
    questionsEdited: o.questions !== null,
  };
}
