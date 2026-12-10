# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

@AGENTS.md

BriefReady: paste a vague client project request, get a verified review (Confirmed / Unclear / Missing), an editable brief, a checklist and risk-ordered client questions. See README.md for the full picture.

## Commands

- `npm run dev`: local server on :3000 (reads `GEMINI_API_KEY` / `GEMINI_MODEL` from `.env.local`; without a key it runs rules-only)
- `npm test`: all Vitest tests. One file or test: `npx vitest run tests/verify.test.ts -t "fabricated"`
- `npm run eval`: rules engine vs `tests/fixtures/audit.csv`
- `npx tsx scripts/try-llm.ts <model> <s1|s2|s3|fixture-number|"text">`: real pipeline with the live key (`VERBOSE=1` prints the full JSON)
- `npm run typecheck`, `npm run lint`, `npm run build`
- On this Windows machine drive C is often full: prefix commands with `TEMP='D:\tmp' TMP='D:\tmp'` (the npm cache is already on D).

## Architecture

`app/api/analyze/route.ts` → `lib/pipeline.ts`: rules (`lib/rules.ts`) → Gemini extractor (`lib/llm.ts`, behind the `Extractor` interface) → Zod (`lib/schema.ts`) → quote verifier (`lib/verify.ts`) → questions (`lib/questions.ts`). Any LLM failure or a timeout over 15 s gives `rulesOnlyReview` with `degraded: true`.

The client is `components/BriefReadyApp.tsx` with a reducer in `lib/state.ts`. User overrides (relabels, dismissals, edits) sit on top of the server review, and `derive()` recomputes the brief (`lib/brief.ts`), checklist and questions. Everything persists to localStorage (`lib/storage.ts`).

## Invariants: don't break these

- **Never present an assumption as a fact.** `confirmed` requires a quote that `locateQuote` finds in the request. Rules-only output is never `confirmed`. Brief fields are filled only from confirmed items, otherwise "To be confirmed".
- Offsets index the original text in UTF-16 code units (the normalise maps hold one entry per code unit).
- Never log request text; `GEMINI_API_KEY` stays server-side.
- Status is always shown as text + icon, never colour alone.

## Workflow

- Hackathon: commit small and often with clear messages; judges read the history.
- Commit as the repo-local identity only (`KPCHIRAGGUPTHA`). Don't touch the global git config.
