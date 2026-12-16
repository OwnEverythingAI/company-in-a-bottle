import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, existsSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve, dirname } from "node:path";
import { spawn } from "node:child_process";
import { createServer } from "node:http";
import { fileURLToPath } from "node:url";

import { startMockLLM } from "../src/lib/mock.mjs";
import { Store } from "../src/lib/store.mjs";
import { crawl } from "../src/lib/crawl.mjs";
import { LLM } from "../src/lib/llm.mjs";
import { classifyShape, extractChunks, ingestCandidates } from "../src/lib/extract.mjs";
import { findCandidates, adjudicate } from "../src/lib/check.mjs";
import { interrogate } from "../src/lib/interrogate.mjs";
import { generateSeeds, starterPackFor } from "../src/lib/seeds.mjs";
import { renderReport } from "../src/lib/report.mjs";
import { writeBundle } from "../src/lib/bundle.mjs";
import { renderContext } from "../src/lib/context.mjs";
import { pour, pourPlan } from "../src/lib/pour.mjs";
import { dryrun, renderDryrunHtml, buildWeek } from "../src/lib/dryrun.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, "..");
const FIXTURE = join(ROOT, "fixtures", "sample-company");
const CLI = join(ROOT, "src", "cli.mjs");

function startMockMcp() {
  const calls = [];
  const server = createServer((req, res) => {
    let body = "";
    req.on("data", (c) => (body += c));
    req.on("end", () => {
      const msg = JSON.parse(body);
      let result;
      if (msg.method === "initialize") {
        result = { protocolVersion: "2026-07-28", serverInfo: { name: "owneverything", version: "test" }, capabilities: { tools: {} } };
      } else if (msg.method === "tools/list") {
        result = { tools: [{ name: "memory.entry.create" }, { name: "crm.company.create" }] };
      } else if (msg.method === "tools/call") {
        calls.push({ name: msg.params.name, args: msg.params.arguments, auth: req.headers.authorization });
        if (msg.params.name === "memory.entry.create" && /SLA credit/i.test(msg.params.arguments.title)) {
          result = { structuredContent: { status: "pending_approval", approvalId: "ap_123" } };
        } else {
          result = { structuredContent: { id: "oe_" + calls.length } };
        }
      } else {
        result = {};
      }
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify({ jsonrpc: "2.0", id: msg.id, result }));
    });
  });
  return new Promise((resolveStart) => {
    server.listen(0, "127.0.0.1", () => resolveStart({ server, calls, port: server.address().port }));
  });
}

function startServe(workDir) {
  const child = spawn(process.execPath, [CLI, "serve", "--dir", workDir], { stdio: ["pipe", "pipe", "pipe"] });
  const pending = new Map();
  let buf = "";
  child.stdout.setEncoding("utf8");
  child.stdout.on("data", (chunk) => {
    buf += chunk;
    let i;
    while ((i = buf.indexOf("\n")) >= 0) {
      const line = buf.slice(0, i).trim();
      buf = buf.slice(i + 1);
      if (!line) continue;
      const msg = JSON.parse(line);
      if (msg.id != null && pending.has(msg.id)) {
        pending.get(msg.id)(msg);
        pending.delete(msg.id);
      }
    }
  });
  let id = 1;
  const request = (method, params) =>
    new Promise((resolveReq) => {
      const myId = id++;
      pending.set(myId, resolveReq);
      child.stdin.write(JSON.stringify({ jsonrpc: "2.0", id: myId, method, params }) + "\n");
    });
  return { child, request };
}

test("end-to-end: fixture folder → cited memory → checks → report → bundle → MCP → pour", async () => {
  const tmp = mkdtempSync(join(tmpdir(), "bottle-e2e-"));
  const mockLLM = await startMockLLM();
  const mockMcp = await startMockMcp();
  const llm = new LLM({ endpoint: `http://127.0.0.1:${mockLLM.address().port}/v1`, apiKey: "test-key", model: "mock-flash" });
  const store = new Store(join(tmp, ".bottle", "bottle.sqlite"));
  store.setMeta("company", "Acme Grid");
  store.setMeta("target", FIXTURE);
  store.setMeta("self", "1");

  try {
    // 1. Crawl (folder mode)
    const crawled = await crawl(FIXTURE, store);
    assert.equal(crawled.pages, 5);
    assert.ok(crawled.chunks >= 5);
    const allChunkText = store.chunks().map((c) => c.text).join("\n");
    assert.ok(!allChunkText.includes("jdoe@acmegrid.example"), "email must be scrubbed");
    assert.ok(!allChunkText.includes("555 1234"), "phone must be scrubbed");
    assert.ok(!allChunkText.includes("linkedin.com"), "social profile must be scrubbed");
    assert.ok(allChunkText.includes("[email removed]"));

    // 2. Shape
    const shape = await classifyShape(llm, store);
    assert.equal(shape.shape, "saas");

    // 3. Extract (parallel fan-out)
    const extracted = await extractChunks(llm, store, { concurrency: 4 });
    assert.ok(extracted.extracted >= 8, `extracted=${extracted.extracted}`);
    assert.equal(extracted.rejected, 0, "mock entries must all validate");
    const all = store.entries();
    assert.ok(all.filter((e) => e.kind === "decision").length >= 4);
    assert.ok(all.some((e) => e.badge === "gap"), "TBD gap should be extracted");

    // 4. Checks: candidates + LLM adjudication
    const cand = findCandidates(store);
    assert.ok(cand.added >= 2, `candidate pairs=${cand.added}`);
    const adj = await adjudicate(llm, store, {});
    assert.ok(adj.confirmed >= 2, `confirmed=${adj.confirmed}`);
    const confirmed = store.checks({ status: "confirmed" });
    assert.ok(confirmed.some((c) => c.kind === "contradiction"));
    assert.ok(confirmed.some((c) => c.kind === "supersession"));
    // supersession must have linked lineage
    assert.ok(store.entries().some((e) => e.supersedes.length > 0), "supersedes link should be recorded");

    // 5. Accept all + search
    for (const e of store.entries({ status: "proposed" })) store.setEntryStatus(e.id, "accepted");
    const hits = store.searchEntries("compute credits", { status: "accepted" });
    assert.ok(hits.length >= 1);

    // 6. Interrogate + coverage
    const inter = await interrogate(llm, store, {});
    assert.equal(inter.questions.length, 3);
    assert.ok(inter.coverage.percent > 0);

    // 7. Seeds
    const seeds = await generateSeeds(llm, store, {});
    assert.equal(seeds.crm, 3);
    assert.equal(seeds.support, 3);
    assert.ok(seeds.projects >= 1);

    // 8. Dry run (Act 4)
    const week = buildWeek(store);
    assert.ok(week.length >= 10, `week events=${week.length}`);
    const dr = await dryrun(llm, store, {});
    assert.equal(dr.stats.events, week.length);
    assert.ok(dr.stats.answered > 0, "some events answered from memory");
    assert.ok(dr.stats.approvals > 0, "external effects must pause for approval");
    assert.ok(dr.stats.gaps > 0, "uncovered questions must surface as gaps");
    assert.ok(dr.approvals.every((a) => a.action && a.payload !== undefined));
    const drHtml = renderDryrunHtml(dr, { self: true });
    assert.ok(drHtml.includes("Dry Run"));
    assert.ok(drHtml.includes("Approvals — the human bottleneck"));
    writeFileSync(join(tmp, "dryrun.json"), JSON.stringify(dr));
    writeFileSync(join(tmp, "dryrun.html"), drHtml);

    // 9. Report
    const html = renderReport(store);
    assert.ok(html.includes("Acme Grid"));
    assert.ok(html.includes("Decision timeline"));
    assert.ok(html.includes("Decision: Raise Team plan") || html.includes("Raise Team plan price"));
    assert.ok(!html.includes("UNOFFICIAL MIRROR"), "self-bottle has no watermark");
    store.setMeta("self", "0");
    assert.ok(renderReport(store).includes("UNOFFICIAL MIRROR"), "third-party bottle is watermarked");
    store.setMeta("self", "1");

    // 10. Bundle
    const reportPath = join(tmp, "report.html");
    writeFileSync(reportPath, renderReport(store));
    const { dir, manifest } = writeBundle(store, tmp, { reportHtmlPath: reportPath });
    assert.ok(existsSync(join(dir, "manifest.json")));
    assert.equal(manifest.counts.entries, store.entries({ status: "accepted" }).length);
    assert.equal(manifest.shape, "saas");
    assert.equal(manifest.counts.dryrun.events, week.length);
    assert.ok(existsSync(join(dir, "dryrun.json")));
    assert.ok(existsSync(join(dir, "dryrun.html")));
    const memLines = readFileSync(join(dir, "memory.jsonl"), "utf8").trim().split("\n").map((l) => JSON.parse(l));
    assert.equal(memLines.length, manifest.counts.entries);
    for (const m of memLines) {
      assert.equal(m.sourceKind, "external");
      assert.ok(!JSON.stringify(m).includes("@acmegrid.example"));
      assert.ok(["cited", "inferred", "gap"].includes(m.badge));
    }
    assert.ok(existsSync(join(dir, "seeds", "crm.jsonl")));
    assert.ok(existsSync(join(dir, "starter-pack.json")));
    assert.equal(JSON.parse(readFileSync(join(dir, "starter-pack.json"), "utf8")).shape, "saas");
    assert.ok(existsSync(join(dir, "report.html")));

    // 10. Context file
    const ctx = renderContext(store);
    assert.ok(ctx.includes("## Facts"));
    assert.ok(ctx.includes("## Decisions"));
    assert.ok(ctx.includes("Open questions"));

    // 11. MCP serve over stdio
    const { child, request } = startServe(tmp);
    try {
      const init = await request("initialize", { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "t", version: "1" } });
      assert.equal(init.result.serverInfo.name, "company-in-a-bottle");
      const tools = await request("tools/list", {});
      assert.deepEqual(tools.result.tools.map((t) => t.name), ["memory.search", "memory.get", "memory.timeline", "memory.contradictions"]);
      const search = await request("tools/call", { name: "memory.search", arguments: { query: "pricing" } });
      assert.ok(search.result.structuredContent.count >= 1);
      const timeline = await request("tools/call", { name: "memory.timeline", arguments: {} });
      assert.ok(timeline.result.structuredContent.timeline.length >= 3);
      const conflicts = await request("tools/call", { name: "memory.contradictions", arguments: {} });
      assert.ok(conflicts.result.structuredContent.conflicts.length >= 1);
      assert.equal(conflicts.result.structuredContent.openQuestions.length, 3);
    } finally {
      child.kill();
    }

    // 12. Pour: dry-run plan + live against mock OE MCP
    const plan = pourPlan(store);
    assert.equal(plan.memoryEntries.length, store.entries({ status: "accepted" }).length);
    assert.equal(plan.crmCompanies.length, 3);

    const summary = await pour(store, {
      url: `http://127.0.0.1:${mockMcp.port}/api/mcp`,
      token: "oe_agent_test",
      log: () => {},
    });
    assert.equal(summary.poured + summary.pendingApproval + summary.failed, plan.memoryEntries.length);
    assert.equal(summary.pendingApproval, 1, "the gap entry should land in the approvals queue");
    assert.equal(summary.failed, 0);
    assert.equal(summary.crmPoured, 3);
    const creates = mockMcp.calls.filter((c) => c.name === "memory.entry.create");
    assert.equal(creates.length, plan.memoryEntries.length);
    assert.equal(creates[0].auth, "Bearer oe_agent_test");
    assert.equal(creates[0].args.sourceKind, "external");
  } finally {
    store.close();
    mockLLM.close();
    mockMcp.server.close();
    rmSync(tmp, { recursive: true, force: true });
  }
});

test("ingestCandidates: validates skill-mode JSONL, rejects PII and bad badges", () => {
  const store = new Store(":memory:");
  const good = {
    kind: "fact", title: "Team plan costs EUR 490", body: "The Team plan costs EUR 490 per month.",
    badge: "cited", sourceRef: "https://acme.example/pricing",
    citations: [{ ref: "https://acme.example/pricing", quote: "Team: EUR 490 per month." }],
  };
  const pii = { ...good, title: "Contact the founder", body: "Email jdoe@acme.example for a demo." };
  const badBadge = { ...good, badge: "inferred", confidence: null };
  const jsonl = [good, pii, badBadge].map((e) => JSON.stringify(e)).join("\n");
  const res = ingestCandidates(store, jsonl);
  assert.equal(res.accepted, 1);
  assert.equal(res.rejected, 2);
  assert.equal(store.entries().length, 1);
  store.close();
});
