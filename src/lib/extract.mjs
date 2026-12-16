// Extraction pipeline (driver B): shape classification + parallel chunk fan-out.
// In skill mode (driver A), the agent drafts entries itself and they enter
// through the same validation + store path via ingestCandidates().
import { LLM, fanOut } from "./llm.mjs";
import { extractMessages, shapeMessages } from "./prompts.mjs";
import { validateEntry } from "./schema.mjs";
import { truncate } from "./util.mjs";

export function resolveCompany(store, { fallback = "the company" } = {}) {
  return store.getMeta("company") || fallback;
}

export async function classifyShape(llm, store) {
  const chunks = store.chunks();
  const sample = chunks
    .slice(0, 12)
    .map((c) => `## ${c.title ?? c.sourceTitle}\n${c.text}`)
    .join("\n\n");
  const company = resolveCompany(store);
  const out = await llm.chatJson(shapeMessages({ company, sample }), { maxTokens: 512 });
  const shape = out && typeof out === "object" ? out : {};
  const allowed = ["saas", "agency", "dtc", "marketplace", "other"];
  if (!allowed.includes(shape.shape)) shape.shape = "other";
  store.setMeta("shape", shape.shape);
  if (shape.rationale) store.setMeta("shapeRationale", shape.rationale);
  store.addUsage("shape", llm.stats.promptTokens, llm.stats.completionTokens);
  return shape;
}

/** Fan out chunk extraction with the direct-inference driver. */
export async function extractChunks(llm, store, { concurrency = 8, log = () => {} } = {}) {
  const chunks = store.chunks({ unprocessedOnly: true });
  if (!chunks.length) return { extracted: 0, rejected: 0, errors: 0 };

  const company = resolveCompany(store);
  let extracted = 0;
  let rejected = 0;
  const statsBefore = { ...llm.stats };

  const { errors } = await fanOut(
    chunks,
    async (chunk) => {
      const out = await llm.chatJson(
        extractMessages({ company, url: chunk.sourceUrl, title: chunk.title, text: chunk.text }),
        { maxTokens: 3000 },
      );
      const candidates = Array.isArray(out?.entries) ? out.entries : [];
      const good = [];
      for (const raw of candidates) {
        const v = validateEntry({ ...raw, sourceRef: raw.sourceRef ?? chunk.anchor });
        if (v.ok) good.push(v.entry);
        else rejected++;
      }
      for (const entry of good) store.insertEntry(entry, { origin: "llm", chunkId: chunk.id });
      extracted += good.length;
      return good.length;
    },
    { concurrency, onProgress: (done, total) => log(`extracted ${done}/${total} chunks`) },
  );

  store.markChunksProcessed(chunks.map((c) => c.id));
  const d = (s) => llm.stats[s] - statsBefore[s];
  store.addUsage("extract", d("promptTokens"), d("completionTokens"));
  return { extracted, rejected, errors: errors.length };
}

/**
 * Skill mode / hand-written candidates: validate a JSON array (or JSONL lines)
 * of entries and insert them as proposals. Returns { accepted, rejected }.
 */
export function ingestCandidates(store, input) {
  let items = [];
  if (typeof input === "string") {
    const trimmed = input.trim();
    if (!trimmed) return { accepted: 0, rejected: 0, details: [] };
    try {
      items = JSON.parse(trimmed);
    } catch {
      items = trimmed
        .split(/\n+/)
        .filter((l) => l.trim().startsWith("{"))
        .map((l) => JSON.parse(l));
    }
  } else if (Array.isArray(input)) {
    items = input;
  } else if (input && typeof input === "object" && Array.isArray(input.entries)) {
    items = input.entries;
  }
  const details = [];
  let accepted = 0;
  let rejected = 0;
  for (const raw of items) {
    const v = validateEntry(raw);
    if (v.ok) {
      store.insertEntry(v.entry, { origin: raw?.origin ?? "agent" });
      accepted++;
    } else {
      rejected++;
      details.push({ title: raw?.title ?? "(untitled)", errors: v.errors });
    }
  }
  return { accepted, rejected, details };
}

export function summaryForPrompt(store) {
  const entries = store.entries({ status: "accepted" }).concat(store.entries({ status: "proposed" }));
  const byKind = {};
  for (const e of entries) (byKind[e.kind] ??= []).push(e);
  const section = (kind) =>
    (byKind[kind] ?? [])
      .map((e) => `- [${e.badge}] ${e.title}: ${truncate(e.body, 220)}`)
      .slice(0, 30)
      .join("\n");
  return [
    `FACTS:\n${section("fact") || "(none)"}`,
    `DECISIONS:\n${section("decision") || "(none)"}`,
    `PLAYBOOKS:\n${section("playbook") || "(none)"}`,
    `LEARNINGS:\n${section("learning") || "(none)"}`,
    `GAPS:\n${(byKind.gap ?? store.entries().filter((e) => e.badge === "gap")).map((e) => `- ${e.question}`).join("\n") || "(none)"}`,
  ].join("\n\n");
}
