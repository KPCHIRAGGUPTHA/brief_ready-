/**
 * Client questions, ordered by delivery risk:
 *   deadline > scope (pages, features) > content owner > definition of done
 *   > budget > platform/hosting > revisions > vague wording.
 *
 * At least one question per missing or unclear decision, 5–8 in total.
 * To stay within 8, platform + hosting share one question, and revisions are
 * asked together with the definition of done. Vague-term questions fill any
 * remaining slots. Deterministic and pure: runs on the server and again in the
 * browser when the user relabels items.
 */
import type { DecisionId, DecisionState, Question, VagueCategory, VagueTerm } from "./schema";

export const MAX_QUESTIONS = 8;
export const MIN_QUESTIONS = 5;

type Decisions = Record<DecisionId, DecisionState>;
const open = (d?: DecisionState) => !!d && d.status !== "confirmed";
const said = (d?: DecisionState) => (d?.status === "unclear" && d.quote ? d.quote : null);
const q = (text: string, priority: 1 | 2 | 3, relatesTo: string): Question => ({ text, priority, relatesTo });

function shortQuote(s: string, max = 60) {
  const one = s.replace(/\s+/g, " ").trim();
  return one.length > max ? one.slice(0, max - 1).trimEnd() + "…" : one;
}

export function buildQuestions(decisions: Decisions, vagueTerms: VagueTerm[] = []): Question[] {
  const out: Question[] = [];
  const d = decisions;
  const timeTerm = vagueTerms.find((v) => v.category === "time");

  // 1. Deadline
  if (open(d.deadline)) {
    const s = said(d.deadline) ?? timeTerm?.term;
    out.push(
      q(
        s
          ? `You mentioned "${shortQuote(s)}". What date does the site need to be live, and is that date fixed?`
          : "What date does the site need to be live, and is that date fixed?",
        1,
        "deadline",
      ),
    );
  }
  // 2. Scope
  if (open(d.pages)) {
    const s = said(d.pages);
    out.push(
      q(
        s
          ? `You mentioned "${shortQuote(s)}". Could you list every page or screen you need?`
          : "Which pages or screens do you need (for example Home, About, Services, Contact)?",
        1,
        "pages",
      ),
    );
  }
  if (open(d.features)) {
    const s = said(d.features);
    out.push(
      q(
        s
          ? `You mentioned "${shortQuote(s)}". Which features must be ready at launch, and which can wait?`
          : "Which features must the site have at launch, and which can wait for later?",
        1,
        "features",
      ),
    );
  }
  // 3. Content owner
  if (open(d.content_owner)) {
    const s = said(d.content_owner);
    out.push(
      q(
        s
          ? `You mentioned "${shortQuote(s)}". Who exactly will provide the text, images and logo, and by when?`
          : "Who will provide the text, images and logo, and by when?",
        1,
        "content_owner",
      ),
    );
  }
  // 4. Definition of done (+ revisions)
  const dod = open(d.definition_of_done);
  const rev = open(d.revisions);
  if (dod && rev) {
    out.push(
      q(
        "How will we agree the work is finished (for example: which pages are live and which features are tested), and how many rounds of revisions should be included?",
        2,
        "definition_of_done",
      ),
    );
  } else if (dod) {
    const s = said(d.definition_of_done);
    out.push(
      q(
        s
          ? `You mentioned "${shortQuote(s)}". How will we agree the work is finished? For example: which pages are live, which features are tested, and on which devices.`
          : "How will we agree the work is finished? For example: which pages are live, which features are tested, and on which devices.",
        2,
        "definition_of_done",
      ),
    );
  }
  // 5. Budget
  if (open(d.budget)) {
    const s = said(d.budget);
    out.push(
      q(
        s
          ? `You mentioned "${shortQuote(s)}". Is that a fixed budget, and what does it need to cover?`
          : "What budget have you set aside for this project?",
        2,
        "budget",
      ),
    );
  }
  // 6. Platform / hosting
  const pf = open(d.platform);
  const ho = open(d.hosting_domain);
  if (pf && ho) {
    out.push(
      q(
        "Do you have a preferred platform (for example WordPress, Shopify or a custom build), and do you already have hosting and a domain name?",
        3,
        "platform",
      ),
    );
  } else if (pf) {
    const s = said(d.platform);
    out.push(
      q(
        s
          ? `You mentioned "${shortQuote(s)}". Is that the platform you want, or should I recommend one?`
          : "Do you have a preferred platform or technology, or should I recommend one?",
        3,
        "platform",
      ),
    );
  } else if (ho) {
    out.push(q("Do you already have hosting and a domain name, or should I arrange them?", 3, "hosting_domain"));
  }
  // 7. Revisions (only if not already asked with the definition of done)
  if (rev && !dod) {
    out.push(q("How many rounds of revisions would you like included?", 3, "revisions"));
  }

  // 8. Vague wording, grouped by category, to fill remaining slots.
  // Skip a vague term that an earlier question already quotes (avoids asking twice).
  const asked = out.map((x) => x.text.toLowerCase()).join("\n");
  const byCat = new Map<VagueCategory, string[]>();
  for (const v of vagueTerms) {
    if (v.category === "time" && out.some((x) => x.relatesTo === "deadline")) continue;
    if (asked.includes(`"${v.term.toLowerCase()}"`)) continue;
    const list = byCat.get(v.category) ?? [];
    // Quote the client's own spelling ("ASAP", not "asap"); de-duplicate ignoring case.
    const t = v.term;
    if (!list.some((x) => x.toLowerCase() === t.toLowerCase())) list.push(t);
    byCat.set(v.category, list);
  }
  const list = (terms: string[]) => terms.slice(0, 3).map((t) => `"${t}"`).join(", ");
  const vagueQs: Question[] = [];
  const subj = byCat.get("subjective");
  if (subj) vagueQs.push(q(`When you say ${list(subj)}, could you share two or three websites whose style you like?`, 2, "vague:subjective"));
  const amb = byCat.get("ambiguous");
  if (amb) vagueQs.push(q(`What would ${list(amb)} mean in measurable terms (for example a load time, a number of items, or a test it must pass)?`, 2, "vague:ambiguous"));
  const loop = byCat.get("loophole");
  if (loop) vagueQs.push(q(`You wrote ${list(loop)}. Could you list everything that should be included?`, 2, "vague:loophole"));
  const sup = byCat.get("superlative");
  if (sup) vagueQs.push(q(`What would make the result ${list(sup)} for you? Is there a measurable goal?`, 3, "vague:superlative"));
  const time = byCat.get("time");
  if (time) vagueQs.push(q(`You mentioned ${list(time)}. What date do you need it by?`, 1, "vague:time"));

  for (const vq of vagueQs) {
    if (out.length >= MAX_QUESTIONS) break;
    out.push(vq);
  }
  return out.slice(0, MAX_QUESTIONS);
}
