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
