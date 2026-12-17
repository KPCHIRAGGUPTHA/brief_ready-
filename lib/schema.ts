import { z } from "zod";

// The site's Content-Security-Policy forbids eval, so don't let Zod probe for
// it with Function("") (it would fall back anyway, but the browser logs a CSP
// violation). Set here because every schema module imports this file.
z.config({ jitless: true });

/** The nine decisions a builder needs settled before starting (Round 1 plan, §2.2). */
export const DECISION_IDS = [
  "pages",
  "features",
  "content_owner",
  "deadline",
  "budget",
  "platform",
  "hosting_domain",
  "definition_of_done",
  "revisions",
] as const;
export type DecisionId = (typeof DECISION_IDS)[number];

export const DECISION_LABELS: Record<DecisionId, string> = {
  pages: "Pages / screens",
  features: "Features",
  content_owner: "Content owner",
  deadline: "Deadline",
  budget: "Budget",
  platform: "Platform / technology",
  hosting_domain: "Hosting & domain",
  definition_of_done: "Definition of done",
  revisions: "Revisions",
};

export const StatusSchema = z.enum(["confirmed", "unclear", "missing"]);
export type Status = z.infer<typeof StatusSchema>;

export const ItemKindSchema = z.enum([
  "deliverable",
  "feature",
  "constraint",
  "date",
  "responsibility",
  "other",
]);
export type ItemKind = z.infer<typeof ItemKindSchema>;

export const DecisionIdSchema = z.enum(DECISION_IDS);

export const VagueCategorySchema = z.enum([
  "subjective",
  "ambiguous",
  "time",
  "loophole",
  "superlative",
]);
export type VagueCategory = z.infer<typeof VagueCategorySchema>;

export const VagueTermSchema = z.object({
  term: z.string(),
  category: VagueCategorySchema,
  start: z.number().int().nonnegative(),
  end: z.number().int().nonnegative(),
  reason: z.string(),
});
export type VagueTerm = z.infer<typeof VagueTermSchema>;

export const ItemSchema = z.object({
  id: z.string(),
  kind: ItemKindSchema,
  text: z.string(),
  status: StatusSchema,
  quote: z.string().optional(),
  reason: z.string().optional(),
  decision: DecisionIdSchema.optional(),
  /** Offsets of the verified quote in the original request (set by the verifier only). */
  start: z.number().int().nonnegative().optional(),
  end: z.number().int().nonnegative().optional(),
  /** Which text the quote was found in: "request" or "reply-N". */
  source: z.string().optional(),
});
export type Item = z.infer<typeof ItemSchema>;

export const DecisionStateSchema = z.object({
  status: StatusSchema,
  quote: z.string().optional(),
  note: z.string().optional(),
  start: z.number().int().nonnegative().optional(),
  end: z.number().int().nonnegative().optional(),
  source: z.string().optional(),
});
export type DecisionState = z.infer<typeof DecisionStateSchema>;

export const QuestionSchema = z.object({
  priority: z.union([z.literal(1), z.literal(2), z.literal(3)]),
  text: z.string(),
  relatesTo: z.string(),
});
export type Question = z.infer<typeof QuestionSchema>;

export const ReviewSchema = z.object({
  items: z.array(ItemSchema),
  decisions: z.record(DecisionIdSchema, DecisionStateSchema),
  vagueTerms: z.array(VagueTermSchema),
  questions: z.array(QuestionSchema),
  summary: z.string(),
  degraded: z.boolean(),
  /** Why the AI step was skipped: no API key, an error, the 15 s timeout, or offline mode (in the browser). */
  degradedReason: z.enum(["no_key", "error", "timeout", "offline"]).optional(),
  model: z.string().optional(),
  /** How many model claims the quote verifier downgraded. */
  verifier: z.object({ downgraded: z.number().int() }).optional(),
  /** Number of client replies analysed together with the request (0 or absent = the request alone). */
  replies: z.number().int().nonnegative().optional(),
});
export type Review = z.infer<typeof ReviewSchema>;

// ---------------------------------------------------------------------------
// Raw LLM output. Validated with Zod before anything else touches it; the
// verifier then decides what the model is actually allowed to claim.
// ---------------------------------------------------------------------------

export const RawItemSchema = z.object({
  kind: ItemKindSchema,
  text: z.string().min(1).max(500),
  status: StatusSchema,
  quote: z.string().max(1000).optional().default(""),
  reason: z.string().max(500).optional().default(""),
  decision: z.union([DecisionIdSchema, z.literal("none")]).optional(),
});
export type RawItem = z.infer<typeof RawItemSchema>;

export const RawDecisionSchema = z.object({
  id: DecisionIdSchema,
  status: StatusSchema,
  quote: z.string().max(1000).optional().default(""),
  note: z.string().max(500).optional().default(""),
});
export type RawDecision = z.infer<typeof RawDecisionSchema>;

export const RawReviewSchema = z.object({
  summary: z.string().max(1000).default(""),
  items: z.array(RawItemSchema).max(60),
  decisions: z.array(RawDecisionSchema).max(20),
});
export type RawReview = z.infer<typeof RawReviewSchema>;

/** API input: one pasted request (1–5000 characters), plus up to 4 client replies. */
export const AnalyzeInputSchema = z
  .object({
    text: z
      .string()
      .transform((s) => s.trim())
      .pipe(
        z
          .string()
          .min(1, "Paste a project request first.")
          .max(5000, "Requests are limited to 5,000 characters."),
      ),
    replies: z
      .array(
        z
          .string()
          .transform((s) => s.trim())
          .pipe(z.string().min(1, "A client reply is empty.").max(5000, "Each reply is limited to 5,000 characters.")),
      )
      .max(4, "At most 4 client replies.")
      .optional()
      .default([]),
  })
  .refine((v) => v.text.length + v.replies.reduce((a, r) => a + r.length, 0) <= 15000, {
    message: "The request and replies together are limited to 15,000 characters.",
  });
