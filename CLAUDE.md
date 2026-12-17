# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

@AGENTS.md

BriefReady: paste a vague client project request, get a verified review (Confirmed / Unclear / Missing), an editable brief, a checklist and risk-ordered client questions. See README.md for the full picture.

## Commands

- `npm run dev`: local server on :3000 (reads `GEMINI_API_KEY` / `GEMINI_MODEL` from `.env.local`; without a key it runs rules-only)
- `npm test`: all Vitest tests. One file or test: `npx vitest run tests/verify.test.ts -t "fabricated"`
- `npm run eval`: rules engine vs `tests/fixtures/audit.csv` (no key needed). `-- --set=heldout` scores `tests/fixtures/heldout/`, `-- --json` prints JSON
- `npm run eval:llm`: full pipeline with the live key over the fixtures (`-- --set=heldout`, `-- --delay=<ms>` between calls for free-tier quotas). Writes the results that the README tables in `eval-results/` cite
- `npx tsx scripts/try-llm.ts <model> <s1|s2|s3|fixture-number|"text">`: real pipeline with the live key (`VERBOSE=1` prints the full JSON)
- `npm run typecheck` (runs `next typegen` first), `npm run lint`, `npm run build`
- CI (`.github/workflows/ci.yml`) runs typecheck → lint → test → eval → `check:results` → build → Playwright (`tests-e2e/`, desktop + phone, axe WCAG 2.2 AA) with no `GEMINI_API_KEY`, so tests, e2e and the build must never call the model (e2e use offline mode or the server's rules-only path)
- On this Windows machine drive C is often full: prefix commands with `TEMP='D:\tmp' TMP='D:\tmp'` (the npm cache is already on D).
- Locally, the first `vitest run` right after editing files can fail every suite with `TypeError: Cannot read properties of undefined (reading 'config')`. Just run it again (a cold run, as in CI, is unaffected).
- `npm run test:e2e` needs `npm run build` first; set `PW_CHANNEL=chrome` locally to use the installed Chrome. `npm run eval:reply`, `eval:scope` and `eval:llm` need the live key.

## Architecture

`app/api/analyze/route.ts` → `lib/pipeline.ts`: rules (`lib/rules.ts`) → Gemini extractor (`lib/llm.ts`, behind the `Extractor` interface) → Zod (`lib/schema.ts`) → quote verifier (`lib/verify.ts`) → questions (`lib/questions.ts`). Any LLM failure or a timeout over 15 s gives `rulesOnlyReview` with `degraded: true`.

`GeminiExtractor` walks a model chain (`GEMINI_MODEL` or `gemini-2.5-flash`, then `gemini-3.5-flash`, then `gemini-3.5-flash-lite`). It moves to the next model only on 429/503 or when one model passes `MODEL_ATTEMPT_MS` (9 s), all inside the 15 s budget. Each review records the model that answered.

The client is `components/BriefReadyApp.tsx` with a reducer in `lib/state.ts`. User overrides (relabels, dismissals, edits) sit on top of the server review, and `derive()` recomputes the brief (`lib/brief.ts`), checklist and questions. Everything persists to localStorage (`lib/storage.ts`).

**Reply loop (Round 3).** `/api/analyze` also takes `replies[]`. `lib/sources.ts` joins the request and the replies into one text, with a `[Client reply N]` header before each reply, so request offsets never move. `verifyReview` then accepts a quote only inside ONE segment (newest first) and tags its `source`. On the client, `lib/reply.ts` handles versions: `mergeVersion` lets only reply-cited points change v(n), `diffReviews` compares against the user's effective v(n), and `carryOverrides` keeps the user's edits. All versions are saved in `Saved.versions` (old saves migrate via `versionsOf`).

**Scope guard (Round 3).** `lockBrief` (in `lib/scope.ts`) snapshots the Confirmed points that have quotes, plus the open decisions. `/api/scope` → `scopeCheck` (`lib/pipeline.ts`) re-checks the locked points against the conversation, calls `checkScope` on the extractor, then runs `verifyScope`. In scope and Conflict need a real point plus `matchesPoint`; anything unproven becomes `new_scope`. `rulesOnlyScope` never returns `in_scope`. `lib/changeRequest.ts` writes the draft.

**Offline mode.** `lib/offline.ts` runs `rulesOnlyConversation` in the browser (it is pure: `pipeline.ts` imports only a *type* from `llm.ts`), and `rulesOnlyScope` for the scope check.

## Invariants: don't break these

- **Never present an assumption as a fact.** `confirmed` requires a quote that `locateQuote` finds in the request (or inside one client reply). A bare agreement ("yes", "ok") never confirms (`isAgreementOnly`), and nothing is ever In scope without the AI plus `verifyScope`. Rules-only output is never `confirmed`. Brief fields are filled only from confirmed items, otherwise "To be confirmed".
- Offsets index the original text in UTF-16 code units (the normalise maps hold one entry per code unit).
- Never log request text; `GEMINI_API_KEY` stays server-side.
- Status is always shown as text + icon, never colour alone.
- **Held-out set integrity:** never tune `lib/rules.ts` (lexicon, patterns) or prompts against `tests/fixtures/heldout/` or its results. Words the held-out run missed are deliberately left out of the lexicon (see README "Held-out set"). Labels were committed before any run, and the git order is the evidence, so don't rewrite that history.

## Workflow

- Hackathon: commit small and often with clear messages; judges read the history.
- Commit as the repo-local identity only (`KPCHIRAGGUPTHA`). Don't touch the global git config.
