// Review UI: a local web page where proposed entries pause for human review.
// Nothing writes itself — accept/edit/reject per entry, contradictions side by side.
import { createServer } from "node:http";
import { escapeHtml, truncate } from "./util.mjs";

const CSS = `
:root{--bg:#0f1115;--panel:#171a21;--line:#2a2f3a;--fg:#e8eaf0;--dim:#8b93a5;--accent:#6ea8fe;--ok:#39c48f;--warn:#e2b93b;--bad:#e2606a}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--fg);font:14px/1.55 -apple-system,Segoe UI,Roboto,sans-serif}
header{position:sticky;top:0;background:rgba(15,17,21,.92);border-bottom:1px solid var(--line);padding:10px 18px;display:flex;gap:14px;align-items:center;z-index:5}
header h1{font-size:15px;margin:0;font-weight:600}header .sub{color:var(--dim);font-size:12px}
button{background:var(--panel);border:1px solid var(--line);color:var(--fg);border-radius:8px;padding:5px 12px;cursor:pointer;font-size:13px}
button.primary{background:rgba(62,138,253,.2);border-color:#3e8afd;color:#9cc4ff}
button.ok{background:rgba(57,196,143,.15);border-color:var(--ok);color:var(--ok)}
button.bad{background:rgba(226,96,106,.12);border-color:var(--bad);color:var(--bad)}
button:hover{filter:brightness(1.25)}
.wrap{max-width:960px;margin:0 auto;padding:20px}
.filters{display:flex;gap:8px;margin:14px 0;flex-wrap:wrap}
.chip{background:var(--panel);border:1px solid var(--line);border-radius:99px;padding:3px 12px;font-size:12px;color:var(--dim);cursor:pointer}
.chip.on{color:var(--accent);border-color:var(--accent)}
.badge{display:inline-block;font-size:10px;padding:1px 7px;border-radius:99px;margin-right:6px;vertical-align:1px}
.b-cited{background:rgba(57,196,143,.15);color:var(--ok)}.b-inferred{background:rgba(226,185,59,.15);color:var(--warn)}.b-gap{background:rgba(226,96,106,.15);color:var(--bad)}
.st-proposed{background:rgba(110,168,254,.12);color:var(--accent)}.st-accepted{background:rgba(57,196,143,.15);color:var(--ok)}.st-rejected{background:rgba(139,147,165,.12);color:var(--dim)}
.card{background:var(--panel);border:1px solid var(--line);border-radius:10px;margin:8px 0;padding:12px 16px}
.card.accepted{border-color:rgba(57,196,143,.4)}.card.rejected{opacity:.45}
.card h3{margin:0 0 4px;font-size:14px}
.meta{color:var(--dim);font-size:12px;margin:4px 0 8px}
.cite{color:var(--dim);font-size:12px;border-left:2px solid var(--line);padding-left:10px;margin-top:8px}
.cite a{color:var(--ok);text-decoration:none}
textarea,input[type=text]{width:100%;background:var(--bg);color:var(--fg);border:1px solid var(--line);border-radius:8px;padding:8px;font:inherit}
.row{display:flex;gap:8px;margin-top:10px}
.pair{display:grid;grid-template-columns:1fr 1fr;gap:10px}
.kbd{background:var(--panel);border:1px solid var(--line);border-radius:4px;padding:0 5px;font-size:11px;color:var(--dim)}
h2{font-size:14px;color:var(--accent);margin:26px 0 8px}
.done{position:fixed;bottom:18px;right:18px;background:rgba(57,196,143,.15);border:1px solid var(--ok);color:var(--ok);border-radius:10px;padding:10px 16px;font-size:13px}
@media(max-width:700px){.pair{grid-template-columns:1fr}}
`;

export function reviewServer(store, { port = 4317, log = () => {} } = {}) {
  const server = createServer(async (req, res) => {
    const url = new URL(req.url, "http://localhost");
    const json = (code, body) => {
      res.writeHead(code, { "content-type": "application/json" });
      res.end(JSON.stringify(body));
    };
    if (req.method === "GET" && url.pathname === "/api/state") {
      return json(200, stateFor(store));
    }
    if (req.method === "POST" && /^\/api\/entry\/[^/]+$/.test(url.pathname)) {
      const id = decodeURIComponent(url.pathname.split("/").pop());
      let body = "";
      for await (const c of req) body += c;
      let payload = {};
      try {
        payload = JSON.parse(body);
      } catch {
        return json(400, { error: "bad json" });
      }
      const { action, patch } = payload;
      if (!["accept", "reject", "edit"].includes(action)) return json(400, { error: "action must be accept|reject|edit" });
      const status = action === "accept" ? "accepted" : action === "reject" ? "rejected" : undefined;
      const ok = store.setEntryStatus(id, status ?? store.entry(id)?.status ?? "proposed", cleanPatch(patch));
      return ok ? json(200, stateFor(store)) : json(404, { error: "no such entry" });
    }
    if (req.method === "POST" && /^\/api\/check\/[^/]+$/.test(url.pathname)) {
      const id = Number(url.pathname.split("/").pop());
      let body = "";
      for await (const c of req) body += c;
      let payload = {};
      try {
        payload = JSON.parse(body);
      } catch {
        return json(400, { error: "bad json" });
      }
      const status = payload.action === "confirm" ? "confirmed" : "dismissed";
      store.setCheckVerdict(id, { status });
      return json(200, stateFor(store));
    }
    if (req.method === "POST" && url.pathname === "/api/accept-all") {
      for (const e of store.entries({ status: "proposed" })) store.setEntryStatus(e.id, "accepted");
      return json(200, stateFor(store));
    }
    if (req.method === "GET" && (url.pathname === "/" || url.pathname === "/index.html")) {
      res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
      return res.end(pageHtml());
    }
    res.writeHead(404, { "content-type": "text/plain" });
    res.end("not found");
  });

  return new Promise((resolve) => {
    server.listen(port, "127.0.0.1", () => {
      log(`review UI: http://127.0.0.1:${port}`);
      resolve(server);
    });
  });
}

function cleanPatch(patch) {
  if (!patch || typeof patch !== "object") return {};
  const out = {};
  for (const k of ["title", "body", "scopeKind", "scopeId", "scopeLabel", "tags", "sourceRef", "changeNote", "badge", "question", "decidedAt"]) {
    if (patch[k] !== undefined) out[k] = patch[k];
  }
  return out;
}

function stateFor(store) {
  const entries = store.entries().map((e) => ({
    id: e.id, status: e.status, kind: e.kind, title: e.title, body: e.body,
    badge: e.badge, scopeKind: e.scopeKind, scopeLabel: e.scopeLabel, tags: e.tags,
    citations: e.citations, supersedes: e.supersedes, confidence: e.confidence,
    question: e.question, decidedAt: e.decidedAt, sourceRef: e.sourceRef,
  }));
  const checks = store.checks().map((c) => ({
    id: c.id, kind: c.kind, status: c.status, verdict: c.verdict, reasoning: c.reasoning,
    a: store.entry(c.entryA), b: store.entry(c.entryB),
  }));
  return {
    company: store.getMeta("company"),
    entries,
    checks,
    questions: store.questions(),
    counts: {
      proposed: entries.filter((e) => e.status === "proposed").length,
      accepted: entries.filter((e) => e.status === "accepted").length,
      rejected: entries.filter((e) => e.status === "rejected").length,
    },
  };
}

function pageHtml() {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Bottle review</title><style>${CSS}</style></head><body>
<header><h1>🫙 Bottle review</h1><span class="sub" id="head"></span>
<div style="margin-left:auto;display:flex;gap:8px">
<button class="primary" onclick="acceptAll()">Accept all proposed</button>
<button onclick="finish()">Done</button></div></header>
<div class="wrap">
<div class="filters" id="filters"></div>
<h2>Conflicts to review</h2><div id="checks"></div>
<h2>Entries</h2><div id="entries"></div>
</div>
<div class="done" id="done" style="display:none"></div>
<script>
let state=null, filter="all", editing=null;
const esc=s=>String(s??'').replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
async function load(){state=await (await fetch('/api/state')).json();render();}
function render(){
  document.getElementById('head').textContent=state.company?state.company+' — '+state.counts.accepted+' accepted / '+state.counts.proposed+' proposed / '+state.counts.rejected+' rejected':'';
  const f=document.getElementById('filters');
  f.innerHTML=['all','proposed','accepted','rejected','fact','decision','playbook','learning','gap'].map(k=>
    '<span class="chip'+(filter===k?' on':'')+'" onclick="setFilter(\\''+k+'\\')">'+k+'</span>').join('');
  const ent=state.entries.filter(e=>filter==='all'?true:filter==='gap'?e.badge==='gap':(['proposed','accepted','rejected'].includes(filter)?e.status===filter:e.kind===filter));
  document.getElementById('entries').innerHTML=ent.map(card).join('')||'<p style="color:var(--dim)">No entries match.</p>';
  document.getElementById('checks').innerHTML=(state.checks||[]).filter(c=>c.status==='candidate'||c.status==='confirmed').map(checkCard).join('')||'<p style="color:var(--dim)">No conflicts to review.</p>';
}
function setFilter(k){filter=k;render();}
function card(e){
  const open=editing===e.id;
  return '<div class="card '+e.status+'"><h3><span class="badge b-'+e.badge+'">'+e.badge+'</span><span class="badge st-'+e.status+'">'+e.status+'</span>'+esc(e.title)+'</h3>'+
  '<div class="meta">'+e.kind+(e.scopeLabel?' · '+esc(e.scopeLabel):'')+(e.decidedAt?' · '+esc(e.decidedAt):'')+(e.confidence!=null?' · confidence '+e.confidence:'')+(e.tags&&e.tags.length?' · '+esc(e.tags.join(', ')):'')+'</div>'+
  (open?editForm(e):'<div>'+esc(e.body)+'</div>'+cites(e))+
  '<div class="row">'+(e.status!=='accepted'?'<button class="ok" onclick="act(\\''+e.id+'\\',\\'accept\\')">Accept <span class="kbd">a</span></button>':'')+
  (e.status!=='rejected'?'<button class="bad" onclick="act(\\''+e.id+'\\',\\'reject\\')">Reject <span class="kbd">r</span></button>':'')+
  '<button onclick="toggleEdit(\\''+e.id+'\\')">'+(open?'Cancel':'Edit <span class="kbd">e</span>')+'</button></div></div>';
}
function editForm(e){
  return '<div><label style="color:var(--dim);font-size:12px">Title</label><input type="text" id="t-'+e.id+'" value="'+esc(e.title)+'">'+
  '<label style="color:var(--dim);font-size:12px;margin-top:6px;display:block">Body</label><textarea id="b-'+e.id+'" rows="4">'+esc(e.body)+'</textarea></div>';
}
function cites(e){return (e.citations||[]).length?'<div class="cite">'+e.citations.map(c=>'<div>↳ <a href="'+esc(c.ref)+'" target="_blank">'+esc(c.ref)+'</a> '+(c.quote?'<q>'+esc(c.quote)+'</q>':'')+'</div>').join('')+'</div>':'';}
function checkCard(c){
  if(!c.a||!c.b)return '';
  return '<div class="card"><h3 style="color:var(--bad)">'+esc(c.kind)+(c.verdict?' — '+esc(c.verdict):' (candidate)')+'</h3>'+
  (c.reasoning?'<div class="meta">'+esc(c.reasoning)+'</div>':'')+
  '<div class="pair"><div><span class="badge b-'+c.a.badge+'">'+c.a.badge+'</span><b>'+esc(c.a.title)+'</b><div style="color:var(--dim);font-size:13px">'+esc(c.a.body.slice(0,300))+'</div></div>'+
  '<div><span class="badge b-'+c.b.badge+'">'+c.b.badge+'</span><b>'+esc(c.b.title)+'</b><div style="color:var(--dim);font-size:13px">'+esc(c.b.body.slice(0,300))+'</div></div></div>'+
  (c.status==='candidate'?'<div class="row"><button class="bad" onclick="checkAct('+c.id+',\\'confirm\\')">Confirm</button><button onclick="checkAct('+c.id+',\\'dismiss\\')">Dismiss</button></div>':'')+'</div>';
}
async function act(id,action,patch){
  if(action==='accept'&&editing===id){
    patch={...patch,title:document.getElementById('t-'+id).value,body:document.getElementById('b-'+id).value};
    editing=null;
  }
  await fetch('/api/entry/'+encodeURIComponent(id),{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({action,patch})});
  await load();
}
async function saveEdit(id){await act(id,'edit',{title:document.getElementById('t-'+id).value,body:document.getElementById('b-'+id).value});}
function toggleEdit(id){editing=editing===id?null:id;render();}
async function checkAct(id,action){await fetch('/api/check/'+id,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({action})});await load();}
async function acceptAll(){await fetch('/api/accept-all',{method:'POST'});await load();}
function finish(){document.getElementById('done').style.display='block';document.getElementById('done').textContent='You can close this tab and stop the server (Ctrl-C).';}
document.addEventListener('keydown',ev=>{
  if(ev.target.tagName==='TEXTAREA'||ev.target.tagName==='INPUT')return;
  if(!state)return;
  const list=state.entries.filter(e=>filter==='all'?e.status==='proposed':true);
  // keyboard handled on cards is complex; keep simple: ignore
});
load();
</script></body></html>`;
}

export { escapeHtml, truncate };
