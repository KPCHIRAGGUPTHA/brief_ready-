# Round 3: the three committed improvements, and what was delivered

These three improvements were named in the Round 2 submission. The original plan text is kept below each status, unchanged, so the delivery can be checked against it.

| # | Improvement | Status | Proof |
|---|---|---|---|
| 1 | Client reply loop with a version diff | **Done** | `npm run eval:reply`: 5/5 with the live AI. R01, the "done when" case, moves exactly 3 decisions to Confirmed, each quoted from the reply. Unit tests: `tests/reply.test.ts`, `tests/diff.test.ts` |
| 2 | Scope-creep guard | **Done** | `npm run eval:scope`: 5/5 with the live AI after one rule fix. The first run was 3/5, reported in the README. Unit tests: `tests/scopeVerify.test.ts` |
| 3 | Measured reliability | **Done, except the parts stated below** | `tests/adversarial.test.ts` and `check:results` in CI; 3-run evals in `eval-results/*-runs3.json`; `tests/offline.test.ts`; Playwright + axe in CI; [`ACCESSIBILITY.md`](ACCESSIBILITY.md) |

## 1. Client reply loop: delivered

- **"Paste client reply"** on any review. Up to 4 replies are allowed. The request and the replies are analysed together.
- **Quotes are checked one message at a time.** A quote is accepted only if it sits inside one message (newest reply first), never across two, and every quote records which message it came from (`lib/sources.ts`, `lib/verify.ts`).
- **A bare "yes" confirms nothing.** A reply that only agrees, such as "yes" or "ok, sounds good", can't confirm anything.
- **Versions v1…v5** are kept in the browser, with a switcher. Saves from before Round 3 load as v1.
- **"What changed".** The list reads, for example, *Deadline: Unclear "ASAP" → Confirmed "The launch date is 15 January" (from client reply 1)*. Each changed row gets a "Changed in vN" badge.
- **Only the client's words move the brief.** A point changes only when the new analysis cites a reply for it. The request's reading is kept, so re-analysis noise never shows up as a change (`lib/reply.ts`).
- **Your edits carry over** unless the reply changed that point, and the UI says which brief edits were replaced.
- **Answered questions drop off.**
- **Versioned exports.** The brief, the copy text and the .md export carry the version number, the replies and a change log.
- **Proof:** R01–R05 pass. They cover a 3-answer reply, prompt injection, a contradiction, a bare "yes" and a partial answer.

## 2. Scope-creep guard: delivered

- **"Lock as agreed"** saves the version on screen: every Confirmed point with the client's exact words, plus the decisions still open (`lockBrief`).
- **Scope check tab.** Paste a later message to get New scope, Conflicts with the brief, Clarifies an open point and In scope. Each row shows the message quote and the agreed quote side by side, and the message itself is highlighted.
- **`verifyScope`** decides what the AI may claim:
  - every request must quote the message;
  - In scope and Conflict must cite a real locked point and share real content with it;
  - Clarifies must name an open decision;
  - anything unproven falls to "Not in the agreed brief — confirm before doing it".
- **Locked points are re-checked.** They are sent by the browser, so the server re-checks each one against the conversation.
- **Without the AI** (offline, or when the AI fails), the rules-only check lists sentences that look like requests as "Check against the brief". It never marks anything In scope.
- **An editable change-request message** lists the new and conflicting items in the client's own words, next to what was agreed.
- **Change from the plan:** locking is allowed even while some decisions are Missing. Those decisions are listed as open and are never treated as agreed. This lets a user try the guard straight away.

## 3. Measured reliability: delivered, with two parts not done

| Part | Status |
|---|---|
| Lying-AI test on all 39 real requests, in CI | **Done.** It passes on every push |
| CI fails if a published result has an unverified confirmation | **Done** (`npm run check:results`) |
| 3 runs per model, with per-decision recall and precision | **Done for `gemini-2.5-flash`** on all three labelled sets: tuning, held-out and held-out set 2 (README). **Not done for the fallback models:** the free-tier quota of `gemini-3.5-flash` (a few requests per minute and per day) can't cover 3 × 39 calls. The fallback models answer only when 2.5-flash is rate-limited |
| Targeted prompt and rule work on content owner and definition of done | **Investigated on the tuning set; deliberately not tuned.** Across the 3 runs, almost every disagreement on these two decisions is the *cautious* direction: the label says "not stated" but BriefReady marks it Unclear and asks the client a question (for example #1, #2, #6, #12 and #15). Only two are real misses, both content owner, label "partly stated" → Missing: #3 mentions car-listing *photos* and #16 says "I will provide the reference website link". Both labels are debatable. Changing the rules to match two debatable labels would over-fit them, and would make the app ask fewer questions where the client said nothing. The analysis is recorded here instead |
| Human-labelled held-out set | **Done with one labeller; the second labeller was not delivered.** 20 new requests (K01–K20) were collected in code by the fixed rule on 17 Dec. One human (K P Chirag Guptha) labelled them, and the labels were committed (`968cd83`) before any run. 3 runs of `gemini-2.5-flash`: **0 unverified confirmations**, confirmed precision 95%, open-gap recall 90%, mention / exact agreement 85% / 74%; all 5 false confirmations are platform (K13, K19), now on the roadmap. **A second labeller was not available**, so as a substitute the same person blind-relabelled tuning 01–10: Cohen's kappa against the Round 2 labels is 0.51 (Y/P/N) and 0.56 (stated vs not), with the blind labels more generous on 16 of 22 disagreements. Full results in the README |
| Offline rules-only mode | **Done.** A checkbox next to Analyse. The review, the reply loop and the scope check all run in the browser. Unit and e2e tests show no network call |
| WCAG 2.2 AA audit | **Done; screen-reader pass partial.** axe runs on every screen, in both themes, on desktop and phone, in CI: 0 violations. Keyboard-only and visible-focus tests run in CI. Two issues were found and fixed. NVDA + Chrome on the live site (19 Dec): steps 1–6 of the checklist passed, steps 7–14 not run (see [`ACCESSIBILITY.md`](ACCESSIBILITY.md)) |

**Also found and fixed by the new tests:**
- A very fast double click could start two requests.
- Brief fields' accessible names included the field's own text.
- The scope overlap rule demoted a real conflict ("drop the screenshots").

---

# The plan as submitted in Round 2 (unchanged)


Round 2 built the full core flow: paste, review, edit, copy. Round 3 builds on that foundation with three improvements. Each one closes a gap that Round 2 testing revealed.

---

## 1. Client reply loop with a version diff

**Problem:** the job doesn't end when the questions go out. The client replies, often partly, and today the freelancer has to paste everything again and compare the results by eye.

**What we'll build:**
- A **"Paste client reply"** step on any review. The reply is analysed together with the original request, so every quote still points at real text: either the request or the reply.
- A **version diff**: for each decision and item, show what changed between v1 and v2, for example *Deadline: Unclear "quickly" → Confirmed "15 January"*. Show it as a short change list plus a badge on each changed row.
- Questions that have been answered drop off; the remaining questions are re-ordered by risk.
- Versions are stored locally (v1, v2, v3…) under the same request hash, and the brief carries a version number.

**Done when:** a request and a reply that answers 3 questions give a v2 in which exactly those 3 decisions move to Confirmed, each with a quote from the reply, and the diff lists them.

---

## 2. Scope-creep guard

**Problem:** most freelance disputes start *after* the brief is agreed: "can you also add a blog?", "just a small change to the checkout". Requests like these arrive mid-project in a chat message, and nobody checks them against what was agreed, so the extra work gets done unpaid. (The Round 1 plan listed this as future scope; it is brought forward because it protects the freelancer at the moment money is lost.)

**What we'll build:**
- **Lock the brief:** once every key decision is settled, the freelancer locks the brief. That saves a snapshot in the browser, with each Confirmed point and the exact quote it rests on.
- **Check a later message:** paste any mid-project client message. Every request in it is sorted into:
  - **In scope:** matches a Confirmed point of the locked brief. It must cite that point, and both quotes (the new message and the original agreement) are verified in code.
  - **New scope:** not in the agreed brief: flag it as a change request.
  - **Conflicts with the brief:** contradicts a Confirmed point, for example a deadline moved earlier or a page removed. Both quotes are shown side by side.
  - **Clarifies an open point:** answers something the brief still marks Unclear or Missing.
- **Never assume it's included:** the model can claim "In scope" only by pointing at a real Confirmed point, and a code check must find real overlap between the two quotes. Anything it can't prove falls to "Not in the agreed brief — confirm before doing it". The quote verifier applies to the new message exactly as it does to the request.
- **Change-request draft:** a polite, editable message listing the new and conflicting items and asking the client to confirm extra time or cost. Copy it in one click.

**Done when:** on 5 test cases (a locked brief plus a later message that mixes in-scope, new and conflicting requests), every new or conflicting request is flagged with a verified quote, nothing is marked In scope without citing a matching Confirmed point, and the change-request draft lists every flagged item.

---

## 3. Measured reliability: proving the "never an assumption" promise

**Problem:** BriefReady's core promise is that nothing is Confirmed without proof. Round 2 measured it (`npm run eval`, `npm run eval:llm`: 0 unverified confirmations, 2 of 108 false confirmations, 95% open-gap recall), but on labels made by the builder and an AI assistant, from one run per model. Content owner and definition of done remain the weakest decisions (68% and 74%). Round 3 tests the promise the hard way.

**What we'll build:**
- **Full-pipeline accuracy, tracked:**
  - Run `npm run eval:llm` across 3 runs per model to report the variance, not a single run.
  - Add per-decision precision and recall to the README for every model in the fallback chain.
  - Fail CI if unverified confirmations ever rise above 0, including a test where a deliberately lying fake AI invents quotes on all 39 real requests and must never get anything Confirmed.
  - Do targeted prompt and rule work on content owner and definition of done.
- **A human-labelled held-out set:** a first held-out set of 19 requests (labelled by Claude before any run) is already in the README. Round 3 adds 20 more requests, each labelled independently by two people (me and a second labeller), with their agreement reported. The vague-word list is widened only after that, and is measured on a fresh set.
- **Offline rules-only mode:** a switch that never calls the AI and works without network access, for sensitive requests. It already works as a fallback and becomes a deliberate choice.
- **Accessibility audit (WCAG 2.2 AA):**
  - keyboard-only and screen-reader passes (NVDA)
  - automated axe checks in CI
  - contrast checks on the green and amber highlights
  - every issue found is fixed or recorded

**Done when:** the README shows full-pipeline results on both the tuning set and the held-out set, the offline switch has tests, and the accessibility checklist is complete with no open AA failures.
