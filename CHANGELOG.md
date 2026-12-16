# Changelog

## 0.1.0 — 2026-12-15

Initial implementation, built during the Fireworks Ultra-Fast Buildathon (Dec 14–20, 2026) with Fireworks Nexus on DeepSeek V4.1 Flash.

### Added

- **Compile (Act 1)** — polite web crawler (robots.txt, `bottle: off` opt-out, sitemap, seed paths, rate limits, identifiable user agent) and local folder/transcript ingest; PII scrubber; chunking with source anchors.
- **Extraction** — shape classifier and parallel structured-output fan-out via any OpenAI-compatible endpoint (Fireworks by default); schema validation with epistemic badges (`cited` / `inferred` / `gap`) and the companies-never-people PII rule; skill-mode candidate ingest (`bottle ingest`).
- **Checks** — deterministic contradiction/supersession candidate pairs plus optional LLM adjudication with `supersedes` lineage.
- **Review** — local web review queue: accept / edit / reject per entry, conflicts side by side; CLI accept/reject for scripted runs.
- **Interrogate (Act 2)** — the 40 questions the docs don't answer, plus a coverage score.
- **Bottle / pour (Act 3)** — `report.html` self-contained dossier, `<company>.bottle/` portable archive (manifest, `memory.jsonl`, per-app seeds, `starter-pack.json`, report, dry-run), `AGENTS.md`/`CLAUDE.md` context generator, stdio MCP server (`memory.search` / `get` / `timeline` / `contradictions`), and `bottle pour` into an OwnEverything workspace via its MCP HTTP transport (`POST /api/mcp`, Bearer auth, `pending_approval` aware).
- **Dry run (Act 4)** — synthetic week of operations (deterministic event generation from the bottle), staff-agent pass deciding answered / needs_approval / gap, and a postmortem report (`dryrun.json`, `dryrun.html`).
- **Skill** — installable agent skill (`skills/company-in-a-bottle/SKILL.md`) and `bottle install-skill` for detected agent directories.
- **Offline demo** — `bottle demo` runs the whole pipeline on the bundled fixture with a deterministic mock model (no API key).
- **Tests** — 25 passing (`node:test`): unit tests for text/PII/schema/robots/store and a full end-to-end integration test (crawl → extract → check → review → interrogate → seeds → dry-run → report → bundle → MCP → pour).
- **CI** — GitHub Actions on Node 24/26 including an offline demo smoke test.
