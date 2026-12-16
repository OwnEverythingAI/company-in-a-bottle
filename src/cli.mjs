#!/usr/bin/env node
// company-in-a-bottle — CLI dispatcher. Zero dependencies.
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { join, resolve } from "node:path";
import { parseArgs } from "node:util";
import { Store, storePathFor } from "./lib/store.mjs";
import { crawl } from "./lib/crawl.mjs";
import { LLM } from "./lib/llm.mjs";
import { classifyShape, extractChunks, ingestCandidates } from "./lib/extract.mjs";
import { findCandidates, adjudicate } from "./lib/check.mjs";
import { interrogate, coverageScore } from "./lib/interrogate.mjs";
import { generateSeeds } from "./lib/seeds.mjs";
import { renderReport } from "./lib/report.mjs";
import { writeBundle } from "./lib/bundle.mjs";
import { reviewServer } from "./lib/review.mjs";
import { serveStdio } from "./lib/serve.mjs";
import { pour, pourPlan } from "./lib/pour.mjs";
import { writeContext } from "./lib/context.mjs";
import { dryrun, renderDryrunHtml } from "./lib/dryrun.mjs";
import { startMockLLM } from "./lib/mock.mjs";
import { installSkill } from "./lib/install-skill.mjs";
import { slugify, UserError } from "./lib/util.mjs";

const HELP = `company-in-a-bottle — point it at a company's public footprint, get a workspace that already knows that company.

USAGE
  bottle <url-or-folder> [options]      Compile a footprint into cited Business Memory
  bottle crawl <url-or-folder>          Crawl/ingest sources only (no model needed)
  bottle chunks [--unprocessed]         Print stored chunks as JSON (for skill mode)
  bottle ingest <file.jsonl>            Validate + add candidate entries (skill mode / hand-written)
  bottle check [--adjudicate]           Find contradiction & supersession candidates
  bottle review [--port 4317]           Open the review queue (nothing writes itself)
  bottle accept --all | <id>...         Accept entries from the CLI
  bottle reject <id>...                 Reject entries from the CLI
  bottle interrogate                    The 40 questions your docs don't answer + coverage
  bottle seeds                          Derive CRM / Support / Docs / Projects seed records
  bottle dryrun                         Simulate a week of operations at 100× speed (postmortem report)
  bottle demo                           Run the whole pipeline on the bundled sample with a mock model (no key needed)
  bottle report                         Write report.html (self-contained dossier)
  bottle bundle                         Write <company>.bottle archive
  bottle serve                          Serve the compiled memory over MCP (stdio)
  bottle context                        Write AGENTS.md / CLAUDE.md from accepted entries
  bottle pour --url <mcp-url> [--token] Import into an OwnEverything workspace
  bottle install-skill [--all]          Install the skill into detected agent directories
  bottle stats                          Show counts, usage, coverage

OPTIONS
  --dir <path>        Working directory holding .bottle/ (default: cwd)
  --out <dir>         Output directory for report/bundle (default: cwd)
  --max-pages <n>     Max pages to crawl (default: 25)
  --include <url>     Extra URL/path to crawl (repeatable)
  --endpoint <url>    OpenAI-compatible base URL (default: Fireworks)
  --api-key <key>     API key (or BOTTLE_API_KEY / FIREWORKS_API_KEY)
  --model <id>        Model id (or BOTTLE_MODEL)
  --self              The target is your own company (no unofficial-mirror watermark)
  --no-review         Skip the review UI (leave entries proposed)
  --no-seeds          Skip per-app seed generation
  --no-bundle         Skip writing the .bottle archive
  --dry-run           (pour) print the import plan without sending requests
  --adjudicate        (check) also run LLM adjudication on candidate pairs
`;

export async function main(argv = process.argv.slice(2)) {
  let parsed;
  try {
    parsed = parseArgs({
      args: argv,
      allowPositionals: true,
      options: {
        dir: { type: "string" },
        out: { type: "string" },
        "max-pages": { type: "string" },
        include: { type: "string", multiple: true },
        endpoint: { type: "string" },
        "api-key": { type: "string" },
        model: { type: "string" },
        self: { type: "boolean", default: false },
        "no-review": { type: "boolean", default: false },
        "no-seeds": { type: "boolean", default: false },
        "no-bundle": { type: "boolean", default: false },
        "dry-run": { type: "boolean", default: false },
        adjudicate: { type: "boolean", default: false },
        unprocessed: { type: "boolean", default: false },
        all: { type: "boolean", default: false },
        port: { type: "string" },
        url: { type: "string" },
        token: { type: "string" },
        file: { type: "string" },
        help: { type: "boolean", short: "h", default: false },
        version: { type: "boolean", short: "v", default: false },
        target: { type: "string" },
      },
    });
  } catch (err) {
    console.error(String(err.message));
    console.error("Run `bottle --help`.");
    process.exit(1);
  }
  const { values: opts, positionals } = parsed;
  if (opts.help || (!positionals.length && !opts.version)) {
    console.log(HELP);
    return;
  }
  if (opts.version) {
    console.log("company-in-a-bottle 0.1.0");
    return;
  }

  const command = positionals[0];
  const workDir = resolve(opts.dir ?? process.cwd());
  const outDir = resolve(opts.out ?? process.cwd());
  const dbPath = storePathFor(workDir);
  const openStore = () => new Store(dbPath);
  const makeLLM = () => new LLM({ endpoint: opts.endpoint, apiKey: opts["api-key"], model: opts.model });
  const log = (m) => console.error?.(m) ?? process.stderr.write(m + "\n");
  const errLog = (m) => process.stderr.write(m + "\n");

  const KNOWN = ["crawl", "chunks", "ingest", "check", "review", "accept", "reject", "interrogate", "seeds", "dryrun", "demo", "report", "bundle", "serve", "context", "pour", "install-skill", "stats"];

  if (!KNOWN.includes(command)) {
    return compileFlow(positionals, opts, { workDir, outDir, dbPath, openStore, makeLLM, errLog });
  }

  switch (command) {
    case "crawl": {
      const target = positionals[1];
      if (!target) throw new UserError("crawl needs a url or folder: bottle crawl <url-or-folder>");
      const store = openStore();
      setCompanyMeta(store, target, opts.self);
      const summary = await crawl(target, store, {
        maxPages: Number(opts["max-pages"] ?? 25),
        include: opts.include ?? [],
        log: errLog,
      });
      errLog(`crawled: ${summary.pages} sources, ${summary.chunks} chunks`);
      store.close();
      return;
    }
    case "chunks": {
      const store = openStore();
      const chunks = store.chunks({ unprocessedOnly: Boolean(opts.unprocessed) });
      console.log(JSON.stringify(chunks, null, 2));
      store.close();
      return;
    }
    case "ingest": {
      const file = positionals[1];
      if (!file) throw new UserError("ingest needs a file: bottle ingest candidates.jsonl");
      const store = openStore();
      const res = ingestCandidates(store, readFileSync(resolve(file), "utf8"));
      errLog(`ingested: ${res.accepted} accepted, ${res.rejected} rejected`);
      for (const d of res.details) errLog(`  ✗ ${d.title}: ${d.errors.join("; ")}`);
      store.close();
      return;
    }
    case "check": {
      const store = openStore();
      const res = findCandidates(store);
      errLog(`candidates: ${res.added} new (${res.candidates} total pairs)`);
      if (opts.adjudicate) {
        const llm = makeLLM();
        if (!llm.available()) throw new UserError("--adjudicate needs an API key or --endpoint");
        const adj = await adjudicate(llm, store, { log: errLog });
        errLog(`adjudicated: ${adj.confirmed} confirmed, ${adj.dismissed} dismissed`);
      }
      store.close();
      return;
    }
    case "review": {
      const store = openStore();
      const port = Number(opts.port ?? 4317);
      const server = await reviewServer(store, { port, log: errLog });
      errLog("Press Ctrl-C to stop the review server.");
      await new Promise((resolveStop) => {
        const stop = () => server.close(() => resolveStop());
        process.on("SIGINT", stop);
        process.on("SIGTERM", stop);
      });
      store.close();
      return;
    }
    case "accept": {
      const store = openStore();
      if (opts.all || positionals.includes("--all")) {
        const rows = store.entries({ status: "proposed" });
        for (const e of rows) store.setEntryStatus(e.id, "accepted");
        errLog(`accepted ${rows.length} entries`);
      } else {
        for (const id of positionals.slice(1)) {
          if (!store.setEntryStatus(id, "accepted")) errLog(`no such entry: ${id}`);
        }
      }
      store.close();
      return;
    }
    case "reject": {
      const store = openStore();
      for (const id of positionals.slice(1)) {
        if (!store.setEntryStatus(id, "rejected")) errLog(`no such entry: ${id}`);
      }
      store.close();
      return;
    }
    case "interrogate": {
      const store = openStore();
      const llm = makeLLM();
      if (!llm.available()) throw new UserError("interrogate needs an API key or --endpoint");
      const { questions, coverage } = await interrogate(llm, store, { log: errLog });
      for (const q of questions) errLog(`  [${q.area}] ${q.question}`);
      errLog(`coverage: ${coverage.percent}%`);
      store.close();
      return;
    }
    case "seeds": {
      const store = openStore();
      const llm = makeLLM();
      if (!llm.available()) throw new UserError("seeds needs an API key or --endpoint");
      await generateSeeds(llm, store, { log: errLog });
      store.close();
      return;
    }
    case "dryrun": {
      const store = openStore();
      const llm = makeLLM();
      if (!llm.available()) throw new UserError("dryrun needs an API key or --endpoint (or run `bottle demo` for the offline mock)");
      const report = await dryrun(llm, store, { log: errLog });
      writeFileSync(join(outDir, "dryrun.json"), JSON.stringify(report, null, 2) + "\n");
      writeFileSync(join(outDir, "dryrun.html"), renderDryrunHtml(report, { self: store.getMeta("self") === "1" }));
      errLog(`wrote ${join(outDir, "dryrun.html")} and dryrun.json`);
      store.close();
      return;
    }
    case "demo": {
      return runDemo(opts, { outDir, errLog });
    }
    case "report": {
      const store = openStore();
      const file = join(outDir, "report.html");
      writeFileSync(file, renderReport(store));
      errLog(`wrote ${file}`);
      store.close();
      return;
    }
    case "bundle": {
      const store = openStore();
      const reportPath = join(outDir, "report.html");
      if (!existsSync(reportPath)) writeFileSync(reportPath, renderReport(store));
      const { dir, manifest } = writeBundle(store, outDir, { reportHtmlPath: reportPath });
      errLog(`wrote ${dir} (${manifest.counts.entries} entries)`);
      store.close();
      return;
    }
    case "serve": {
      const store = openStore();
      serveStdio(store);
      return; // keep process alive on stdin
    }
    case "context": {
      const store = openStore();
      const { written } = writeContext(store, {
        file: opts.file ? resolve(opts.file) : join(outDir, "AGENTS.md"),
        alsoClaude: !opts.file,
      });
      errLog(`wrote ${written.join(", ")}`);
      store.close();
      return;
    }
    case "pour": {
      const store = openStore();
      const url = opts.url ?? process.env.OWNEVERYTHING_MCP_URL ?? "http://127.0.0.1:4174/api/mcp";
      const token = opts.token ?? process.env.OWNEVERYTHING_TOKEN;
      if (opts["dry-run"]) {
        const plan = pourPlan(store);
        console.log(JSON.stringify(plan, null, 2));
        errLog(`dry run: ${plan.memoryEntries.length} memory entries, ${plan.crmCompanies.length} CRM companies — nothing sent`);
        store.close();
        return;
      }
      try {
        const summary = await pour(store, { url, token, log: errLog });
        errLog(`poured: ${summary.poured} entries, ${summary.pendingApproval} queued for approval, ${summary.failed} failed${summary.crmPoured ? `, ${summary.crmPoured} CRM companies` : ""}`);
      } catch (err) {
        errLog(`pour failed: ${err.message}`);
        errLog(`\nNo OwnEverything workspace at ${url}? Start one of these, then re-run:\n  • containers:  docker compose up -d   (see https://github.com/OwnEverythingAI/owneverything)\n  • desktop app: open OwnEverything Desktop (Local Postgres mode)\n  • hosted:      one-click Render deploy, then use https://<your-host>/api/mcp\nThen issue an agent credential (workspace.agentCredential.issue) and pass --token oe_agent_...`);
        store.close();
        process.exitCode = 1;
        return;
      }
      store.close();
      return;
    }
    case "install-skill": {
      const t = opts.target;
      installSkill({
        all: opts.all,
        targets: t && !t.includes("/") ? [t] : [],
        extraDirs: t && t.includes("/") ? [t] : [],
        log: errLog,
      });
      return;
    }
    case "stats": {
      const store = openStore();
      printStats(store);
      store.close();
      return;
    }
  }
}

async function runDemo(opts, { outDir, errLog }) {
  const { fileURLToPath } = await import("node:url");
  const { dirname } = await import("node:path");
  const root = join(dirname(fileURLToPath(import.meta.url)), "..");
  const fixture = join(root, "fixtures", "sample-company");
  const demoDir = resolve(opts.out ?? join(process.cwd(), "demo-output"));
  const mock = await startMockLLM();
  const llm = new LLM({
    endpoint: `http://127.0.0.1:${mock.address().port}/v1`,
    apiKey: "demo",
    model: "mock-model (offline demo — deterministic fixture extractor)",
  });
  const store = new Store(storePathFor(demoDir));
  try {
    errLog("🫙 demo: running the full pipeline on fixtures/sample-company with the bundled mock model (no API key needed)");
    setCompanyMeta(store, fixture, true);
    store.setMeta("model", llm.model);
    const started = Date.now();
    const crawled = await crawl(fixture, store, { log: () => {} });
    errLog(`  1. crawled ${crawled.pages} sources → ${crawled.chunks} chunks (PII scrubbed)`);
    const shape = await classifyShape(llm, store);
    errLog(`  2. shape: ${shape.shape}`);
    const ext = await extractChunks(llm, store, { log: () => {} });
    errLog(`  3. extracted ${ext.extracted} entries (${ext.rejected} rejected)`);
    const cand = findCandidates(store);
    const adj = await adjudicate(llm, store, { log: () => {} });
    errLog(`  4. checks: ${cand.added} candidate pairs → ${adj.confirmed} confirmed conflicts`);
    for (const e of store.entries({ status: "proposed" })) store.setEntryStatus(e.id, "accepted");
    const inter = await interrogate(llm, store, { log: () => {} });
    errLog(`  5. interrogate: ${inter.questions.length} open questions, coverage ${inter.coverage.percent}%`);
    const seeds = await generateSeeds(llm, store, { log: () => {} });
    errLog(`  6. seeds: crm=${seeds.crm} support=${seeds.support} projects=${seeds.projects} docs=${seeds.docs}`);
    const dr = await dryrun(llm, store, { log: () => {} });
    errLog(`  7. dry run: ${dr.stats.events} events over ${dr.simulatedDays} simulated days in ${(dr.wallClockMs / 1000).toFixed(1)}s — ${dr.stats.answered} answered, ${dr.stats.approvals} approvals, ${dr.stats.gaps} gaps`);
    store.setMeta("durationMs", String(Date.now() - started));
    const reportPath = join(demoDir, "report.html");
    writeFileSync(reportPath, renderReport(store));
    writeFileSync(join(demoDir, "dryrun.json"), JSON.stringify(dr, null, 2) + "\n");
    writeFileSync(join(demoDir, "dryrun.html"), renderDryrunHtml(dr, { self: true }));
    const { dir } = writeBundle(store, demoDir, { reportHtmlPath: reportPath });
    writeContext(store, { file: join(demoDir, "AGENTS.md") });
    errLog(`\n  wrote: ${reportPath}\n         ${join(demoDir, "dryrun.html")}\n         ${dir}/\n         ${join(demoDir, "AGENTS.md")}`);
    errLog(`\n  next: bottle serve --dir ${demoDir}   |   bottle review --dir ${demoDir}`);
  } finally {
    store.close();
    mock.close();
  }
}

function setCompanyMeta(store, target, self = false) {
  let company;
  if (/^https?:\/\//i.test(target)) {
    const labels = new URL(target).host.replace(/^www\./, "").split(".");
    // Prefer the registrable domain label over a subdomain (docs.acme.com → Acme).
    const label = labels.length > 2 ? labels[labels.length - 2] : labels[0];
    company = label.charAt(0).toUpperCase() + label.slice(1);
  } else {
    company = slugify(target.split("/").filter(Boolean).pop() ?? "company")
      .split("-").map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(" ");
  }
  store.setMeta("company", company);
  store.setMeta("target", target);
  store.setMeta("self", self ? "1" : "0");
  return company;
}

async function compileFlow(positionals, opts, ctx) {
  const { workDir, outDir, dbPath, openStore, makeLLM, errLog } = ctx;
  const target = positionals[0];
  const store = openStore();
  const started = Date.now();

  const isUrl = /^https?:\/\//i.test(target);
  const company = setCompanyMeta(store, target, opts.self);
  store.setMeta("startedAt", new Date().toISOString());

  errLog(`🫙 bottling ${company} — ${target}`);
  const summary = await crawl(target, store, {
    maxPages: Number(opts["max-pages"] ?? 25),
    include: opts.include ?? [],
    log: (m) => errLog("  " + m),
  });
  errLog(`crawled: ${summary.pages} sources, ${summary.chunks} chunks`);

  const llm = makeLLM();
  if (!llm.available()) {
    errLog(`
No model configured. Two ways to run:
  1. SKILL MODE — have your own agent run the workflow in
     skills/company-in-a-bottle/SKILL.md, write candidates to a JSONL file,
     then:  bottle ingest candidates.jsonl && bottle check && bottle review
  2. DIRECT MODE — set BOTTLE_API_KEY (or FIREWORKS_API_KEY), or pass
     --endpoint <openai-compatible-url>.`);
    store.close();
    process.exitCode = 2;
    return;
  }
  store.setMeta("model", llm.model);

  const shape = await classifyShape(llm, store);
  errLog(`shape: ${shape.shape}${shape.rationale ? ` — ${shape.rationale}` : ""}`);

  const extracted = await extractChunks(llm, store, { log: (m) => errLog("  " + m) });
  errLog(`extracted: ${extracted.extracted} entries (${extracted.rejected} rejected by validation, ${extracted.errors} chunk errors)`);

  const cand = findCandidates(store);
  errLog(`check: ${cand.added} candidate pairs`);

  if (!opts["no-seeds"]) {
    await generateSeeds(llm, store, { log: (m) => errLog("  " + m) });
  }

  store.setMeta("durationMs", String(Date.now() - started));
  const totals = store.usageTotals();
  errLog(`done in ${((Date.now() - started) / 1000).toFixed(1)}s — ${totals.calls} model calls, ${totals.promptTokens + totals.completionTokens} tokens`);

  if (!opts["no-review"] && process.stdout.isTTY) {
    const port = Number(opts.port ?? 4317);
    errLog("\nReview: nothing writes itself. Open the review UI, accept/reject, then Ctrl-C.\n");
    const server = await reviewServer(store, { port, log: errLog });
    await new Promise((resolveStop) => {
      const stop = () => server.close(() => resolveStop());
      process.on("SIGINT", stop);
      process.on("SIGTERM", stop);
    });
  }

  const reportPath = join(outDir, "report.html");
  writeFileSync(reportPath, renderReport(store));
  errLog(`wrote ${reportPath}`);
  if (!opts["no-bundle"]) {
    const { dir } = writeBundle(store, outDir, { reportHtmlPath: reportPath });
    errLog(`wrote ${dir}`);
  }
  printStats(store);
  store.close();
}

function printStats(store) {
  const counts = store.entryCounts();
  const byStatus = {};
  const byKind = {};
  const byBadge = {};
  for (const c of counts) {
    byStatus[c.status] = (byStatus[c.status] ?? 0) + c.n;
    byKind[c.kind] = (byKind[c.kind] ?? 0) + c.n;
    byBadge[c.badge] = (byBadge[c.badge] ?? 0) + c.n;
  }
  const totals = store.usageTotals();
  const coverage = coverageScore(store);
  console.log(JSON.stringify({
    company: store.getMeta("company"),
    status: byStatus,
    kind: byKind,
    badge: byBadge,
    questions: store.questions().length,
    coverage: coverage.percent + "%",
    usage: totals,
  }, null, 2));
}

const isMain = process.argv[1] && resolve(process.argv[1]).endsWith("cli.mjs");
if (isMain) {
  main().catch((err) => {
    if (err instanceof UserError) {
      console.error(err.message);
      process.exit(1);
    }
    console.error(err?.stack ?? String(err));
    process.exit(1);
  });
}
