---
name: company-in-a-bottle
description: Compile a company's public footprint (website, docs folder, meeting transcripts) into cited Business Memory — facts, decisions, playbooks, learnings — with contradiction and supersession checks, a shareable HTML report, an MCP server, and optional import into an OwnEverything workspace. Use when asked to "bottle" a company, compile company knowledge or business memory, extract decisions from docs or transcripts, or bootstrap a workspace from a public site.
---

# Company in a Bottle

## Trigger

The user wants to compile a company's public footprint into structured, cited Business Memory — to bootstrap an agent's company context, extract decisions from docs/transcripts, or seed an OwnEverything workspace.

## What you are building

A **bottle**: a portable miniature of a company. The output is typed memory entries — `fact`, `decision`, `playbook`, `learning` — every one badged and cited, plus a review queue, an HTML report, a JSONL bundle, and (optionally) a populated workspace.

You (the agent) are the extraction engine. The scripts in this skill are deterministic: they validate, store, render, and serve — they never call a model. Your job is the reading and the judgment.

## Hard rules — read before doing anything

These are non-negotiable. Violating any of them makes the output worthless.

1. **Public pages only.** Never log in, never bypass a paywall or CAPTCHA, never scrape behind authentication. Honor robots.txt and `noindex`. If a page is not publicly reachable, it is out of scope — record it as a gap instead.
2. **Companies, never people.** Do not record individual names, emails, photos, or social profiles — even public ones. Record role-level facts only ("the company has a Head of Support"). Never browse LinkedIn or personal social profiles.
3. **Facts, not copies.** Write extracted, restructured entries with short attributed quotes (a sentence at most) and a source link. Never reproduce pages or documents verbatim.
4. **Badge everything.** Every entry is `cited` (you can point to the exact source), `inferred` (state the basis and your confidence), or `gap` (the docs don't say). When unsure, it is a gap. Never present an inference as a fact.
5. **Default is self.** If the target company is not the user's own, remind them the bottle is a private, unofficial mirror — not affiliated with or endorsed by the company — and keep it private.
6. **Nothing writes itself.** All entries are *proposals* into the review queue until a human accepts them.

## Workflow

Work in small, resumable steps and write progress to `.bottle/state.json` after each step — context is finite; the workflow must survive interruption.

1. **Collect sources.** Ask for or discover: company URL(s), a docs folder, meeting transcripts. Run `scripts/crawl.mjs <url>` for web sources (polite, rate-limited) or point at a local folder. Prefer sitemaps.
2. **Classify the shape.** One pass: B2B SaaS / agency / DTC / marketplace? This decides which downstream records make sense (see `schemas/`).
3. **Extract in chunks.** For each source chunk, draft candidate entries following `schemas/memory-entry.schema.json`. Decisions get structure: what was decided, when, by whom (role, not name), rationale, alternatives rejected, and `supersedes` links to earlier decisions it reverses.
4. **Validate.** Run `scripts/validate.mjs` on your candidates; fix every rejection before proceeding.
5. **Check.** Cross-entry passes: contradictions (two active facts in conflict — show both citations side by side), supersessions (later decision reverses an earlier active one), staleness. Propose resolutions as review items, never auto-apply.
6. **Render.** `scripts/report.mjs` → `report.html`; `scripts/bundle.mjs` → `<company>.bottle` (manifest + memory JSONL + starter-pack.json + report.json).
7. **Serve (optional).** `scripts/mcp.mjs` starts a local MCP server exposing `memory.search`, `memory.get`, `memory.timeline`, `memory.contradictions`.
8. **Repo context (optional).** If run inside a repo, `scripts/context.mjs` generates a compiled `AGENTS.md` / `CLAUDE.md` from accepted entries.
9. **Pour (optional, only with explicit user request).** `scripts/pour.mjs` imports accepted records into an OwnEverything workspace via its MCP actions. Never pour un-reviewed or rejected entries. Never populate contacts, emails, or anything that can send money or messages.

## Review queue

Present candidates grouped by kind, contradictions side-by-side, and let the user accept / edit / reject each one. The user's edits always win. Only accepted entries appear in any artifact.

## Output summary

End with the three-artifact summary and the stats: sources read, entries proposed (by kind and badge), contradictions found, gaps listed, and the questions only the company can answer (the Interrogation list).

## Limits

Be upfront: this compiled the *public* company. Anything behind logins, anything private, and anything the public record doesn't say is a gap — and the gaps list is a feature, not a failure.
