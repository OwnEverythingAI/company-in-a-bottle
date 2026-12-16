---
name: company-in-a-bottle
description: Compile a company's public footprint (website, docs folder, meeting transcripts) into cited Business Memory — facts, decisions, playbooks, learnings — with contradiction and supersession checks, a shareable HTML report, an MCP server, and optional import into an OwnEverything workspace. Use when asked to "bottle" a company, compile company knowledge or business memory, extract decisions from docs or transcripts, or bootstrap a workspace from a public site.
---

# Company in a Bottle

## Trigger

The user wants to compile a company's public footprint into structured, cited Business Memory — to bootstrap an agent's company context, extract decisions from docs or transcripts, or seed an OwnEverything workspace.

## What you are building

A **bottle**: a portable miniature of a company. The output is typed memory entries — `fact`, `decision`, `playbook`, `learning` — every one badged and cited, plus a review queue, an HTML report, a JSONL bundle, and (optionally) a populated workspace.

You (the agent) are the extraction engine in this skill. The `bottle` CLI (`npx company-in-a-bottle` or `node <repo>/src/cli.mjs`) is the deterministic half: it crawls, validates, stores, renders, serves, and imports — it never calls a model. Your job is the reading and the judgment.

## Hard rules — read before doing anything

These are non-negotiable. Violating any of them makes the output worthless. The CLI's validator enforces most of them; follow them anyway.

1. **Public pages only.** Never log in, never bypass a paywall or CAPTCHA, never scrape behind authentication. If a page is not publicly reachable, record it as a gap instead. The CLI's crawler honors robots.txt and the `bottle: off` opt-out.
2. **Companies, never people.** Do not record individual names, emails, phones, photos, or social profiles — even public ones. Refer to roles only ("a Head of Support"). Never browse LinkedIn or personal social profiles. The validator rejects entries containing emails, phones, or personal social links.
3. **Facts, not copies.** Write extracted, restructured entries with short attributed quotes (one sentence, ≤400 chars) and a source link. Never reproduce pages or documents verbatim.
4. **Badge everything.** Every entry is `cited` (point to the exact source + quote), `inferred` (state the basis in a citation, include `confidence` 0–1), or `gap` (write `question`, the thing only the company can answer). When unsure, use `gap`.
5. **Default is self.** If the target company is not the user's own, remind them the bottle is a private, unofficial mirror — not affiliated with or endorsed by the company — and keep it private.
6. **Nothing writes itself.** All entries are *proposals* in the review queue until a human accepts them.

## Workflow

Work in small steps. The pipeline is resumable: state lives in `.bottle/` (SQLite), so every command can be interrupted and resumed.

1. **Crawl.** `bottle crawl <url-or-folder>` — fetches public pages (or ingests a docs folder / transcripts), scrubs contact details, and chunks everything with source anchors. No model needed.
2. **Read the chunks.** `bottle chunks --unprocessed` prints stored chunks as JSON with `anchor`, `title`, `text`. Read them in batches (they can be long — read selectively with the source URLs as your guide).
3. **Draft entries per chunk.** Write candidate entries as JSONL following `schemas/memory-entry.schema.json` (kinds: fact/decision/playbook/learning; badges: cited/inferred/gap). Decisions get `decidedAt` (YYYY-MM-DD) and, when the source says so, `supersedes` pointing at the earlier decision's entry id. Save to `candidates.jsonl` as you go.
4. **Ingest + validate.** `bottle ingest candidates.jsonl` — the validator rejects anything violating the schema, the epistemic rules, or the PII rule. Fix rejects and re-ingest until clean.
5. **Check.** `bottle check` finds candidate contradiction/supersession pairs (term-overlap heuristics). Review each candidate pair yourself against both sources; confirm real conflicts, and record `supersedes` links via `bottle accept` edits or by telling the user. If a direct-inference model is configured (`BOTTLE_API_KEY`), `bottle check --adjudicate` adjudicates for you.
6. **Human review.** `bottle review` opens the review queue (accept / edit / reject per entry, conflicts side by side). Nothing is final until a human — or the user explicitly — accepts. For scripted use: `bottle accept --all` or `bottle accept <ids…>`.
7. **Interrogate.** `bottle interrogate` (needs a model) or do it yourself: read the accepted entries and write the questions a new hire needs answered that the memory doesn't answer — at most 40, tagged by area (support/pricing/sales/operations/product/people/legal). Each answer the user gives becomes a new `cited` entry with sourceRef "interrogation answer".
8. **Render.** `bottle report` → `report.html` (self-contained dossier) and `bottle bundle` → `<company>.bottle/` (manifest + memory.jsonl + seeds + starter-pack.json + report).
9. **Serve (optional).** `bottle serve` runs a local stdio MCP server (`memory.search`, `memory.get`, `memory.timeline`, `memory.contradictions`) over the accepted entries — the user can point any MCP client at it immediately.
10. **Repo context (optional).** `bottle context` writes `AGENTS.md` / `CLAUDE.md` compiled from the accepted entries, so coding agents in that repo get the company's facts, decisions, playbooks and open questions automatically.
11. **Pour (optional, only with explicit user request).** `bottle pour --url https://<workspace>/api/mcp [--token <credential>]` imports accepted entries into an OwnEverything workspace via `memory.entry.create`. Entries that hit the workspace's approval policy return `pending_approval` and wait in its Approvals Inbox — that's by design. Never pour un-reviewed or rejected entries. Never populate contacts, emails, or anything that can send money or messages.

## Review queue

Present candidates grouped by kind, contradictions side-by-side, and let the user accept / edit / reject. The user's edits always win. Only accepted entries appear in any artifact.

## Output summary

End with the three-artifact summary and the stats: sources read, entries accepted (by kind and badge), conflicts confirmed, gaps listed, and the questions only the company can answer.

## Limits

Be upfront: this compiled the *public* company. Anything behind logins, anything private, and anything the public record doesn't say is a gap — and the gaps list is a feature, not a failure.
