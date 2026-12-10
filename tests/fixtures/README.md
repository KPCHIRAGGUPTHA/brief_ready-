# Fixtures: 20 audited project requests

The client description text of the 20 public Freelancer.com listings audited by hand in the Round 1 plan (Appendix A, accessed 8 Dec 2026). Each was downloaded with `scripts/fetch-fixtures.ts` from Freelancer's public projects API. Only the description is kept: no owner, bid or budget-field data. The source URL of each request is in `audit.csv`.

`audit.csv` is the manual audit. Its decision columns are `Y` (clearly stated), `P` (partial) and `N` (not stated). `npm run eval` compares the rule engine against it.
