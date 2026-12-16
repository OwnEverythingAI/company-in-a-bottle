// Checker passes: deterministic candidate pairs + optional LLM adjudication.
import { tokenOverlap } from "./text.mjs";
import { adjudicateMessages } from "./prompts.mjs";

const CONTRADICTION_THRESHOLD = { shared: 4, jaccard: 0.22 };
const SUPERSESSION_THRESHOLD = { shared: 3, jaccard: 0.15 };

export function findCandidates(store) {
  const entries = store
    .entries()
    .filter((e) => e.status !== "rejected");
  const facts = entries.filter((e) => e.kind === "fact" && e.badge !== "gap");
  const decisions = entries.filter((e) => e.kind === "decision");

  const pairs = new Map(); // "a|b" -> {kind, a, b, shared, jaccard}
  const consider = (a, b, thresholds, kind) => {
    const { shared, jaccard } = tokenOverlap(`${a.title} ${a.body}`, `${b.title} ${b.body}`);
    const hit = shared >= thresholds.shared || jaccard >= thresholds.jaccard;
    if (!hit) return;
    const key = [a.id, b.id].sort().join("|");
    if (!pairs.has(key)) pairs.set(key, { kind, a, b, shared, jaccard });
  };
  for (let i = 0; i < facts.length; i++)
    for (let j = i + 1; j < facts.length; j++)
      consider(facts[i], facts[j], CONTRADICTION_THRESHOLD, "contradiction");
  for (let i = 0; i < decisions.length; i++)
    for (let j = i + 1; j < decisions.length; j++)
      consider(decisions[i], decisions[j], SUPERSESSION_THRESHOLD, "supersession");

  // Idempotent: don't re-add pairs already recorded.
  const existing = new Set(store.checks().map((c) => [c.entryA, c.entryB].sort().join("|") + ":" + c.kind));
  let added = 0;
  for (const [key, p] of pairs) {
    if (existing.has(key + ":" + p.kind)) continue;
    store.addCheck({ kind: p.kind, entryA: p.a.id, entryB: p.b.id });
    added++;
  }
  return { candidates: pairs.size, added };
}

/** LLM adjudication of candidate pairs (driver B only). */
export async function adjudicate(llm, store, { log = () => {} } = {}) {
  const candidates = store.checks({ status: "candidate" });
  const statsBefore = { ...llm.stats };
  let confirmed = 0;
  let dismissed = 0;
  for (const c of candidates) {
    const a = store.entry(c.entryA);
    const b = store.entry(c.entryB);
    if (!a || !b) {
      store.setCheckVerdict(c.id, { verdict: "unrelated", status: "dismissed", reasoning: "entry missing" });
      continue;
    }
    let out;
    try {
      out = await llm.chatJson(adjudicateMessages({ kind: c.kind, a, b }), { maxTokens: 400 });
    } catch {
      continue; // leave as candidate for a later run
    }
    const verdict = ["contradiction", "supersession", "consistent", "unrelated"].includes(out?.verdict)
      ? out.verdict
      : "unrelated";
    store.setCheckVerdict(c.id, { verdict, status: verdict === c.kind ? "confirmed" : "dismissed", reasoning: out?.reasoning });
    if (verdict === c.kind) {
      confirmed++;
      if (verdict === "supersession" && out?.newer === "A") store.linkSupersedes(a.id, b.id);
      if (verdict === "supersession" && out?.newer === "B") store.linkSupersedes(b.id, a.id);
      log(`${verdict}: "${a.title}" vs "${b.title}"`);
    } else {
      dismissed++;
    }
  }
  const d = (s) => llm.stats[s] - statsBefore[s];
  store.addUsage("check", d("promptTokens"), d("completionTokens"));
  return { adjudicated: candidates.length, confirmed, dismissed };
}
