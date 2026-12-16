// report.html renderer: a single self-contained static dossier page.
import { escapeHtml, truncate, slugify } from "./util.mjs";
import { coverageScore } from "./interrogate.mjs";
import { starterPackFor } from "./seeds.mjs";

export function renderReport(store) {
  const company = store.getMeta("company") || "The company";
  const self = store.getMeta("self") === "1";
  const shape = store.getMeta("shape") || "other";
  const target = store.getMeta("target") || "";
  const entries = activeEntries(store);
  const counts = tally(entries);
  const questions = store.questions();
  const coverage = coverageScore(store);
  const confirmedChecks = store.checks({ status: "confirmed" });
  const totals = store.usageTotals();
  const durationMs = Number(store.getMeta("durationMs") || 0);

  const banner = self ? "" : `
  <div class="banner">UNOFFICIAL MIRROR — inferred from public sources.
    Not affiliated with, or endorsed by, ${escapeHtml(company)}. Contains model inference.</div>`;

  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${escapeHtml(company)} — Bottle Report</title>
<style>
:root{--bg:#0f1115;--panel:#171a21;--line:#2a2f3a;--fg:#e8eaf0;--dim:#8b93a5;--accent:#6ea8fe;--cite:#39c48f;--infer:#e2b93b;--gap:#e2606a}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--fg);font:15px/1.6 -apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif}
.wrap{max-width:900px;margin:0 auto;padding:24px 20px 80px}
.banner{background:#3a1418;border:1px solid #6e2b31;color:#f3c1c6;padding:10px 14px;border-radius:8px;font-size:13px;margin-bottom:20px}
h1{font-size:26px;margin:0 0 4px}.sub{color:var(--dim);font-size:13px;margin-bottom:24px}
.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(120px,1fr));gap:10px;margin:20px 0}
.stat{background:var(--panel);border:1px solid var(--line);border-radius:10px;padding:12px}
.stat b{display:block;font-size:22px}.stat span{color:var(--dim);font-size:12px}
h2{font-size:16px;margin:36px 0 10px;color:var(--accent)}
.badge{display:inline-block;font-size:11px;padding:1px 8px;border-radius:99px;margin-right:6px;vertical-align:1px}
.b-cited{background:rgba(57,196,143,.15);color:var(--cite)}.b-inferred{background:rgba(226,185,59,.15);color:var(--infer)}.b-gap{background:rgba(226,96,106,.15);color:var(--gap)}
details{background:var(--panel);border:1px solid var(--line);border-radius:10px;margin:8px 0;padding:10px 14px}
summary{cursor:pointer;font-weight:600}.meta{color:var(--dim);font-size:12px;margin:4px 0 8px}
.cite{color:var(--dim);font-size:13px;border-left:2px solid var(--line);padding-left:10px;margin-top:8px}
.cite a{color:var(--cite);text-decoration:none}.cite q{color:#b6bdc9}
.pair{display:grid;grid-template-columns:1fr 1fr;gap:10px}
.pair details{margin:0}
.timeline{border-left:2px solid var(--line);margin-left:8px;padding-left:18px}
.timeline .when{color:var(--dim);font-size:12px}
.q{background:var(--panel);border:1px solid var(--line);border-radius:8px;padding:8px 12px;margin:6px 0}
.q .area{color:var(--accent);font-size:12px}
footer{margin-top:48px;color:var(--dim);font-size:12px;border-top:1px solid var(--line);padding-top:16px}
a{color:var(--accent)}
@media(max-width:700px){.pair{grid-template-columns:1fr}}
</style></head><body><div class="wrap">
${banner}
<h1>${escapeHtml(company)} <span style="color:var(--dim);font-weight:400">— Bottle Report</span></h1>
<div class="sub">Compiled ${escapeHtml(new Date().toISOString().slice(0, 16).replace("T", " "))} UTC ·
  shape: <b>${escapeHtml(shape)}</b> · target: ${escapeHtml(truncate(target, 80))}</div>

<div class="grid">
  <div class="stat"><b>${entries.length}</b><span>entries (active)</span></div>
  <div class="stat"><b>${counts.cited}</b><span>cited</span></div>
  <div class="stat"><b>${counts.inferred}</b><span>inferred</span></div>
  <div class="stat"><b>${questions.length}</b><span>open questions</span></div>
  <div class="stat"><b>${coverage.percent}%</b><span>coverage</span></div>
  <div class="stat"><b>${(durationMs / 1000).toFixed(1)}s</b><span>wall clock</span></div>
</div>

<h2>Decision timeline</h2>
${timeline(entries) || "<p class='sub'>No decisions extracted.</p>"}

<h2>Entries</h2>
${kindSection("fact", "Facts", entries)}
${kindSection("decision", "Decisions", entries)}
${kindSection("playbook", "Playbooks", entries)}
${kindSection("learning", "Learnings", entries)}

<h2>Contradictions &amp; supersessions</h2>
${checkPairs(store, confirmedChecks) || "<p class='sub'>No conflicts detected between extracted entries.</p>"}

<h2>Questions only the company can answer</h2>
${questions.length ? questions.map((q) =>
    `<div class="q"><div class="area">${escapeHtml(q.area)}</div>${escapeHtml(q.question)}</div>`).join("")
  : "<p class='sub'>Interrogation not run yet: <code>bottle interrogate</code></p>"}

<h2>Starter Pack (draft)</h2>
${starterPackSummary(starterPackFor(shape))}

<footer>
  Compiled by <a href="https://github.com/OwnEverythingAI/company-in-a-bottle">company-in-a-bottle</a> ·
  model: ${escapeHtml(store.getMeta("model") || "n/a")} ·
  ${totals.calls} model calls, ${totals.promptTokens + totals.completionTokens} tokens ·
  badges: <span class="badge b-cited">cited</span>=traceable to source,
  <span class="badge b-inferred">inferred</span>=model inference,
  <span class="badge b-gap">gap</span>=unanswered question.
  Import into OwnEverything with <code>bottle pour</code>.
</footer>
</div></body></html>`;
}

function activeEntries(store) {
  const accepted = store.entries({ status: "accepted" });
  if (accepted.length) return accepted;
  return store.entries().filter((e) => e.status !== "rejected");
}

function tally(entries) {
  const t = { cited: 0, inferred: 0, gap: 0 };
  for (const e of entries) t[e.badge] = (t[e.badge] ?? 0) + 1;
  return t;
}

function timeline(entries) {
  const decisions = entries
    .filter((e) => e.kind === "decision")
    .sort((a, b) => String(a.decidedAt ?? "").localeCompare(String(b.decidedAt ?? "")));
  if (!decisions.length) return "";
  return `<div class="timeline">${decisions.map((d) => `
    <div style="margin:10px 0">
      <div class="when">${escapeHtml(d.decidedAt ?? "date unknown")}</div>
      <span class="badge b-${d.badge}">${d.badge}</span> <b>${escapeHtml(d.title)}</b>
      ${d.supersedes?.length ? `<div class="meta">supersedes ${escapeHtml(d.supersedes.join(", "))}</div>` : ""}
    </div>`).join("")}</div>`;
}

function kindSection(kind, label, entries) {
  const rows = entries.filter((e) => e.kind === kind);
  if (!rows.length) return "";
  return `<h3 style="color:var(--dim);font-size:13px;text-transform:uppercase;letter-spacing:.08em;margin-top:24px">${label} (${rows.length})</h3>` +
    rows.map((e) => `
    <details><summary><span class="badge b-${e.badge}">${e.badge}</span>${escapeHtml(e.title)}</summary>
      <div class="meta">${e.scopeKind}${e.scopeLabel ? " · " + escapeHtml(e.scopeLabel) : ""}${e.tags?.length ? " · " + e.tags.map(escapeHtml).join(", ") : ""}${e.confidence != null ? ` · confidence ${e.confidence}` : ""}</div>
      <div>${escapeHtml(e.body)}</div>
      ${citationsBlock(e)}
    </details>`).join("");
}

function citationsBlock(e) {
  if (!e.citations?.length) return "";
  return `<div class="cite">${e.citations.map((c) =>
    `<div>↳ <a href="${escapeHtml(c.ref)}">${escapeHtml(truncate(c.ref, 90))}</a>${c.quote ? ` <q>${escapeHtml(c.quote)}</q>` : ""}</div>`).join("")}</div>`;
}

function checkPairs(store, checks) {
  if (!checks.length) return "";
  return checks.map((c) => {
    const a = store.entry(c.entryA);
    const b = store.entry(c.entryB);
    if (!a || !b) return "";
    return `<div style="margin:12px 0">
      <div style="color:var(--gap);font-size:13px;font-weight:600">${escapeHtml(c.kind)}: ${escapeHtml(c.reasoning ?? "")}</div>
      <div class="pair">
        ${pairCard(a)}${pairCard(b)}
      </div></div>`;
  }).join("");
}

function pairCard(e) {
  return `<details><summary><span class="badge b-${e.badge}">${e.badge}</span>${escapeHtml(e.title)}</summary>
    <div>${escapeHtml(truncate(e.body, 400))}</div>${citationsBlock(e)}</details>`;
}

function starterPackSummary(pack) {
  return `<p class="sub">Enabled apps: ${pack.enabledApps.map((a) => `<code>${escapeHtml(a)}</code>`).join(" ")} ·
    agent roles drafted (disabled): ${pack.agentRoleTemplates.map((t) => `<code>${escapeHtml(t.name)}</code>`).join(" ")} ·
    external-effect writes always pause for human approval.</p>`;
}
