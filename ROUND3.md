# Round 3 plan: three major improvements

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

## 2. Project-type checklists

**Problem:** the nine decisions fit websites. A mobile app, a logo or a content-writing job needs different questions (app stores and devices; file formats and usage rights; word counts and tone).

**What we'll build:**
- Detect the project type: **website, mobile app, branding/design, content writing**, or let the user pick it. Detection uses rules first and the model second, and shows the quote it relied on.
- A **decision set per type** (for example, for a mobile app: platforms iOS/Android, store accounts, offline needs, backend owner) with its own risk-ordered question templates. The verifier and the "To be confirmed" rule apply unchanged.
- Fixtures and audit rows for each new type, so every type has tests.

**Done when:** each type has at least 5 audited real requests, and the eval shows its decision set beating the generic website set on those requests.

---

## 3. Measured reliability

**Problem:** Round 2 measured both the rules engine and the full pipeline (`npm run eval`, `npm run eval:llm`: 0 unverified confirmations, 2 of 108 false confirmations, 95% open-gap recall). But both were measured on the same 20 requests used to tune them. Content owner and definition of done remain the weakest decisions (68% and 74%).

**What we'll build:**
- **Full-pipeline accuracy, tracked:**
  - Run `npm run eval:llm` across 3 runs per model to report the variance, not a single run.
  - Add per-decision precision and recall to the README for every model in the fallback chain.
  - Fail CI if unverified confirmations ever rise above 0.
  - Do targeted prompt and rule work on content owner and definition of done.
- **A human-labelled held-out set:** a first held-out set of 19 requests (labelled by Claude before any run) is already in the README. Round 3 adds 20 more requests labelled by people who quote freelance work, with two labellers per request and their agreement reported. The vague-word list is widened only after that, and is measured on a fresh set.
- **Offline rules-only mode:** a switch that never calls the AI and works without network access, for sensitive requests. It already works as a fallback and becomes a deliberate choice.
- **Accessibility audit (WCAG 2.2 AA):**
  - keyboard-only and screen-reader passes (NVDA)
  - automated axe checks in CI
  - contrast checks on the green and amber highlights
  - every issue found is fixed or recorded

**Done when:** the README shows full-pipeline results on both the tuning set and the held-out set, the offline switch has tests, and the accessibility checklist is complete with no open AA failures.
