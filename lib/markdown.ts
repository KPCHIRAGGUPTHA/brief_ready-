/** Plain-text / Markdown renderers used by the copy buttons and the .md download. */
import { BRIEF_FIELDS, type Brief, type ChecklistEntry } from "./brief";
import { DECISION_IDS, DECISION_LABELS, type DecisionId, type DecisionState, type Item, type VagueTerm } from "./schema";

const STATUS_LABEL = { confirmed: "Confirmed", unclear: "Unclear", missing: "Missing" } as const;

export function reviewMarkdown(
  items: Item[],
  decisions: Record<DecisionId, DecisionState>,
  vagueTerms: VagueTerm[],
): string {
  const lines: string[] = [];
  for (const status of ["confirmed", "unclear", "missing"] as const) {
    const its = items.filter((i) => i.status === status);
    const ds = DECISION_IDS.filter((id) => decisions[id].status === status);
    const vs = status === "unclear" ? vagueTerms : [];
    if (!its.length && !ds.length && !vs.length) continue;
    lines.push(`### ${STATUS_LABEL[status]}`);
    for (const i of its) {
      lines.push(`- ${i.text}${i.quote ? ` — “${i.quote}”` : ""}${i.reason && status !== "confirmed" ? ` (${i.reason})` : ""}`);
    }
    for (const id of ds) {
      const d = decisions[id];
      lines.push(`- **${DECISION_LABELS[id]}**${d.quote ? ` — “${d.quote}”` : ""}${d.note ? ` (${d.note})` : ""}`);
    }
    for (const v of vs) lines.push(`- Vague wording “${v.term}” (${v.category}): ${v.reason}`);
    lines.push("");
  }
  return lines.join("\n").trim();
}

export function briefMarkdown(brief: Brief): string {
  return BRIEF_FIELDS.map(({ key, label }) => {
    const v = brief[key].trim();
    return v.includes("\n") ? `**${label}:**\n${v}` : `**${label}:** ${v}`;
  }).join("\n");
}

export function checklistMarkdown(entries: ChecklistEntry[], ticked: Record<string, boolean>): string {
  if (!entries.length) return "_No confirmed deliverables yet._";
  return entries.map((e) => `- [${ticked[e.id] ? "x" : " "}] ${e.text}`).join("\n");
}

export function questionsMarkdown(questions: string[]): string {
  return questions
    .map((q) => q.trim())
    .filter(Boolean)
    .map((q, i) => `${i + 1}. ${q}`)
    .join("\n");
}

export function fullMarkdown(parts: {
  request: string;
  review: string;
  brief: string;
  checklist: string;
  questions: string;
  degraded: boolean;
}): string {
  const quoted = parts.request
    .split(/\r?\n/)
    .map((l) => `> ${l}`)
    .join("\n");
  return [
    "# Project brief (draft: review before sending)",
    "",
    `_Generated with BriefReady on ${new Date().toISOString().slice(0, 10)}. Confirmed items are backed by an exact quote from the request; everything else needs the client's answer._`,
    parts.degraded ? "\n_Rules-only review: the AI step was unavailable, so deliverables were not extracted._" : "",
    "",
    "## Original request",
    quoted,
    "",
    "## Review",
    parts.review,
    "",
    "## Brief",
    parts.brief,
    "",
    "## Deliverables checklist",
    parts.checklist,
    "",
    "## Questions for the client",
    parts.questions,
    "",
  ].join("\n");
}
