# Held-out set 2 (K01–K20): human-labelled

Collected 17 Dec 2026, inside the Round 3 window, by `scripts/fetch-heldout2.ts`.

**Selection rule:** the same fixed rule as held-out set 1 (`../heldout/README.md`), applied in code before any text was read. That means active Freelancer.com projects from the public API, using the same five queries, newest first. A request is kept if:
- it is in English and 40–350 words long;
- its title names a website, site, store, shop, landing page, web app, platform or portal;
- its title is not a fix, test, marketing, SEO, migration, writing, video, ads, assistant, manager, maintenance, update or listing job;
- it is not already in the tuning set or held-out set 1. Reposts are counted once.

The first 20 that passed are all kept, including the ones that turned out not to be build jobs. Dropping them after reading would be cherry-picking. `sources.csv` records each title and submission time. Only the client's description text is stored: no names, owner or bid data.

## Labels

There is one human labeller: K P Chirag Guptha.

**`labels-human.csv`** holds the labels for K01–K20. Each request was read and labelled **before** BriefReady (rules or AI) was run on it, and the commit that adds the labels comes before the commit with the results. The columns, and the meaning of Y / P / N, are the same as in the Round 1 audit:
- Y: stated
- P: partly stated or only implied
- N: not stated

**A second labeller was not available**, so agreement between two people can't be measured on this set. As an honest substitute, the same person also labelled tuning requests 01–10 blind, in **`relabel-tuning.csv`**, without looking at `../audit.csv`. `scripts/agreement.ts` then reports Cohen's kappa between those blind labels and the Round 2 labels, which were made by the developer and an AI. This checks that the earlier labels can be reproduced. It is not a measure of agreement between two independent people.

## Status

- `968cd83`: labels for K01–K20 committed, before any run.
- `f02285d`: rules engine on K01–K20: agreement 74%, gap recall 94%, gap precision 67% (`eval-results/rules-eval-heldout2.json`).
- `21215dd`: blind relabel of tuning 01–10 committed, before the agreement run.
- `9880f84`: agreement with the Round 2 labels: kappa 0.51 (Y/P/N), 0.56 (stated vs not stated); the blind labels are higher on 16 of 22 disagreements (`eval-results/label-agreement.json`).
- `aba72e1`: 3 runs of `gemini-2.5-flash`: 0 unverified confirmations, confirmed precision 95%, open-gap recall 90%, mention / exact agreement 85% / 74% (`eval-results/llm-eval-heldout2-gemini-2.5-flash-runs3.json`).

Nothing in `lib/rules.ts` or the prompts was changed in response to these results.
