# Company in a Bottle

**Point it at a company's public footprint — get a working workspace that already knows that company.**

> Sign-up forms ask you to describe your company. This one already read it.

A *ship in a bottle* is a complete, inspectable miniature of something too big to carry. `company-in-a-bottle` compiles a company's public shape — website, docs, changelog, customers page, careers, meeting transcripts — into a portable, runnable miniature: cited Business Memory, a decision timeline, contradiction checks, and a seeded workspace any AI agent can act in.

Every team adopting AI agents hits the same cold start: the agent has tools but no context — no idea what's been decided, what the playbooks are, what the company learned the hard way. Existing options are chatting with your wiki or hand-writing a `CLAUDE.md`. Nobody compiles the 200,000 words you already wrote into the structured memory your agent needs — with citations — in the time it takes to make coffee.

## Status

**All four acts implemented**: compile, interrogate, bottle/pour, and dry-run — crawler with robots.txt + PII scrubbing, schema-validated extraction, contradiction/supersession checks, review UI, self-contained HTML report, portable `.bottle` bundle, stdio MCP server, `AGENTS.md`/`CLAUDE.md` context generation, `bottle pour` into OwnEverything via its MCP HTTP transport (writes that hit the workspace's approval policy land in its Approvals Inbox — by design), and a dry-run simulator with postmortem. 25 tests pass (`npm test`). Zero npm dependencies (Node ≥ 24: built-in SQLite + FTS5).

Built in the open during the [Fireworks Ultra-Fast Buildathon](https://ultra-fast-buildathon.fireworks.ai) (Dec 14–20, 2026). See [SCOPE.md](SCOPE.md) for the full plan and [CHANGELOG.md](CHANGELOG.md). The guardrails below are enforced by the code, not just promised.

## Quick start

```bash
# Zero-key demo: full pipeline on the bundled fixture with a mock model
npx company-in-a-bottle demo

# Direct mode — Fireworks API key (or any OpenAI-compatible --endpoint)
BOTTLE_API_KEY=... npx company-in-a-bottle https://yourco.com --self

# Or bottle your own repo's docs folder, no network crawl needed
npx company-in-a-bottle ./docs --self

# Skill mode — no API key: your own agent does the extraction
npx company-in-a-bottle install-skill      # or copy skills/company-in-a-bottle into your agent's skills dir
# then ask your agent: "bottle this repo"

# After review:
npx company-in-a-bottle interrogate        # the 40 questions your docs don't answer
npx company-in-a-bottle report && npx company-in-a-bottle bundle
npx company-in-a-bottle dryrun             # simulate a week of operations at 100× speed
npx company-in-a-bottle serve              # local MCP server over stdio
npx company-in-a-bottle context            # AGENTS.md / CLAUDE.md from accepted entries
npx company-in-a-bottle pour --url https://<workspace>/api/mcp --token <credential>
```

Every artifact also works standalone: `report.html` and `dryrun.html` are self-contained dossiers, `<company>.bottle/` is a diffable JSONL archive, and the MCP server answers any client.

### Command reference

| Command | What it does |
|---|---|
| `bottle <url-or-folder>` | Full compile: crawl → classify → extract → check → seeds → review → report + bundle |
| `bottle demo` | Offline end-to-end run on `fixtures/sample-company` with the bundled mock model |
| `bottle crawl` / `bottle chunks` | Crawl only / print stored chunks as JSON (skill-mode building blocks) |
| `bottle ingest <file.jsonl>` | Validate + add candidate entries (skill mode or hand-written) |
| `bottle check [--adjudicate]` | Contradiction + supersession candidates (optional LLM adjudication) |
| `bottle review` | Local web review queue (accept/edit/reject; conflicts side by side) |
| `bottle accept --all` / `bottle reject <ids>` | Scripted review |
| `bottle interrogate` | The 40 questions + coverage score |
| `bottle seeds` | CRM / Support / Docs / Projects seed records |
| `bottle report` / `bottle bundle` | `report.html` / `<company>.bottle/` archive |
| `bottle dryrun` | Simulated week: `dryrun.json` + `dryrun.html` postmortem |
| `bottle serve` | Stdio MCP server (`memory.search/get/timeline/contradictions`) |
| `bottle context` | Write `AGENTS.md` / `CLAUDE.md` from accepted entries |
| `bottle pour --url <mcp-url> [--token]` | Import accepted entries into OwnEverything |
| `bottle install-skill [--all]` | Install the skill into detected agent directories |
| `bottle stats` | Counts, badges, coverage, usage |

## How it works

Four acts, one narrative — each independently useful:

| Act | Command | What you get |
|---|---|---|
| **1. Compile** | `bottle <url-or-folder>` | Cited `fact` / `decision` / `playbook` / `learning` entries, contradiction + supersession checks, a local MCP server your agent queries immediately |
| **2. Interrogate** | `bottle interrogate` | The 40 questions your docs don't answer; answers become memory entries; a coverage score |
| **3. Bottle** | `bottle pour` | Memory + CRM + Support + Docs + Projects + a Starter Pack, imported into a real [OwnEverything](https://github.com/OwnEverythingAI/owneverything) workspace via its MCP actions |
| **4. Dry-run** | `bottle dryrun` | A simulated week of operations at 100× speed; you're the approval bottleneck; a postmortem of the gaps (`dryrun.html`) |

```
npx company-in-a-bottle https://yourco.com
   ├─ live:  local review UI       (candidates stream in; nothing writes itself)
   ├─ live:  local MCP server      (memory.search / memory.timeline / …)
   ├─ file:  report.html           (single self-contained dossier, shareable)
   ├─ file:  yourco.bottle         (portable archive: JSONL + starter pack + report)
   └─ pour:  OwnEverything workspace (optional destination)
```

## Powering it — bring your own model

The deterministic core (validation, checks, storage, rendering, MCP, import) never calls a model. The LLM work comes from one of two drivers:

| Driver | How | For |
|---|---|---|
| **Your own agent** (default) | Install the skill and ask your coding agent to run it — the agent's own model does the extraction. No API key, no billing. | Zero-friction, repo-native use |
| **Direct inference** | `BOTTLE_API_KEY` (or any OpenAI-compatible `--endpoint`, including fully self-hosted) | Deterministic parallel fan-out for large corpora |

Both drivers share one core, one schema, and one output format.

## What it never does

The guardrails ([ACCESS.md](ACCESS.md)) are design constraints, not fine print:

- **Public pages only** — no logins, no paywalls, no CAPTCHA bypassing; robots.txt and rate limits honored.
- **Companies, never people** — no individual names, emails, photos, or social profiles, even public ones. Ever.
- **Facts, not copies** — extracted entries with short attributed quotes and source links; never wholesale reproduction of a site.
- **Nothing writes itself** — every record is proposed into a review queue first.
- **Epistemic honesty** — every record is badged `cited` (URL + anchor), `inferred` (confidence + basis), or `gap`. Third-party bottles are private by default and watermarked: *unofficial inference from public sources, not affiliated or endorsed*.
- **Default is self** — the flagship use case is bottling *your own* company.

## How this differs

| | company-in-a-bottle | LLM-compiled wikis (e.g. sage-wiki) | ontology builders (e.g. ontosmith) | agent memory (mem0, cognee, claude-mem) |
|---|---|---|---|---|
| Output | Typed business memory + a configured workspace | Interlinked wiki articles + graph edges | Ontology-governed triples | Session memory |
| Decision lineage (`supersedes`) | First-class | Bi-temporal edges | — | — |
| Review before write | Per-entry queue | Entity merges + trust quarantine | Ontology approval | n/a |
| Portable output | `.bottle` archive (JSONL, diffable, importable) | Own store | Neo4j | Own store |
| Runs as | `npx` CLI **or a skill your agent loads** | Go binary | Python + Neo4j | varies |

sage-wiki compiles what your company *knows* into a wiki. company-in-a-bottle compiles what your company *decided* into memory an agent can act on. (The LLM-compiled wiki pattern originates with [Andrej Karpathy](https://x.com/karpathy/status/2039805659525644595) — happy lineage to be part of.)

## OwnEverything

Bottles pour into [OwnEverything](https://github.com/OwnEverythingAI/owneverything) — the open-source, self-hostable business system of record and human control plane — through its published MCP actions, using a frozen snapshot of its Business Memory entry schema ([prior work](NOTICE), credited). OwnEverything is where this memory lives, gets governed, and gets acted on. The compiler is fully useful without it.

## Credit and construction

Brand-new project built during the Fireworks Ultra-Fast Buildathon, Dec 14–20, 2026, using [Fireworks Nexus](https://fireworks.ai) with the open-weight **DeepSeek V4.1 Flash** model — which also powers the direct-inference driver at ~1,200 tok/s. Substantial prior work and third-party contributions are credited in [NOTICE](NOTICE).

More docs: [demo runbook & video script](docs/DEMO.md) · [buildathon submission pack](docs/SUBMISSION.md) · [marketing kit](docs/MARKETING.md) · [changelog](CHANGELOG.md) · [example output](examples/)

## License

[Apache-2.0](LICENSE). Usage guidelines in [ACCESS.md](ACCESS.md).
