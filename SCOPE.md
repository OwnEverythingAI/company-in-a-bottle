# Company in a Bottle — Scope (v1)

> Fireworks Ultra-Fast Buildathon (Dec 14–20, 2026) · Startup Track · Open-weight only
> Standalone public repo under the OwnEverything AI org · Built with Fireworks Nexus on DeepSeek V4.1 Flash (~1,200 tok/s)
> Relationship to OwnEverything: standalone lead magnet + onboarding funnel. No changes to the frozen `owneverything` monorepo.

**One-liner:** Point it at a company's public footprint → 60 seconds later you're looking at a working workspace that already knows that company — memory cited to their real site, their customers in CRM, their FAQ as tickets, drafted agents paused at the Approvals Inbox, and a "Bottle Report" telling you what it couldn't figure out.

**Tagline:** *"Sign-up forms ask you to describe your company. This one already read it."*

---

## 1. Packaging: skill-first, CLI as the power tool

A skill is a folder with a `SKILL.md` (frontmatter `name` + `description`, then workflow instructions) plus deterministic helper scripts, dropped into an agent's skills directory. The agent executes the workflow with **its own model** — no separate API key, no billing. Distribution happens through repos and skill directories, not npm alone.

| Layer | What it is | Needs a model? |
|---|---|---|
| **Deterministic core** (shared scripts) | Schema validation, structural checks, SQLite/FTS5 store, `report.html` renderer, bundle writer, MCP server, `pour` importer, skill installer | No |
| **LLM driver A — the skill** | `SKILL.md` workflow; the user's own agent reads pages, drafts entries, runs the checks, calls the scripts | User's agent (no extra key) |
| **LLM driver B — the CLI** | `npx company-in-a-bottle` (binary: `bottle`); parallel structured-output fan-out to a Fireworks API key or any OpenAI-compatible endpoint | User's key or self-hosted endpoint |

Both drivers share one core, one schema, one `.bottle` format, one set of guardrails. The skill must not become a second implementation: everything model-free lives in shared scripts from day one.

**Repo-native output:** committed into a target repo, the skill generates `company-memory/` (bundle + `report.html`) **plus a compiled `AGENTS.md` / `CLAUDE.md` context file** derived from the memory entries — so every coding agent touching that repo afterward already knows the company's facts, decisions, and playbooks. This is the "import into your own repos and projects" use case landing natively.

**Skill design constraints:** chunked, resumable workflow (agents have finite context — write progress state, design for pause/resume); deterministic validation scripts as the quality gate; guardrails stated inside `SKILL.md` itself; `install-skill` command detects installed agents (`.claude/skills`, `.agents/skills`, `.pi/skills`, OpenClaw, …) and drops the folder in each.

## 2. Product arc (four acts, one narrative)

| Act | Name | What it does | Ships |
|---|---|---|---|
| **1** | **Compile** | Footprint → cited, contradiction-checked Business Memory (`fact`/`decision`/`playbook`/`learning`); queryable over local MCP | **Shipped** — Wed demo |
| **2** | **Interrogate** | The tool becomes the new hire and asks the 40 questions the docs don't answer; answers become memory entries; coverage score | **Shipped** — Thu |
| **3** | **Bottle / pour** | Whole-workspace bootstrapper: memory + CRM + Support + Docs + Projects + Starter Pack + pre-seeded Approvals Inbox + Bottle Report; `bottle pour` into a real OwnEverything workspace — and `pour` orchestrates the OE spin-up (docker/desktop/Render) so it's still one command | **Core shipped** (pour via MCP; docker/desktop orchestration post-event) — Fri |
| **4** | **Dry-run** | Simulate a week of operations at 100× speed against the compiled memory; humans are the approval bottleneck; postmortem report of gaps | Sat (stretch) |

If time collapses, Acts 1–2 + `pour` stand alone as a complete, differentiated entry. **Friday go/no-go gate:** dry-run never jeopardizes docs, video, or submission.

## 3. Why this wins the rubric

- **Business value (30%):** kills the universal agent-adoption blocker — cold start. Every team adopting agents has tools but no company context.
- **Market readiness (25%):** skill = copy a folder; CLI = `npx`; works on any public URL day one; pours into a real workspace via published MCP actions.
- **Technical execution (20%):** parallel extraction fan-out + contradiction/supersession checks + MCP server + Starter Pack generation + skill/CLI dual-driver architecture. DeepSeek V4.1 Flash is the engine, not a gimmick — the demo prints wall clock and token bill.
- **Presentation (20%):** live compile of OwnEverything itself (or Fireworks with permission), then a workspace that opens already populated.
- **Docs (5%):** README positioning table, ACCESS.md guardrails, this scope.

## 4. Competitive landscape (researched Dec 15, 2026)

| Category | Examples | Difference |
|---|---|---|
| Agent runtime memory | mem0 (70k★), cognee (34k★), claude-mem (123k★), engram (8.5k★) | Accumulate session memory; don't bootstrap company knowledge |
| LLM-compiled knowledge bases | **sage-wiki** (666★, MIT, Go), swarmvault (743★) | Wiki articles/concepts/edges — not typed business-operational entries, not a configured workspace, not a skill |
| Ontology-first KG builders | **ontosmith** (321★, MIT), Docs2KG | Ontology triples under your schema; requires Neo4j |
| "Company brain" | orkmind, CentralBrain, ai-native-company-brain (0–1★) | Concept validated, nobody executing |
| Decision extraction | *empty* (no results for "meeting transcripts to decisions", "decision log extraction") | The real gap |

**Positioning line:** *"sage-wiki compiles what your company knows into a wiki. This compiles what your company decided into a workspace an agent can act in."*

## 5. Architecture (components)

- **Footprint crawler** — public pages only: homepage, sitemap, `/pricing`, `/docs`, `/blog`, `/changelog`, `/careers`, `/customers`, `/faq`, GitHub org, status page. Polite, identified, rate-limited.
- **Shape classifier** — B2B SaaS / agency / DTC / marketplace → decides enabled apps + agent templates (Starter Pack skeleton).
- **Per-app seeders** — parallel fan-out extraction into each app's schema (memory, crm, support, docs, projects, agent drafter).
- **Checker passes** — contradiction detection, supersession detection (later decision reverses an earlier active one), staleness.
- **Epistemic layer** — every record badged `cited` (URL + anchor) / `inferred` (confidence + basis) / `gap`; whole bottle watermarked.
- **Review UI** — candidates land in a queue; nothing writes itself; accept/edit/reject per entry; contradictions shown side-by-side.
- **MCP server** — `memory.search`, `memory.get`, `memory.timeline`, `memory.contradictions`.
- **Bottle format** — portable archive: manifest + memory bundle (JSONL, frozen snapshot of OwnEverything's `CreateMemoryEntry` contract: `kind`, `title`, `body`, `scopeKind`, `scopeId`/`scopeLabel`, `tags` ≤30, `sourceKind: "external"`, `sourceRef`; plus compiler additions `citations[]` and `supersedes[]`) + per-app seed JSONL + Starter Pack config + report.
- **`pour` orchestrator** — detects/spins up OwnEverything (published containers, desktop, or Render deep-link), imports via OE MCP actions (`workspace.app.enable`, CRM/support/memory creates — the same path `pnpm preview:seed` proves in the monorepo), opens the browser at a populated workspace.
- **Storage:** SQLite + FTS5, single binary; no embeddings, no vector DB in v1.

## 6. Records populated in OwnEverything (per app)

| App | Records | Badge / rules |
|---|---|---|
| **Memory** | Entries of all four kinds; scope, tags, `sourceRef` = citation | cited / inferred / gap |
| **CRM** | Companies from customers page, case studies, integrations directory — real names + domains + citing profile note. Pipeline templates from pricing tiers. **No contacts ever** (PII rule); no fabricated deals in v0 | cited / inferred |
| **Support** | Tickets from FAQ + known issues in "answered-by-docs" state linking the doc; canned replies drafted from FAQ answers | cited |
| **Docs** | Pages in spaces, one per ingested doc section, source-linked | cited |
| **Projects** | From public roadmap/changelog → projects + tasks; careers → hiring project | inferred |
| **Agents / Automations** | Drafted role templates (inbound triage, onboarding) — disabled, land in Approvals Inbox for enabling | inferred |
| **Approvals Inbox** | The pour proposes every write; the first-run queue is the control-plane demo | — |
| **Starter Pack** | Enabled apps, workflow defaults, playbooks, agent roles | generated |

**Never populated:** contacts, emails, Billing/Outbound/Broadcast content, Ops alerts, any personal data.

## 7. Artifacts

```
npx company-in-a-bottle https://yourco.com
   ├─ live:  local review UI      (candidates stream in, accept/edit/reject)
   ├─ live:  local MCP server     (agents query it immediately)
   ├─ file:  report.html          (single self-contained static page)
   ├─ file:  yourco.bottle        (portable archive)
   └─ pour:  running OE workspace (optional destination)
```

- **`report.html`** — self-contained dossier: counts by kind/badge, decision timeline, contradictions side-by-side, gap list, Interrogation questions, every entry expandable with its citation. The shareable concierge/Booster artifact **and the fallback demo** if a live instance hiccups. Third-party bottles carry the watermark banner.
- **`yourco.bottle`** — plain-text, git-friendly, diffable archive (enables post-event drift-diffing without building it now).
- **The workspace** — after `pour`, a running OwnEverything that isn't empty.

Demo closes on the three artifacts side by side: *"The same company, three ways: readable, portable, runnable."*

## 8. HARD REQUIREMENTS — legal & ethical guardrails

Non-negotiable design constraints. (Not legal advice; counsel before commercializing.)

1. **Default is self.** Flagship use case: bottling your own company. Third-party bottling is clearly-labeled, private-by-default.
2. **Public, polite, identifiable crawling.** Public unauthenticated pages only. Never bypass logins, paywalls, CAPTCHAs. Honor robots.txt and `noindex`. Rate-limited; honest UA with contact URL; back off on 429. Prefer sitemaps/APIs.
3. **Facts, not copies.** Structured entries + short attributed quotes with source links; never wholesale verbatim reproduction.
4. **Companies, never people.** No individual names, emails, photos, or social profiles — even public ones. Scrub PII in the pipeline; no LinkedIn/social crawling; role-level info only.
5. **Third-party bottles are private sandboxes.** Never auto-publish. No gallery without consent. No logos — text names only. Watermark every third-party surface: *"UNOFFICIAL MIRROR — inferred from public sources. Not affiliated with, or endorsed by, the company. Contains model inference."*
6. **Epistemic honesty as liability defense.** Badges travel with every record; the Bottle Report leads with gaps; no guesses presented as fact.
7. **Review-before-write.** Seeder output lands in the review queue / Approvals Inbox; nothing writes itself.
8. **Documented opt-out.** robots-style directive + email contact in the repo; honored on request.
9. **Demo consent.** Demo targets: OwnEverything's own site, or Fireworks with permission asked in the Discord stream. Never a judge's or third company's site without asking.
10. **Marketing discipline.** No bottled third-party companies in marketing; gallery is own-company + consenting companies only.

## 9. Marketing leverage for OwnEverything

- **Public demo bottle of OwnEverything itself** — every visitor opens the product pre-filled.
- **The lead magnet inverts the funnel** — see your own company inside OwnEverything before committing to setup.
- **"Drop your URL, I'll bottle it" concierge** in the Buildathon Discord — volunteered consent, live demos, leads, Booster screenshots.
- **"Bottle of the day" Booster series** — wall-clock + token-bill stats each post.
- **The Interrogation questions as standalone content** — "The 40 questions your company's AI can't answer."
- Post-event: bottle-diff (monthly re-bottle → memory drift), consent-only gallery, export-existing-workspace → bottle, dry-run integration.

## 10. Buildathon day plan (Dec 15–20, MST)

| Day | Milestone |
|---|---|
| **Tue night** | Repo + README (positioning + legal framing) + ACCESS.md + SKILL.md + this scope; ask Fireworks in the 8 PM stream for demo-target blessing; claim Nexus Pro pass |
| **Wed** | Crawler + extraction fan-out + review queue → **7 PM Discord demo: compile a live URL → cited memory → MCP query**; 10 AM Booster post |
| **Thu** | Checker passes (contradiction/supersession), Interrogation mode, coverage score; Booster post #2 |
| **Fri** | Bottle: CRM/Support/Docs seeders + Starter Pack + Bottle Report + `bottle pour` into local OE; showcase; **go/no-go gate for dry-run** |
| **Sat** | Dry-run v0 (1 persona type, ~20 events, postmortem) if the gate passed; else polish |
| **Sun** | Demo video (own voice + required *"My favorite feature about Fireworks Nexus is…"* line), redacted Nexus Analytics/Savings screenshots from the registered account, docs, submit before Mon 07:59 UTC |

## 11. Buildathon compliance checklist

- Public repo `OwnEverythingAI/company-in-a-bottle`, history starting Dec 15, clean (no monorepo code copied; memory schema referenced and credited as prior work per rules §4).
- Built with Nexus; disclose AI assistance; keep redacted dashboard screenshots (models used, usage/spend in the build window, estimated savings) + a short note connecting Nexus activity to the project.
- Token count/spend/savings earn no judging points — verified Nexus use is the gate, not the score. Don't oversell stats.
- Project overview, builder/track info, demo video on HackerSquad, links accessible throughout judging.

## 12. Risks

- **Scope** — 19 apps is too many: v0 = Memory + CRM + Support + Docs + Projects + Starter Pack.
- **Demo dependency on running OE** — local docker/desktop; fallback = static `report.html`.
- **Inference quality on thin footprints** — an honest mostly-gap bottle is itself a fine demo of the epistemic layer.
- **Agent-driven extraction variability (skill mode)** — deterministic validation scripts + resumable state + review queue.
- **Skill-directory fragmentation** — installer detects and installs to each.
- **sage-wiki comparison** — met head-on with the differentiation table; Karpathy's LLM-wiki pattern credited as lineage.
- **Legal** — §8 is the answer; default-is-self is the structural fix.
