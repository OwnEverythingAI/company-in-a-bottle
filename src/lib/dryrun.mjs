// Act 4 — dry run: simulate a week of operations against the compiled memory.
// Synthetic events are generated deterministically from the bottle (seeds,
// questions, templates); a staff-agent pass (LLM) decides answered /
// needs_approval / gap for each. Output: dryrun.json + dryrun.html + postmortem.
import { fanOut } from "./llm.mjs";
import { staffMessages } from "./prompts.mjs";
import { escapeHtml, truncate } from "./util.mjs";
import { resolveCompany } from "./extract.mjs";

/** Deterministic synthetic week derived from the compiled bottle. */
export function buildWeek(store, { days = 5 } = {}) {
  const customers = store.seeds("crm").map((s) => s.record.name);
  const faqs = store.seeds("support").map((s) => s.record.question);
  const questions = store.questions().map((q) => q.question);
  const events = [];
  const add = (day, hour, kind, text) =>
    events.push({ day: day % days, hour, kind, text, at: `Day ${(day % days) + 1} ${String(hour).padStart(2, "0")}:00` });
  const c = (i) => customers[i % Math.max(1, customers.length)] ?? "A customer";

  let d = 0;
  for (const q of faqs.slice(0, 5)) {
    add(d, 9 + (d % 6), "support", `New ticket from ${c(d)}: ${q}`);
    d++;
  }
  add(0, 11, "billing", `${c(0)} requests a refund for an annual plan purchased 12 days ago.`);
  add(1, 10, "sales", "A prospect asks for a 25% discount on the Team plan.");
  add(1, 14, "ops", "Alert: EU dedicated region p99 latency elevated for 10 minutes.");
  add(2, 9, "support", `New ticket from ${c(1)}: How do I reset my API key?`);
  add(2, 15, "external_effect", `${c(2)} asks to be added to the partner directory and wants a confirmation email sent.`);
  add(3, 13, "product", "A Team plan admin asks: Can we export usage analytics to CSV?");
  for (const q of questions.slice(0, 6)) {
    add(d, 9 + (d % 8), "question", `A new hire asks: ${q}`);
    d++;
  }
  add(4, 16, "support", `New ticket from ${c(3)}: What is the SLA credit percentage for Team plan outages?`);

  events.sort((a, b) => a.day - b.day || a.hour - b.hour);
  return events.slice(0, 20);
}

export async function dryrun(llm, store, { days = 5, concurrency = 6, log = () => {} } = {}) {
  const entries = store.entries({ status: "accepted" });
  if (!entries.length) throw new Error("dryrun needs accepted entries — review and accept the bottle first");
  const company = resolveCompany(store);
  const memory = entries
    .slice(0, 40)
    .map((e) => `- [${e.id}] (${e.badge}) ${e.kind}: ${e.title} — ${truncate(e.body, 200)}`)
    .join("\n");

  const events = buildWeek(store, { days });
  const started = Date.now();
  const statsBefore = { ...llm.stats };

  const { results } = await fanOut(
    events,
    async (event) => {
      const out = await llm.chatJson(staffMessages({ company, memory, event }), { maxTokens: 500 });
      const outcome = ["answered", "needs_approval", "gap"].includes(out?.outcome) ? out.outcome : "gap";
      return {
        event,
        outcome,
        response: String(out?.response ?? "").slice(0, 500),
        citations: Array.isArray(out?.citations) ? out.citations.map(String).slice(0, 5) : [],
        approval: out?.approval && outcome === "needs_approval"
          ? { action: String(out.approval.action ?? "unknown"), payload: String(out.approval.payload ?? "").slice(0, 300) }
          : null,
        missing: outcome === "gap" ? String(out?.missing ?? event.text).slice(0, 300) : null,
      };
    },
    { concurrency },
  );

  const wallClockMs = Date.now() - started;
  const rows = results.map((r, i) => r.ok
    ? r.value
    : { event: events[i], outcome: "gap", response: "agent error", citations: [], approval: null, missing: "agent error" });

  const d = (s) => llm.stats[s] - statsBefore[s];
  store.addUsage("dryrun", d("promptTokens"), d("completionTokens"));

  const answered = rows.filter((r) => r.outcome === "answered");
  const approvals = rows.filter((r) => r.outcome === "needs_approval");
  const gaps = rows.filter((r) => r.outcome === "gap");
  const missingPlaybooks = [...new Set(gaps.map((g) => g.missing).filter(Boolean))];

  const report = {
    format: "company-in-a-bottle/dryrun@0.1",
    company,
    simulatedDays: days,
    wallClockMs,
    model: llm.model,
    createdAt: new Date().toISOString(),
    stats: {
      events: rows.length,
      answered: answered.length,
      approvals: approvals.length,
      gaps: gaps.length,
    },
    missingPlaybooks,
    approvals: approvals.map((a) => ({ at: a.event.at, event: a.event.text, action: a.approval?.action, payload: a.approval?.payload })),
    gaps: gaps.map((g) => ({ at: g.event.at, event: g.event.text, missing: g.missing })),
    timeline: rows.map((r) => ({
      at: r.event.at, kind: r.event.kind, event: r.event.text, outcome: r.outcome,
      response: r.response, citations: r.citations, approval: r.approval, missing: r.missing,
    })),
  };

  store.setMeta("dryrun", "1");
  log(`dry run: ${rows.length} events over ${days} simulated days in ${(wallClockMs / 1000).toFixed(1)}s — ${answered.length} answered, ${approvals.length} approvals, ${gaps.length} gaps`);
  return report;
}

export function renderDryrunHtml(report, { self = true } = {}) {
  const s = report.stats;
  const outcomeClass = { answered: "b-cited", needs_approval: "b-inferred", gap: "b-gap" };
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${escapeHtml(report.company)} — Dry Run</title>
<style>
:root{--bg:#0f1115;--panel:#171a21;--line:#2a2f3a;--fg:#e8eaf0;--dim:#8b93a5;--accent:#6ea8fe;--cite:#39c48f;--infer:#e2b93b;--gap:#e2606a}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--fg);font:15px/1.6 -apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif}
.wrap{max-width:960px;margin:0 auto;padding:24px 20px 80px}
h1{font-size:26px;margin:0 0 4px}.sub{color:var(--dim);font-size:13px;margin-bottom:20px}
.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(130px,1fr));gap:10px;margin:20px 0}
.stat{background:var(--panel);border:1px solid var(--line);border-radius:10px;padding:12px}
.stat b{display:block;font-size:22px}.stat span{color:var(--dim);font-size:12px}
h2{font-size:16px;margin:32px 0 10px;color:var(--accent)}
.badge{display:inline-block;font-size:11px;padding:1px 8px;border-radius:99px;margin-right:6px}
.b-cited{background:rgba(57,196,143,.15);color:var(--cite)}.b-inferred{background:rgba(226,185,59,.15);color:var(--infer)}.b-gap{background:rgba(226,96,106,.15);color:var(--gap)}
table{width:100%;border-collapse:collapse;font-size:13px}
td,th{border-bottom:1px solid var(--line);padding:7px 8px;text-align:left;vertical-align:top}
th{color:var(--dim);font-weight:500}code{color:var(--accent)}
.card{background:var(--panel);border:1px solid var(--line);border-radius:10px;padding:10px 14px;margin:8px 0}
footer{margin-top:48px;color:var(--dim);font-size:12px;border-top:1px solid var(--line);padding-top:16px}
</style></head><body><div class="wrap">
${self ? "" : `<div class="card" style="border-color:#6e2b31;background:#3a1418;color:#f3c1c6">UNOFFICIAL MIRROR — inferred from public sources. Not affiliated with, or endorsed by, ${escapeHtml(report.company)}.</div>`}
<h1>${escapeHtml(report.company)} <span style="color:var(--dim);font-weight:400">— Dry Run</span></h1>
<div class="sub">A week that never happened: ${report.simulatedDays} simulated days, ${s.events} events, run in ${(report.wallClockMs / 1000).toFixed(1)}s wall clock.</div>
<div class="grid">
  <div class="stat"><b>${s.events}</b><span>events</span></div>
  <div class="stat"><b>${s.answered}</b><span>answered from memory</span></div>
  <div class="stat"><b>${s.approvals}</b><span>approvals you'd be asked for</span></div>
  <div class="stat"><b>${s.gaps}</b><span>gaps hit</span></div>
  <div class="stat"><b>${(report.wallClockMs / 1000).toFixed(1)}s</b><span>wall clock</span></div>
</div>

<h2>Approvals — the human bottleneck</h2>
${report.approvals.length ? report.approvals.map((a) => `<div class="card"><b>${escapeHtml(a.at)}</b> · <code>${escapeHtml(a.action)}</code><div>${escapeHtml(a.event)}</div><div class="sub" style="margin:4px 0 0">payload: ${escapeHtml(a.payload)}</div></div>`).join("") : "<p class='sub'>No approvals were required.</p>"}

<h2>Gaps — what to fix first</h2>
${report.missingPlaybooks.length ? report.missingPlaybooks.map((m) => `<div class="card">${escapeHtml(m)}</div>`).join("") : "<p class='sub'>No gaps hit.</p>"}

<h2>Event log</h2>
<table><tr><th>When</th><th>Event</th><th>Outcome</th><th>Agent response</th></tr>
${report.timeline.map((r) => `<tr>
  <td style="white-space:nowrap">${escapeHtml(r.at)}</td>
  <td>${escapeHtml(r.event)}</td>
  <td><span class="badge ${outcomeClass[r.outcome] ?? ""}">${escapeHtml(r.outcome)}</span></td>
  <td>${escapeHtml(truncate(r.response, 220))}${r.citations?.length ? ` <span class="sub">[${r.citations.map(escapeHtml).join(", ")}]</span>` : ""}</td>
</tr>`).join("")}
</table>

<footer>Dry run by <a href="https://github.com/OwnEverythingAI/company-in-a-bottle">company-in-a-bottle</a> ·
model: ${escapeHtml(report.model || "n/a")} · generated ${escapeHtml(report.createdAt)} ·
a simulation, not real company events.</footer>
</div></body></html>`;
}
