# User feedback

Testers try the live app (https://brief-ready-three.vercel.app/) with a real or sample client request. Ideally they are freelancers, or students who have taken freelance work. Record only first names or initials.

## Questions asked

1. Before BriefReady, how did you turn a vague client message into a brief or quote?
2. Paste a request you've received (or use a sample). Did the Confirmed / Unclear / Missing split match how you read it? Note anything wrong.
3. Would you send the generated client questions as they are, after small edits, or not at all? Why?
4. Paste a client reply (real, or made up: e.g. a date, a platform and a number of revisions). Did "What changed" show the right changes?
5. Lock the brief, then paste a later client message asking for something extra. Did the scope check sort it correctly (in scope / new scope / conflict / clarifies)? Would you send the change-request draft?
6. What was confusing or slow?
7. Would you use this before quoting a job? (yes / maybe / no) What would make it a yes?

## Responses

**Who answered:** four developer reviews, received on 19 Dec 2026 after the reviewers used the live app (the fourth is a written review sent on WhatsApp at 19:32). They are developers, not freelancers who quote client work, so this is expert review, not the freelancer user testing these questions were written for. **That gap is still open**, as the first reviewer says himself. First names only.

| # | Reviewer (role) | Score they gave | What worked for them | Main concerns | Key quote |
|---|---|---|---|---|---|
| 1 | Husanth (full-stack developer) | 83 / 100 | The flow paste → analyse → review → edit → copy is understandable. The reply loop is "a meaningful improvement rather than just another AI feature". Versions, scope protection, themes, responsive layout and PDF printing | Too many features for a first-time user (medium). No real freelancer feedback yet (high). Screen reader not verified (medium). Final PDF not yet shown (high). Onboarding needs real-user validation (medium). He would test five journeys without explanation: analyse a vague request, edit the brief, a client reply with three answers, lock, then a scope check | "This is a proper application, not just a hackathon landing page. However, I want to see someone unfamiliar with the project use it independently before I call the UX finished." |
| 2 | Saathwik (AI/ML and backend developer) | 86 / 100 | Separating AI extraction from deterministic quote verification ("the most impressive engineering decision"). Also the model fallback chain, Zod validation, prompt-injection handling, offline mode, the adversarial test, versioned replies, scope verification, no database | 1. Evidence verification is not semantic verification: a real quote can still fail to prove the decision (the 5 platform false confirmations). 2. Fallback models lack equivalent evaluation. 3. Independent labelling is incomplete. 4. CI does not prove every real request is classified correctly. Recommends: require named technologies for platform, a confidence policy for ambiguous decisions, evaluate fallback models, independent human evaluation, a regression set for every false confirmation | "Don't market the application as hallucination-proof. Market it as evidence-grounded with explicit safeguards and known limitations." |
| 3 | Ramcharan (product and business developer) | 76 / 100 | The problem is real: a message like "I need a website quickly. Make it modern, with payment integration. My budget is reasonable" leaves budget, deadline, payment gateway, content, "modern" and revisions open, and BriefReady addresses that | Business value ranking: client reply loop (high, done), scope-creep protection (very high, done), professional PDF export (high, improve), quotation generation (very high, future), client approval workflow (very high, future), change history (high, done), email integration (high, future), multiple projects (medium, future) | "I don't care how many technologies you used. I want to know whether freelancers will actually use BriefReady." |

| 4 | Ram Charan (written review, AI/ML engineering view) | — | It "does not blindly trust the LLM output": Gemini combined with a deterministic rules engine, schema validation and quote verification; prompt-injection handling; the reply loop and version tracking; the scope-creep check against agreed requirements; offline fallback; tests, eval sets and measured metrics | A second independent labeller; the same evaluation for the fallback models; quote verification shows evidence exists but not always that it semantically supports the requirement; re-test the platform fix on a fresh, unseen set; evaluate more types of freelance project; real-world testing of how freelancers interpret and trust the labels | "The strongest technical decision is using the LLM for understanding while keeping critical confirmation decisions behind deterministic verification… the reported metrics should not be interpreted as proof of complete semantic correctness." |

## What changed because of feedback

- **A Confirmed platform must now name a technology** (Saathwik, points 1 and 5; `6c94117`). The verifier drops a platform claim whose quote names no technology ("a website and an Android app", "desktop and mobile") to Unclear, with the reason shown. Each false confirmation found so far is now a test in `tests/regressions.test.ts`. Re-measured on the tuning set only; held-out set 2, where the cases came from, no longer tests this rule blind (README).
- **Wording: evidence-grounded, not hallucination-proof** (Saathwik). The README now has a "What BriefReady does not promise" section listing the known limits.
- **The five journeys Husanth listed** are each an automated browser test on every push (`tests-e2e/journeys.spec.ts`, desktop and phone), and every sample has a one-click sample reply and later message, so a new user can try them without inventing text. Whether someone unfamiliar finds them without help is still untested.
- **The final product PDF** is part of the Round 3 submission (Husanth).

**Not done, and on the roadmap:** freelancer user testing (reviewers 1, 3 and 4); evaluation on more types of freelance project and a fresh set to re-test the platform rule (reviewer 4); evaluating the fallback models (Saathwik 2); a second independent labeller (Saathwik 3); a confidence policy for ambiguous decisions; quotation generation, client approval, email integration and multiple projects (Ramcharan).
