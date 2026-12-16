import { test } from "node:test";
import assert from "node:assert/strict";
import { parseRobots, robotsAllows, robotsCrawlDelay, parseSitemap } from "../src/lib/net.mjs";

test("robots: respects specific and wildcard groups", () => {
  const groups = parseRobots(`
User-agent: *
Disallow: /private
Crawl-delay: 2

User-agent: company-in-a-bottle
Disallow: /secret
`);
  assert.equal(robotsAllows(groups, "/pricing"), true);
  assert.equal(robotsAllows(groups, "/secret/x"), false);
  assert.equal(robotsAllows(groups, "/private"), true, "specific group overrides *");
  assert.equal(robotsCrawlDelay(groups), 2);
});

test("robots: allow overrides disallow, empty disallow allows all", () => {
  const groups = parseRobots(`User-agent: *\nDisallow: /docs\nAllow: /docs/public\n`);
  assert.equal(robotsAllows(groups, "/docs/internal"), false);
  assert.equal(robotsAllows(groups, "/docs/public/x"), true);
  const open = parseRobots("User-agent: *\nDisallow:\n");
  assert.equal(robotsAllows(open, "/anything"), true);
});

test("robots: no groups allows all", () => {
  assert.equal(robotsAllows(parseRobots(""), "/x"), true);
});

test("parseSitemap extracts absolute urls", () => {
  const xml = `<urlset><url><loc>https://acme.example/pricing</loc></url><url><loc>/docs/a</loc></url></urlset>`;
  const urls = parseSitemap(xml, "https://acme.example");
  assert.deepEqual(urls, ["https://acme.example/pricing", "https://acme.example/docs/a"]);
});
