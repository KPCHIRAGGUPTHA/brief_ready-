/** Plain-text / Markdown renderers used by the copy buttons and the .md download. */
import { BRIEF_FIELDS, type Brief, type ChecklistEntry } from "./brief";
import { sourceLabel, type Change } from "./reply";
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

const STATUS_OR_ABSENT = { ...{ confirmed: "Confirmed", unclear: "Unclear", missing: "Missing" }, absent: "Not listed" } as const;

/** One line per change, e.g. Deadline: Unclear “quickly” → Confirmed “15 January” (client reply 1). */
export function changeLine(c: Change): string {
  const side = (s: Change["from"], q?: string) => `${STATUS_OR_ABSENT[s]}${q ? ` “${q}”` : ""}`;
  return `${c.label}: ${side(c.from, c.fromQuote)} → ${side(c.to, c.toQuote)}${c.toSource ? ` (from ${sourceLabel(c.toSource)})` : ""}`;
}

/** "Changes since v1", grouped by the version that made them. */
export function changesMarkdown(versions: { changes: Change[] }[]): string {
  const out: string[] = [];
  versions.forEach((v, i) => {
    if (i === 0) return;
    out.push(`### v${i + 1}`);
    out.push(...(v.changes.length ? v.changes.map((c) => `- ${changeLine(c)}`) : ["- No open point settled by this reply."]));
  });
  return out.join("\n");
}

export function briefMarkdown(brief: Brief, version = 1): string {
  return (version > 1 ? `_Brief v${version}_\n` : "") + BRIEF_FIELDS.map(({ key, label }) => {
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
  /** The reply loop: client replies (oldest first), the version number and the change log. */
  replies?: string[];
  version?: number;
  changes?: string;
}): string {
  const quoted = parts.request
    .split(/\r?\n/)
    .map((l) => `> ${l}`)
    .join("\n");
  return [
    `# Project brief${parts.version && parts.version > 1 ? ` v${parts.version}` : ""} (draft: review before sending)`,
    "",
    `_Generated with BriefReady on ${new Date().toISOString().slice(0, 10)}. Confirmed items are backed by an exact quote from the request; everything else needs the client's answer._`,
    parts.degraded ? "\n_Rules-only review: the AI step was unavailable, so deliverables were not extracted._" : "",
    "",
    "## Original request",
    quoted,
    "",
    ...(parts.replies ?? []).flatMap((r, i) => [
      "",
      `## Client reply ${i + 1}`,
      r.split(/\r?\n/).map((l) => `> ${l}`).join("\n"),
    ]),
    ...(parts.changes ? ["", "## Changes since v1", parts.changes] : []),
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
