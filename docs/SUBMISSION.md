# Buildathon submission pack

Fireworks Ultra-Fast Buildathon · Startup Track · Open-weight only · deadline Mon Dec 21, 07:59 UTC (Sun Dec 20, 11:59 PM PST).

## Required materials checklist

- [ ] **Project overview** (draft below — paste into the submission)
- [ ] **Public GitHub repository** — https://github.com/OwnEverythingAI/company-in-a-bottle (history starts Dec 15, 2026, within the build window)
- [ ] **Demo video on HackerSquad** — real screen recording, own voice, required line *"My favorite feature about Fireworks Nexus is…"*; script in [DEMO.md](DEMO.md)
- [ ] **Builder and track information** — solo; Startup Track; coding agent: Fireworks Nexus; model option: open-weight only (DeepSeek V4.1 Flash)
- [ ] **Private Nexus usage proof** — redacted dashboard screenshot from the registered account: models used, usage/spend during the build window, estimated savings; plus a short note connecting Nexus activity to the project
- [ ] **Submit through HackerSquad** before the cutoff; keep a timestamped copy; verify links are accessible
- [ ] **AI assistance disclosure** — majority of the code written with AI coding assistance via Fireworks Nexus (also stated in NOTICE and README)
- [ ] **Prior work credited** — OwnEverything `CreateMemoryEntry` schema (Apache-2.0) referenced and credited; Karpathy LLM-wiki lineage / sage-wiki credited; rules §4 satisfied

## Project overview (draft)

**Company in a Bottle** — point it at a company's public footprint, get a working workspace that already knows that company.

Every team adopting AI agents hits the same cold start: the agent has tools but no company context — no idea what's been decided, what the playbooks are, what the company learned the hard way. Existing options are chatting with your wiki (uncited, unstructured) or hand-writing a CLAUDE.md. Company in a Bottle compiles the 200,000 words a company already wrote into structured, cited Business Memory in the time it takes to make coffee.

**How it works (four acts):**
1. **Compile** — a polite crawler reads public pages (or a local docs folder/transcripts), scrubs personal data, and fans out parallel extraction to DeepSeek V4.1 Flash on Fireworks (~1,200 tok/s). Output: typed `fact` / `decision` / `playbook` / `learning` entries, each badged `cited` / `inferred` / `gap`, with contradiction and supersession checks and a human review queue.
2. **Interrogate** — the tool becomes the new hire and asks the 40 questions the docs don't answer; a coverage score shows how much of onboarding the memory actually covers.
3. **Bottle / pour** — a self-contained HTML dossier, a portable `.bottle` archive, a local MCP server any agent can query, and `bottle pour` into an OwnEverything workspace via its published MCP actions (external writes pause in its Approvals Inbox — nothing writes itself).
4. **Dry run** — a simulated week of operations at 100× speed: synthetic events run against the compiled memory, the human is the approval bottleneck, and the postmortem lists the missing playbooks to fix first.

**Two ways to run:** bring your own agent (install the skill; no API key — your agent's model does the extraction) or direct inference (`BOTTLE_API_KEY`, or any OpenAI-compatible endpoint, including fully self-hosted).

**Guardrails are product design, not fine print:** public pages only; companies never people (the validator rejects emails/phones/social links); facts not copies (short attributed quotes); every record badged and review-gated; third-party bottles are private and watermarked. See ACCESS.md.

**Built with Fireworks Nexus on DeepSeek V4.1 Flash** — the zero-dependency Node implementation (crawler, schema validator, SQLite/FTS5 store, checker, review UI, HTML reports, stdio MCP server, MCP HTTP pour client, dry-run simulator, 25 tests) was built in one evening using Nexus. The same open-weight model powers the direct-inference driver.

**Limits a judge should know:** v1 has no embeddings/semantic search (FTS5 + kind/tag filters); extraction quality depends on the footprint (thin sites yield an honest, mostly-gap bottle); the live Fireworks run needs an API key (offline `bottle demo` uses a bundled deterministic mock); `pour` was tested against a mock MCP server implementing OwnEverything's documented contract, not yet against a live workspace.

## Nexus proof note (draft)

> Built the entire `company-in-a-bottle` repository with Fireworks Nexus using the open-weight DeepSeek V4.1 Flash option during the build window (Dec 15, 2026). Nexus was used for scaffolding, the full pipeline implementation (crawler, extractor, checker, review UI, reports, MCP server, pour client, dry-run), tests, and docs. Usage/spend during the build window is shown in the attached redacted dashboard screenshot; the same model powers the tool's direct-inference driver.
