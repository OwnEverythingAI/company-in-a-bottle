// .bottle archive writer: a portable, git-friendly, diffable directory.
import { writeFileSync, copyFileSync, existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { nowIso, slugify, mkdirp } from "./util.mjs";
import { toOwnEverythingCreate } from "./schema.mjs";
import { starterPackFor } from "./seeds.mjs";

export function writeBundle(store, outDir, { reportHtmlPath } = {}) {
  const company = store.getMeta("company") || "company";
  const shape = store.getMeta("shape") || "other";
  const accepted = store.entries({ status: "accepted" });
  const totals = store.usageTotals();
  const dir = join(outDir, `${slugify(company)}.bottle`);
  mkdirp(dir);
  mkdirp(join(dir, "seeds"));

  const manifest = {
    format: "company-in-a-bottle/bundle@0.1",
    tool: "company-in-a-bottle",
    version: "0.1.0",
    company,
    target: store.getMeta("target") || null,
    shape,
    self: store.getMeta("self") === "1",
    createdAt: nowIso(),
    counts: {
      entries: accepted.length,
      byKind: countBy(accepted, (e) => e.kind),
      byBadge: countBy(accepted, (e) => e.badge),
      questions: store.questions().length,
      checks: store.checks({ status: "confirmed" }).length,
    },
    model: {
      id: store.getMeta("model") || null,
      calls: totals.calls,
      tokens: totals.promptTokens + totals.completionTokens,
      durationMs: Number(store.getMeta("durationMs") || 0),
    },
    schema: "schemas/memory-entry.schema.json (frozen snapshot of OwnEverything CreateMemoryEntry)",
    license: "Apache-2.0",
  };

  writeFileSync(join(dir, "manifest.json"), JSON.stringify(manifest, null, 2) + "\n");

  const memory = accepted.map((e) => ({
    // OwnEverything-compatible fields (memory.entry.create input):
    ...toOwnEverythingCreate(e, { badgeNote: false }),
    // Compiler additions:
    badge: e.badge,
    citations: e.citations,
    supersedes: e.supersedes,
    ...(e.confidence != null ? { confidence: e.confidence } : {}),
    ...(e.decidedAt ? { decidedAt: e.decidedAt } : {}),
    ...(e.question ? { question: e.question } : {}),
  }));
  writeFileSync(join(dir, "memory.jsonl"), memory.map((m) => JSON.stringify(m)).join("\n") + (memory.length ? "\n" : ""));

  const seeds = store.seeds();
  for (const app of ["crm", "support", "docs", "projects"]) {
    const rows = seeds.filter((s) => s.app === app).map((s) => s.record);
    if (rows.length) {
      writeFileSync(join(dir, "seeds", `${app}.jsonl`), rows.map((r) => JSON.stringify(r)).join("\n") + "\n");
    }
  }

  writeFileSync(join(dir, "starter-pack.json"), JSON.stringify(starterPackFor(shape), null, 2) + "\n");

  const reportJson = {
    questions: store.questions().map((q) => ({ area: q.area, question: q.question })),
    checks: store.checks({ status: "confirmed" }).map((c) => ({
      kind: c.kind, verdict: c.verdict, reasoning: c.reasoning,
      a: c.entryA, b: c.entryB,
    })),
    entries: accepted.map((e) => ({ id: e.id, kind: e.kind, title: e.title, badge: e.badge })),
  };
  writeFileSync(join(dir, "report.json"), JSON.stringify(reportJson, null, 2) + "\n");

  if (reportHtmlPath) copyFileSync(reportHtmlPath, join(dir, "report.html"));

  // Include dry-run outputs when present next to the report.
  const dryrunJson = join(outDir, "dryrun.json");
  const dryrunHtml = join(outDir, "dryrun.html");
  if (existsSync(dryrunJson)) {
    copyFileSync(dryrunJson, join(dir, "dryrun.json"));
    const dr = JSON.parse(readFileSync(dryrunJson, "utf8"));
    manifest.counts.dryrun = dr.stats;
    writeFileSync(join(dir, "manifest.json"), JSON.stringify(manifest, null, 2) + "\n");
    if (existsSync(dryrunHtml)) copyFileSync(dryrunHtml, join(dir, "dryrun.html"));
  }

  return { dir, manifest };
}

function countBy(rows, fn) {
  const out = {};
  for (const r of rows) {
    const k = fn(r);
    out[k] = (out[k] ?? 0) + 1;
  }
  return out;
}
