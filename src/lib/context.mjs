// AGENTS.md / CLAUDE.md generator: repo-native company context compiled from memory.
import { writeFileSync } from "node:fs";
import { join, dirname, resolve } from "node:path";
import { truncate, escapeHtml } from "./util.mjs";

export function renderContext(store) {
  const company = store.getMeta("company") || "the company";
  const entries = store.entries({ status: "accepted" });
  const questions = store.questions();
  const section = (kind, label, max = 25) => {
    const rows = entries.filter((e) => e.kind === kind).slice(0, max);
    if (!rows.length) return "";
    return `\n## ${label}\n\n` + rows.map((e) =>
      `- **${e.title}**${e.decidedAt ? ` _(${e.decidedAt})_` : ""} — ${truncate(e.body, 400)}${e.sourceRef ? ` [source](${e.sourceRef})` : ""}`
    ).join("\n") + "\n";
  };
  const supersedesNote = (entries) => {
    const linked = entries.filter((e) => e.supersedes?.length);
    if (!linked.length) return "";
    return `\n> Decision lineage: ${linked.map((e) => `"${e.title}" supersedes ${e.supersedes.length} earlier decision(s)`).join("; ")}.\n`;
  };

  return `# Company context — ${company}

This file was compiled from the company's public footprint by
[company-in-a-bottle](https://github.com/OwnEverythingAI/company-in-a-bottle).
Entries are badged: **cited** (traceable to a public source), **inferred**
(model inference — verify before relying on it), **gap** (unanswered question).
Full memory, citations and contradictions live in \`.bottle/\` — query it live
with \`npx company-in-a-bottle serve\` as an MCP server.
${section("fact", "Facts")}${section("decision", "Decisions", 40)}${supersedesNote(entries)}${section("playbook", "Playbooks")}${section("learning", "Learnings")}
${questions.length ? `## Open questions (do not assume answers)\n\n` + questions.slice(0, 40).map((q) => `- (${q.area}) ${q.question}`).join("\n") + "\n" : ""}
---
_Generated ${new Date().toISOString()}. Re-run \`bottle context\` after recompiling._
`;
}

export function writeContext(store, { file = "AGENTS.md", alsoClaude = true } = {}) {
  const content = renderContext(store);
  writeFileSync(file, content);
  let written = [file];
  if (alsoClaude) {
    const claude = join(dirname(resolve(file)), "CLAUDE.md");
    writeFileSync(claude, content);
    written.push(claude);
  }
  return { written, content };
}

export { escapeHtml };
