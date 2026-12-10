import type { DecisionId } from "../lib/schema";

/** Audit columns (Round 1, Appendix A). Budget was not audited: Freelancer.com keeps it in a separate field. */
export const AUDIT_COLUMNS: Record<string, DecisionId> = {
  Pages: "pages",
  Features: "features",
  "Content owner": "content_owner",
  Deadline: "deadline",
  Platform: "platform",
  "Hosting/domain": "hosting_domain",
  "Definition of done": "definition_of_done",
  Revisions: "revisions",
};

export type AuditMark = "Y" | "P" | "N";
export interface AuditRow {
  n: number;
  title: string;
  url: string;
  marks: Partial<Record<DecisionId, AuditMark>>;
  vagueTerms: string[];
}

export function readAudit(csv: string): AuditRow[] {
  const [header, ...lines] = csv.trim().split(/\r?\n/);
  const cols = header.split(",");
  return lines.map((line) => {
    const cells = line.split(",");
    const get = (c: string) => cells[cols.indexOf(c)]?.trim() ?? "";
    const marks: AuditRow["marks"] = {};
    for (const [col, id] of Object.entries(AUDIT_COLUMNS)) marks[id] = get(col) as AuditMark;
    return {
      n: Number(get("#")),
      title: get("Request"),
      url: get("URL"),
      marks,
      vagueTerms: get("Vague terms").split(";").map((s) => s.trim()).filter(Boolean),
    };
  });
}
