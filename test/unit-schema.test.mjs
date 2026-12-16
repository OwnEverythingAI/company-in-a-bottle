import { test } from "node:test";
import assert from "node:assert/strict";
import { validateEntry, toOwnEverythingCreate } from "../src/lib/schema.mjs";

const CITED = {
  kind: "fact",
  title: "Free tier includes 5,000 credits",
  body: "The free tier includes 5,000 compute-credits per month.",
  badge: "cited",
  sourceRef: "https://acme.example/pricing#chunk-1",
  citations: [{ ref: "https://acme.example/pricing#chunk-1", quote: "Free: includes 5,000 compute-credits per month." }],
  tags: ["pricing"],
};

test("valid cited entry passes", () => {
  const v = validateEntry(CITED);
  assert.ok(v.ok, JSON.stringify(v.errors));
  assert.equal(v.entry.kind, "fact");
  assert.equal(v.entry.sourceKind, "external");
});

test("cited without citations fails", () => {
  const v = validateEntry({ ...CITED, citations: [] });
  assert.ok(!v.ok);
  assert.ok(v.errors.some((e) => e.includes("cited requires")));
});

test("inferred without confidence fails", () => {
  const v = validateEntry({ ...CITED, badge: "inferred", confidence: null, citations: [{ ref: "x", quote: "basis" }] });
  assert.ok(!v.ok);
  assert.ok(v.errors.some((e) => e.includes("confidence")));
});

test("gap without question fails; gap with question passes", () => {
  const bad = validateEntry({ ...CITED, badge: "gap", citations: [] });
  assert.ok(!bad.ok);
  const good = validateEntry({ ...CITED, badge: "gap", citations: [], question: "What is the SLA credit?" });
  assert.ok(good.ok, JSON.stringify(good.errors));
});

test("PII rule: email, phone, social links are rejected", () => {
  for (const [label, body] of [
    ["email", "Contact jdoe@acme.example for details."],
    ["phone", "Call +31 10 555 1234 to upgrade."],
    ["social", "See https://linkedin.com/in/janedoe for the team."],
  ]) {
    const v = validateEntry({ ...CITED, body });
    assert.ok(!v.ok, `${label} should fail`);
    assert.ok(v.errors.some((e) => e.toLowerCase().includes("pii") || e.includes("email") || e.includes("phone") || e.includes("social")), label);
  }
});

test("bad kind, long title, too many tags fail", () => {
  assert.ok(!validateEntry({ ...CITED, kind: "note" }).ok);
  assert.ok(!validateEntry({ ...CITED, title: "x".repeat(201) }).ok);
  assert.ok(!validateEntry({ ...CITED, tags: Array.from({ length: 31 }, (_, i) => `t${i}`) }).ok);
});

test("decidedAt format is enforced", () => {
  assert.ok(!validateEntry({ ...CITED, kind: "decision", decidedAt: "March 2023" }).ok);
  assert.ok(validateEntry({ ...CITED, kind: "decision", decidedAt: "2023-03" }).ok);
});

test("toOwnEverythingCreate maps to the OE contract", () => {
  const { entry } = validateEntry(CITED);
  const mapped = toOwnEverythingCreate(entry);
  assert.equal(mapped.kind, "fact");
  assert.equal(mapped.sourceKind, "external");
  assert.equal(mapped.sourceRef, CITED.sourceRef);
  assert.deepEqual(mapped.tags, ["pricing"]);
  assert.ok(typeof mapped.changeNote === "string" && mapped.changeNote.includes("company-in-a-bottle"));
  assert.ok(!("badge" in mapped)); // OE fields only
});
