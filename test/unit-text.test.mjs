import { test } from "node:test";
import assert from "node:assert/strict";
import { htmlToText, pageTitle, metaRobots, piiScrub, chunkText, tokenOverlap, extractLinks } from "../src/lib/text.mjs";
import { sanitizeMatchQuery } from "../src/lib/store.mjs";

test("htmlToText strips noise and keeps structure", () => {
  const html = `<html><head><title>Acme — Pricing</title><style>.x{}</style></head>
  <body><nav>Home Docs</nav><h1>Plans</h1><p>Free tier includes <b>5,000 credits</b>.</p>
  <script>alert(1)</script><footer>© Acme</footer></body></html>`;
  const text = htmlToText(html);
  assert.ok(text.includes("# Plans"));
  assert.ok(text.includes("Free tier includes 5,000 credits."));
  assert.ok(!text.includes("alert"));
  assert.ok(!text.includes("Home Docs"));
  assert.equal(pageTitle(html), "Acme — Pricing");
});

test("metaRobots detects noindex", () => {
  assert.ok(metaRobots('<meta name="robots" content="noindex,nofollow">').includes("noindex"));
  assert.equal(metaRobots("<html></html>"), "");
});

test("piiScrub removes emails, phones, and social profiles", () => {
  const out = piiScrub("Contact jdoe@acmegrid.example or +31 10 555 1234, see https://linkedin.com/in/janedoe for details.");
  assert.ok(!out.includes("jdoe@"));
  assert.ok(!out.includes("555 1234"));
  assert.ok(!out.includes("linkedin.com"));
  assert.ok(out.includes("[email removed]"));
  assert.ok(out.includes("[phone removed]"));
  assert.ok(out.includes("[social profile removed]"));
});

test("piiScrub does not mangle prices and dates", () => {
  const out = piiScrub("Raise Team plan price from EUR 390 to EUR 490 (2024-02).");
  assert.equal(out, "Raise Team plan price from EUR 390 to EUR 490 (2024-02).");
});

test("chunkText splits by size and keeps headings", () => {
  const text = "## Pricing\n\n" + "A".repeat(600) + "\n\n" + "## Support\n\n" + "B".repeat(600);
  const chunks = chunkText(text, { maxChars: 700 });
  assert.ok(chunks.length >= 2);
  assert.ok(chunks.some((c) => c.title === "Pricing"));
  assert.ok(chunks.some((c) => c.title === "Support"));
});

test("tokenOverlap finds related entries", () => {
  const { shared, jaccard } = tokenOverlap(
    "The free tier includes 10000 compute-credits per month",
    "Free tier includes 5000 compute-credits per month",
  );
  assert.ok(shared >= 4, `shared=${shared}`);
  assert.ok(jaccard > 0.2, `jaccard=${jaccard}`);
});

test("extractLinks resolves links and strips fragments", () => {
  const links = extractLinks('<a href="/docs/x">x</a><a href="https://other.com/y">y</a><a href="https://a.com/z#frag">z</a>', "https://a.com/page");
  assert.ok(links.includes("https://a.com/docs/x"));
  assert.ok(links.includes("https://a.com/z"));
  assert.ok(links.includes("https://other.com/y"), "origin filtering happens in the crawler, not here");
  assert.ok(!links.some((l) => l.includes("#")));
});

test("sanitizeMatchQuery builds safe FTS5 queries", () => {
  assert.equal(sanitizeMatchQuery('pricing "credits" and; the'), '"pricing" "credits"');
  assert.equal(sanitizeMatchQuery("!!!"), "");
});
