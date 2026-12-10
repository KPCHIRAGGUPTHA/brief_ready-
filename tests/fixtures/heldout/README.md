# Held-out set (H01–H19)

Requests BriefReady was **not** tuned on, collected 10 Dec 2026 (inside the build window) to score the system honestly.

**Selection rule, fixed before any text was read:** active Freelancer.com projects from the public projects API (queries: website, wordpress website, landing page, shopify store, web app), newest first. Kept if:
- English, 40–350 words
- the title names a website, site, store, shop, landing page, web app, platform or portal
- the title is not a fix, test, marketing, SEO, migration, writing, video, ads, assistant, manager, maintenance, update or listing job
- not one of the 20 tuning requests; reposts counted once

That gave 19 requests. All are kept, including the two that turned out not to be build jobs (H06 is only a company description; H17 is social-media marketing). Dropping them after reading would have been cherry-picking.

**Labels** (`audit.csv`, same columns and Y/P/N meaning as the Round 1 audit):
- Y: stated
- P: partly stated or only implied
- N: not stated

The labels were made by reading each request **before** any BriefReady code (rules or AI) was run on it. The commit that adds them comes before the commit with the results. The labeller was Claude (the AI assistant that wrote the code), not a human. The set is held out from tuning but not independent of the developer's tools; a human-labelled set is the next step (see `ROUND3.md`).

Only the clients' description text is stored: no names, owner or bid data.
