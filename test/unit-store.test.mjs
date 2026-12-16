import { test } from "node:test";
import assert from "node:assert/strict";
import { Store } from "../src/lib/store.mjs";
import { validateEntry } from "../src/lib/schema.mjs";

const mk = (over = {}) => validateEntry({
  kind: "fact",
  title: "Free tier includes 5,000 credits",
  body: "The free tier includes 5,000 compute-credits per month.",
  badge: "cited",
  sourceRef: "https://acme.example/pricing",
  citations: [{ ref: "https://acme.example/pricing", quote: "Free tier includes 5,000 compute-credits." }],
  tags: ["pricing"],
  ...over,
}).entry;

test("store: insert, search (FTS), status transitions", () => {
  const store = new Store(":memory:");
  const id = store.insertEntry(mk());
  // proposed entries are not in accepted search
  assert.equal(store.searchEntries("credits", { status: "accepted" }).length, 0);
  store.setEntryStatus(id, "accepted");
  const hits = store.searchEntries("compute credits", { status: "accepted" });
  assert.equal(hits.length, 1);
  assert.equal(hits[0].id, id);
  assert.equal(hits[0].badge, "cited");
  assert.deepEqual(hits[0].tags, ["pricing"]);
  store.setEntryStatus(id, "rejected");
  assert.equal(store.searchEntries("credits", { status: "accepted" }).length, 0);
  store.close();
});

test("store: kind filter and usage accounting", () => {
  const store = new Store(":memory:");
  store.insertEntry(mk({ kind: "decision", title: "Raise prices", body: "Raised team plan pricing in 2024." }));
  store.insertEntry(mk());
  store.addUsage("extract", 100, 50);
  store.addUsage("extract", 10, 5);
  const t = store.usageTotals();
  assert.equal(t.calls, 2);
  assert.equal(t.promptTokens, 110);
  assert.equal(store.entries({ kind: "decision" }).length, 1);
  store.close();
});

test("store: checks, supersedes links, questions, seeds, meta", () => {
  const store = new Store(":memory:");
  const a = store.insertEntry(mk({ kind: "decision", title: "Offer on-prem", body: "Offered on-prem installs." }));
  const b = store.insertEntry(mk({ kind: "decision", title: "Discontinue on-prem", body: "Discontinued on-prem installs." }));
  const cid = store.addCheck({ kind: "supersession", entryA: a, entryB: b });
  store.setCheckVerdict(cid, { verdict: "supersession", status: "confirmed", reasoning: "B replaces A" });
  store.linkSupersedes(b, a);
  assert.deepEqual(store.entry(b).supersedes, [a]);
  assert.equal(store.checks({ status: "confirmed" }).length, 1);
  store.addQuestions([{ area: "support", question: "What is the SLA credit?" }]);
  assert.equal(store.questions().length, 1);
  store.addSeed("crm", { name: "Vector Mills", domain: "vectormills.com" });
  assert.equal(store.seeds("crm")[0].record.name, "Vector Mills");
  store.setMeta("company", "Acme Grid");
  assert.equal(store.getMeta("company"), "Acme Grid");
  store.close();
});
