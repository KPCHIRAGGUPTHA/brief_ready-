/**
 * Deterministic rule engine (no AI).
 *
 * 1. Vague-term detection using a lexicon grouped by ISO/IEC/IEEE 29148
 *    requirement-smell categories (Femmer et al., "Rapid quality assurance
 *    with Requirements Smells").
 * 2. Keyword detection for the nine builder decisions. This keeps the
 *    rules-only (degraded) review useful when the LLM is unavailable, and is
 *    what `npm run eval` measures against the manual 20-request audit.
 *
 * Every span returned here is an exact slice of the input text, so it can be
 * highlighted without any trust in model output.
 */
import {
  DECISION_IDS,
  type DecisionId,
  type VagueCategory,
  type VagueTerm,
} from "./schema";

// ---------------------------------------------------------------------------
// Vague-term lexicon
// ---------------------------------------------------------------------------

export const LEXICON: Record<VagueCategory, string[]> = {
  subjective: [
    "modern", "clean", "cleanly", "professional", "professionally",
    "user-friendly", "customer-friendly", "attractive", "sleek", "beautiful",
    "nice", "polished", "intuitive", "engaging", "seamless", "seamlessly",
    "inviting", "trustworthy", "thrilling", "futuristic", "thoughtful",
    "well-organized", "well-designed", "eye-catching", "stunning", "elegant",
    "premium", "creative", "unique", "cool", "appealing", "smooth",
    "visually appealing", "good looking", "look good", "pleasing", "fresh",
    "classy", "vibrant", "catchy", "impressive",
  ],
  ambiguous: [
    "simple", "basic", "fast", "quick", "lightweight", "secure", "responsive",
    "scalable", "robust", "easy", "easily", "easy to use", "easy to navigate",
    "easy to manage", "simple to navigate", "functional", "fully functional",
    "comprehensive", "complete", "advanced", "strong", "efficient",
    "flexible", "high quality", "optimized", "optimised", "mobile-friendly",
    "SEO-friendly", "dynamic", "interactive", "minimal", "minimalist",
    "proper", "properly", "reliable", "high performance", "performant",
    "smart", "powerful", "standard",
  ],
  time: [
    "ASAP", "as soon as possible", "quickly", "soon", "urgent", "urgently",
    "at the earliest", "immediately", "right away", "shortly",
    "in a few days", "quick turnaround", "fast turnaround", "short time",
    "short timeframe", "tight deadline",
  ],
  loophole: [
    "etc.", "etc", "and more", "and so on", "as needed", "as required",
    "if possible", "something like", "similar to", "and similar",
    "and other features", "any other", "whatever", "TBD", "and others",
    "where necessary", "if needed", "or similar", "among others",
  ],
  superlative: [
    "best", "perfect", "world-class", "top-notch", "state-of-the-art",
    "cutting-edge", "amazing", "awesome", "outstanding", "ultimate",
    "flawless", "top quality", "excellent", "exceptional", "best-in-class",
  ],
};

const REASONS: Record<VagueCategory, (t: string) => string> = {
  subjective: (t) =>
    `"${t}" is a matter of taste. Ask for reference sites or concrete style rules.`,
  ambiguous: (t) =>
    `"${t}" has no measurable target. Ask for a number, a limit or an acceptance test.`,
  time: (t) => `"${t}" is not a date. Ask for a calendar deadline.`,
  loophole: (t) =>
    `"${t}" leaves the scope open-ended. Ask for the complete list.`,
  superlative: (t) =>
    `"${t}" cannot be verified. Ask what success looks like in measurable terms.`,
};

function escapeRe(s: string) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** Phrase → regex where spaces and hyphens are interchangeable. */
function phraseRegex(phrase: string): RegExp {
  const body = phrase
    .split(/[\s-]+/)
    .map(escapeRe)
    .join("[\\s-]+");
  // Custom word boundaries so hyphenated compounds stay whole and "etc." works.
  return new RegExp(`(?<![\\w-])${body}(?![\\w-])`, "gi");
}

const COMPILED: { phrase: string; category: VagueCategory; re: RegExp }[] =
  (Object.keys(LEXICON) as VagueCategory[])
    .flatMap((category) =>
      LEXICON[category].map((phrase) => ({ phrase, category, re: phraseRegex(phrase) })),
    )
    // Multi-word / longer phrases first so "easy to use" wins over "easy".
    .sort((a, b) => b.phrase.length - a.phrase.length);

/** "Hostiko-style", "Airbnb-like" */
const STYLE_OF = /(?<![\w-])[A-Za-z0-9.]+-(?:style|like|inspired)(?![\w-])/g;
/** "like Amazon", "like etsy.com" — but not "I would like a…" */
const LIKE_SITE =
  /(?<!(?:would|'d|I|we|you|they|We|You|They|also|really|just)\s)(?<![\w-])like\s+(?:[A-Z][\w]+(?:\.[a-z]{2,})?|[\w-]+\.(?:com|io|in|co|net|org|app))(?![\w-])/g;
/** Breakpoints given → "responsive" is specified, not vague. */
const BREAKPOINTS = /\b\d{3,4}\s?px\b|breakpoints?|mobile,?\s+tablet|tablet\s+and\s+desktop/i;

type Span = { start: number; end: number };
const overlaps = (a: Span, spans: Span[]) =>
  spans.some((s) => a.start < s.end && s.start < a.end);

export function findVagueTerms(text: string): VagueTerm[] {
  const found: VagueTerm[] = [];
  const claim = (term: string, category: VagueCategory, start: number) => {
    const span = { start, end: start + term.length };
    if (overlaps(span, found)) return;
    found.push({ term, category, ...span, reason: REASONS[category](term) });
  };

  const hasBreakpoints = BREAKPOINTS.test(text);
  for (const { phrase, category, re } of COMPILED) {
    if (phrase === "responsive" && hasBreakpoints) continue;
    re.lastIndex = 0;
    for (const m of text.matchAll(re)) claim(m[0], category, m.index!);
  }
  for (const m of text.matchAll(STYLE_OF)) claim(m[0], "loophole", m.index!);
  for (const m of text.matchAll(LIKE_SITE)) claim(m[0], "loophole", m.index!);

  return found.sort((a, b) => a.start - b.start);
}

// ---------------------------------------------------------------------------
// Decision detection
// ---------------------------------------------------------------------------

export type SignalStatus = "stated" | "partial" | "missing";
export interface DecisionSignal {
  status: SignalStatus;
  quote?: string;
  start?: number;
  end?: number;
}

type Rule = { re: RegExp; status: Exclude<SignalStatus, "missing">; minHits?: number };

const NUM = "(?:\\d+|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|single|a)";
const MONTH =
  "(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)";

const DECISION_RULES: Record<DecisionId, Rule[]> = {
  pages: [
    { re: new RegExp(`\\b${NUM}[\\s-]+(?:pages?|screens?)\\b`, "gi"), status: "stated" },
    { re: /\b(?:pages?|screens?)\s*(?:needed|required|include|:)/gi, status: "stated" },
    {
      re: /\b(?:home|about(?:\s+us)?|contact(?:\s+us)?|services?|blog|faq|pricing|portfolio|gallery|shop|products?|checkout|cart|login|sign[\s-]?up|dashboard|landing|team|menu|booking|careers?|testimonials?)\s+(?:pages?|screens?)\b/gi,
      status: "stated",
      minHits: 2,
    },
    { re: /\b(?:landing page|one[\s-]page(?:r)?|single[\s-]page)\b/gi, status: "partial" },
  ],
  features: [
    {
      re: /\b(?:log[\s-]?in|sign[\s-]?up|registration|user accounts?|payments?|payment gateway|checkout|shopping cart|cart|booking|appointments?|search|filters?|contact form|forms?|blog|cms|admin(?:\s+(?:panel|dashboard))?|dashboard|chat|messaging|notifications?|gallery|maps?|reviews?|ratings?|subscriptions?|newsletter|uploads?|api|integrations?|analytics|seo|multilingual|inventory|listings?|donations?|e-?commerce|online store|wishlist|order tracking|invoices?|reports?|calendar|crm|live chat|whatsapp|social media|email|testimonials?|portfolio|catalog(?:ue)?)\b/gi,
      status: "stated",
      minHits: 2,
    },
    {
      re: /\b(?:feature|features|functionality|functionalities|module|modules|contact form|contact options|order management|product (?:browsing|catalog(?:ue)?|gallery|pages?|specifications)|user accounts?|booking|payments?|donations?|listings?|search)\b/gi,
      status: "partial",
    },
    {
      re: /\b(?:should|must|needs? to|will)\s+(?:include|allow|provide|support|let|enable|offer)\b/gi,
      status: "partial",
    },
  ],
  content_owner: [
    {
      re: /\b(?:i|we|client|you|they|our team)\s+(?:will|'ll|can|shall|am going to|are going to)\s+(?:provide|supply|send|share|give|write|create|prepare|source)\b[^.\n]{0,60}?\b(?:content|copy|text|texts|images?|photos?|pictures?|logo|assets|materials?|copywriting)\b/gi,
      status: "stated",
    },
    {
      re: /\b(?:content|copy|text|images?|photos?|logo|assets|materials?)\b[^.\n]{0,40}?\b(?:provided|supplied|will be (?:provided|supplied|sent|shared)|is ready|are ready)\b/gi,
      status: "stated",
    },
    {
      re: /\b(?:write|create|source|provide|supply)\b[^.\n]{0,40}?\b(?:content|copy|copywriting|images?|photos?)\b/gi,
      status: "partial",
    },
  ],
  deadline: [
    {
      re: new RegExp(
        `\\b(?:by|before|until|within|in|deadline(?:\\s+is)?:?|due(?:\\s+by)?|delivered?\\s+(?:by|in|within)|launch(?:ing)?\\s+(?:by|on|in)|ready\\s+(?:by|in|within))\\s+(?:(?:the\\s+)?(?:\\d{1,2}(?:st|nd|rd|th)?\\s+(?:of\\s+)?)?${MONTH}\\.?(?:\\s+\\d{1,2}(?:st|nd|rd|th)?)?(?:,?\\s+\\d{4})?|\\d{1,2}[/.-]\\d{1,2}(?:[/.-]\\d{2,4})?|${NUM}\\s*(?:-|to)?\\s*(?:\\d+\\s*)?(?:days?|weeks?|months?)|(?:the\\s+)?(?:end\\s+of|next)\\s+(?:the\\s+)?(?:week|month|year|monday|tuesday|wednesday|thursday|friday|saturday|sunday))\\b`,
        "gi",
      ),
      status: "stated",
    },
    {
      re: /\b\d+\s*(?:-|to)?\s*\d*\s*(?:days?|weeks?|months?)\b[^.\n]{0,25}?\b(?:timeline|delivery|deadline|turnaround)\b/gi,
      status: "stated",
    },
    {
      re: /\b(?:timeline|deadline|delivery\s+(?:time|date)|launch\s+date|go[\s-]live\s+date)\b[^.\n]{0,25}?\b\d+\s*(?:-|to)?\s*\d*\s*(?:days?|weeks?|months?)\b/gi,
      status: "stated",
    },
    { re: /\b(?:deadline|timeline|launch date|go[\s-]live)\b/gi, status: "partial" },
  ],
  budget: [
    {
      re: /(?:₹|\$|€|£|\brs\.?\s?|\binr\s?|\busd\s?|\beur\s?)\d[\d,]*(?:\.\d+)?\s?(?:k\b|lakhs?\b|l\b)?|\b\d[\d,]*(?:\.\d+)?\s?(?:k\s)?(?:inr|usd|rupees|dollars|eur|euros)\b/gi,
      status: "stated",
    },
    { re: /\b(?:budget|price range)\b/gi, status: "partial" },
  ],
  platform: [
    {
      re: /\b(?:wordpress|woocommerce|shopify|wix|squarespace|webflow|framer|react(?:\s+native)?|next\.?js|nextjs|vue(?:\.js)?|nuxt|angular|svelte|laravel|django|flask|fastapi|node(?:\.?js)?|express\.?js|php|python|flutter|swiftui|kotlin|android|ios|magento|payload(?:\s+cms)?|strapi|firebase|supabase|mongodb|mysql|postgres(?:ql)?|tailwind|bootstrap|elementor|ruby on rails|rails|asp\.net|\.net|java|typescript|javascript|html5?|css3?|mern stack|mern|headless cms|contentful|sanity)\b/gi,
      status: "stated",
    },
  ],
  hosting_domain: [
    {
      re: /[^.\n]{0,60}\b(?:hosting|hosted|domain(?:\s+name)?|deploy(?:ment|ed)?|vps|aws|vercel|netlify|cpanel|godaddy|hostinger|bluehost|ssl)\b[^.\n]{0,60}/gi,
      status: "partial",
    },
  ],
  definition_of_done: [
    {
      re: /\b(?:acceptance criteria|definition of done|considered (?:done|complete|finished)|sign[\s-]?off|must pass|test cases|success criteria|kpis?)\b/gi,
      status: "stated",
    },
    {
      re: /\b(?:fully (?:functional|working|tested)|working (?:website|site|app)|tested|testing|go[\s-]?live|launch(?:ed)? live|handover|hand over|documentation|source code|deliverables?|ready to launch|bug[\s-]?free|(?:finished|completed|final)\s+(?:website|site|app|product|work)|ready\s+(?:to|for)\s+(?:publish|deploy(?:ment)?|launch|use|go live)|works?\s+properly)\b/gi,
      status: "partial",
    },
  ],
  revisions: [
    {
      re: new RegExp(
        `\\b(?:${NUM}|unlimited)\\s+(?:rounds?\\s+of\\s+)?(?:revisions?|changes|iterations|rounds|edits)\\b`,
        "gi",
      ),
      status: "stated",
    },
    { re: /\b(?:revisions?|iterations|change requests?|feedback rounds?)\b/gi, status: "partial" },
  ],
};

/** Hosting mentions only count as "stated" if someone is named as responsible. */
const HOSTING_OWNER =
  /\b(?:i|we|you|client|already)\s+(?:have|own|has|will|'ll|handle|manage|provide|set up|buy|purchase|already)\b|\balready\s+(?:have|own|has|bought|purchased)\b|\b(?:included|provided by)\b/i;

function detectOne(id: DecisionId, text: string): DecisionSignal {
  for (const rule of DECISION_RULES[id]) {
    rule.re.lastIndex = 0;
    const matches = [...text.matchAll(rule.re)];
    if (!matches.length) continue;
    if (rule.minHits) {
      const distinct = new Set(matches.map((m) => m[0].toLowerCase().replace(/[\s-]+/g, " ")));
      if (distinct.size < rule.minHits) continue;
    }
    const m = matches[0];
    // Trim surrounding whitespace so the quote is a clean, exact slice.
    const raw = m[0];
    const lead = raw.length - raw.trimStart().length;
    const quote = raw.trim();
    const start = m.index! + lead;
    let status = rule.status;
    if (id === "hosting_domain" && HOSTING_OWNER.test(quote)) status = "stated";
    return { status, quote, start, end: start + quote.length };
  }
  return { status: "missing" };
}

export function detectDecisions(text: string): Record<DecisionId, DecisionSignal> {
  return Object.fromEntries(DECISION_IDS.map((id) => [id, detectOne(id, text)])) as Record<
    DecisionId,
    DecisionSignal
  >;
}
