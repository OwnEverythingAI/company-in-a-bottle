# Company context — Sample Company

This file was compiled from the company's public footprint by
[company-in-a-bottle](https://github.com/OwnEverythingAI/company-in-a-bottle).
Entries are badged: **cited** (traceable to a public source), **inferred**
(model inference — verify before relying on it), **gap** (unanswered question).
Full memory, citations and contradictions live in `.bottle/` — query it live
with `npx company-in-a-bottle serve` as an MCP server.

## Facts

- **The free tier includes 10,000 compute-credits per month** — The free tier includes 10,000 compute-credits per month. [source](file:///Users/jackcollins/Code/company-in-a-bottle/fixtures/sample-company/index.md)
- **Paid plans start at EUR 490 per month for the Team plan** — Paid plans start at EUR 490 per month for the Team plan. [source](file:///Users/jackcollins/Code/company-in-a-bottle/fixtures/sample-company/index.md)
- **Team plan SLA credit percentage is unpublished** — The exact SLA credit percentage for Team plan outages has not been published. [source](file:///Users/jackcollins/Code/company-in-a-bottle/fixtures/sample-company/index.md)
- **Acme Grid pricing has three tiers: Free, Team, and Enterprise** — Acme Grid pricing has three tiers: Free, Team, and Enterprise. [source](file:///Users/jackcollins/Code/company-in-a-bottle/fixtures/sample-company/pricing.md)
- **Acme Grid was founded in 2019** — Acme Grid was founded in 2019. [source](file:///Users/jackcollins/Code/company-in-a-bottle/fixtures/sample-company/index.md)
- **Acme Grid is headquartered in Rotterdam** — Acme Grid is headquartered in Rotterdam. [source](file:///Users/jackcollins/Code/company-in-a-bottle/fixtures/sample-company/index.md)
- **Annual billing carries a 15 percent discount** — Annual billing carries a 15 percent discount. [source](file:///Users/jackcollins/Code/company-in-a-bottle/fixtures/sample-company/pricing.md)

## Decisions

- **Launch a self-serve free tier** _(2022-04-01)_ — Acme Grid decided to launch a self-serve free tier to shorten the sales cycle. The alternative rejected was a sales-only motion. [source](file:///Users/jackcollins/Code/company-in-a-bottle/fixtures/sample-company/index.md)
- **Discontinue on-prem installations** _(2023-03-01)_ — Acme Grid decided to discontinue on-prem installations and move enterprise customers to a dedicated cloud region in the EU. The stated rationale was maintenance cost and security patching burden. [source](file:///Users/jackcollins/Code/company-in-a-bottle/fixtures/sample-company/faq.md)
- **Offer on-prem installations for enterprise customers** _(2020-01-01)_ — Acme Grid decided to offer on-prem installations for enterprise customers, with a dedicated solutions engineer assigned to each account. This was chosen over a pure cloud-only model because European manufacturers required data residency. [source](file:///Users/jackcollins/Code/company-in-a-bottle/fixtures/sample-company/index.md)
- **Raise Team plan price from EUR 390 to EUR 490** _(2024-02-01)_ — Acme Grid decided to raise the Team plan price from EUR 390 to EUR 490 per month, citing infrastructure costs and expanded seat limits. The alternative considered was introducing a usage-based add-on instead. Acme Grid offers annual billing at a 15 percent discount on all paid plans. [source](file:///Users/jackcollins/Code/company-in-a-bottle/fixtures/sample-company/pricing.md)

> Decision lineage: "Discontinue on-prem installations" supersedes 1 earlier decision(s); "Offer on-prem installations for enterprise customers" supersedes 2 earlier decision(s); "Raise Team plan price from EUR 390 to EUR 490" supersedes 3 earlier decision(s).

## Open questions (do not assume answers)

- (support) What is the escalation path for a Sev-1 incident?
- (pricing) Can Enterprise discounts exceed 15 percent?
- (operations) Who owns the EU dedicated region capacity planning?

---
_Generated 2026-12-16T04:04:30.197Z. Re-run `bottle context` after recompiling._
