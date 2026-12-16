# Demo runbook & video script

## Wednesday 7 PM MST — Discord early-demo runbook (live, ~5 minutes)

**Prep (5 min before):**
- OwnEverything workspace running locally (`docker compose up -d` in `owneverything`, or the Desktop app), an agent credential issued (`workspace.agentCredential.issue` → `oe_agent_...`).
- Terminal 1: `BOTTLE_API_KEY=... node src/cli.mjs https://owneverything.dev --self` (or the live site URL).
- Browser tabs ready: review UI (`http://127.0.0.1:4317`), report.html, OwnEverything `/memory`.
- MCP client config pointed at `node src/cli.mjs serve --dir <dir>` (Claude Code / Nexus / any MCP client).

**Run of show:**
1. (30s) The problem: "Every team adopting agents hits the same cold start — tools, no company context. Sign-up forms ask you to describe your company. This one already read it."
2. (60s) Run the compile live. Point out: PII scrub (it strips the press email/phone), chunking, the review queue filling in.
3. (45s) Review UI: accept a decision, show a contradiction pair side by side with both citations.
4. (60s) MCP query: ask the connected agent "What has this company decided about pricing?" — cited answers, timeline with supersession.
5. (60s) `bottle pour --url http://127.0.0.1:4174/api/mcp --token oe_agent_...` → show entries landing in `/memory` (and any `pending_approval` sitting in the Approvals Inbox).
6. (30s) Close: three artifacts side by side — report.html (readable), `*.bottle/` (portable), workspace (runnable). "Where this memory lives, gets governed, and gets acted on: OwnEverything."

**Fallbacks:** if OE hiccups, show `report.html` + the dry-run report; if the crawl is slow, `bottle demo` runs the whole pipeline offline in 2 seconds.

## Sunday — Demo video script (real screen recording, own voice, required line)

Requirements: real screen recording, **your own voice** (no AI voice/video), required line **"My favorite feature about Fireworks Nexus is…"**, show a real input, show specific Nexus usage. Target length 3–4 minutes.

| Beat | Time | Script / on-screen |
|---|---|---|
| Hook | 0:00–0:20 | "Every company that adopts AI agents hits the same wall: the agent has tools but no idea what your company has decided. Sign-up forms ask you to describe your company. This one already read it." |
| Run on real input | 0:20–1:10 | `bottle https://<real site> --self` — live crawl, extraction fan-out, wall-clock + token bill printed. "Built on the same open-weight model that built it: DeepSeek V4.1 Flash at about 1,200 tokens a second through Fireworks." |
| Review + citations | 1:10–1:40 | Review UI: accept/edit, contradiction pair side by side; report.html decision timeline. |
| MCP | 1:40–2:10 | `bottle serve` — agent queries the memory over MCP, cited answer, supersession shown. |
| Bottle + pour | 2:10–2:50 | `bottle pour` into OwnEverything; entries land in `/memory`; a `pending_approval` waits in the Approvals Inbox — "nothing writes itself." |
| Dry run | 2:50–3:20 | `bottle dryrun` — a week of operations in seconds; approvals bottleneck + gaps hit; postmortem. |
| Nexus + required line | 3:20–3:50 | Show the Nexus session (dashboard/analytics screenshot), the prompt → build loop. "**My favorite feature about Fireworks Nexus is** how fast the open-weight Flash model lets me iterate — this whole pipeline was built in one evening." |
| Close | 3:50–4:00 | Three artifacts side by side: readable, portable, runnable. "company-in-a-bottle — Apache-2.0, link in the repo." |

**Nexus proof to capture before recording:** redacted dashboard screenshot showing models used and usage/spend during the build window + estimated savings; a short note connecting Nexus activity to the project (see [SUBMISSION.md](SUBMISSION.md)).
