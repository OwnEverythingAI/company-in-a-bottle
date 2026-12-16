// Polite networking: robots.txt, rate limiting, identifiable user agent.
import { sleep } from "./util.mjs";

export const USER_AGENT =
  "company-in-a-bottle/0.1 (+https://github.com/OwnEverythingAI/company-in-a-bottle)";

export function parseRobots(text) {
  const lines = String(text).split(/\r?\n/);
  const groups = [];
  let current = null;
  let lastWasAgent = false;
  for (const raw of lines) {
    const line = raw.replace(/#.*$/, "").trim();
    if (!line) continue;
    const idx = line.indexOf(":");
    if (idx < 0) continue;
    const key = line.slice(0, idx).trim().toLowerCase();
    const value = line.slice(idx + 1).trim();
    if (key === "user-agent") {
      if (!current || !lastWasAgent) {
        current = { agents: [], disallow: [], allow: [], crawlDelay: null };
        groups.push(current);
      }
      current.agents.push(value.toLowerCase());
      lastWasAgent = true;
    } else if (current) {
      lastWasAgent = false;
      if (key === "disallow") current.disallow.push(value);
      else if (key === "allow") current.allow.push(value);
      else if (key === "crawl-delay") current.crawlDelay = Number(value) || null;
    }
  }
  return groups;
}

export function robotsAllows(groups, pathname) {
  let best = null;
  for (const g of groups) {
    if (g.agents.includes("company-in-a-bottle")) best = g;
    else if (g.agents.includes("*") && !best) best = g;
  }
  if (!best) return true;
  const matches = (prefix) =>
    prefix !== "" && (prefix === "/" || pathname.startsWith(prefix));
  // RFC 9309: most specific (longest) matching rule wins; Allow beats Disallow on ties.
  let bestAllow = 0;
  let bestDisallow = 0;
  for (const a of best.allow) if (matches(a)) bestAllow = Math.max(bestAllow, a.length);
  for (const d of best.disallow) if (matches(d) && d.length > 0) bestDisallow = Math.max(bestDisallow, d.length);
  return bestAllow > bestDisallow || bestDisallow === 0;
}

export function robotsCrawlDelay(groups) {
  for (const g of groups) {
    if (g.agents.includes("company-in-a-bottle") && g.crawlDelay) return g.crawlDelay;
  }
  for (const g of groups) if (g.agents.includes("*") && g.crawlDelay) return g.crawlDelay;
  return null;
}

export class PoliteFetcher {
  constructor({ minIntervalMs = 400, timeoutMs = 15000, maxRetries = 2 } = {}) {
    this.minIntervalMs = minIntervalMs;
    this.timeoutMs = timeoutMs;
    this.maxRetries = maxRetries;
    this.lastFetchAt = 0;
    this.requestCount = 0;
  }

  async fetch(url, { accept = "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.5" } = {}) {
    const wait = this.lastFetchAt + this.minIntervalMs - Date.now();
    if (wait > 0) await sleep(wait);
    this.lastFetchAt = Date.now();
    this.requestCount++;
    for (let attempt = 0; attempt <= this.maxRetries; attempt++) {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), this.timeoutMs);
      try {
        const res = await fetch(url, {
          headers: { "user-agent": USER_AGENT, accept },
          redirect: "follow",
          signal: ctrl.signal,
        });
        clearTimeout(timer);
        if (res.status === 429 || res.status === 503) {
          const retryAfter = Number(res.headers.get("retry-after")) || 2 ** attempt;
          await sleep(Math.min(retryAfter, 30) * 1000);
          continue;
        }
        return res;
      } catch {
        clearTimeout(timer);
        if (attempt < this.maxRetries) await sleep(500 * 2 ** attempt);
      }
    }
    return null;
  }

  async fetchText(url, opts) {
    const res = await this.fetch(url, opts);
    if (!res || !res.ok) return null;
    const type = res.headers.get("content-type") || "";
    if (!/text\/|application\/(xml|json|rss)/.test(type)) return null;
    return res.text();
  }
}

export function parseSitemap(xml, baseUrl) {
  const out = [];
  const re = /<loc>\s*([^<\s]+)\s*<\/loc>/gi;
  let m;
  while ((m = re.exec(String(xml)))) {
    try {
      out.push(new URL(m[1], baseUrl).toString());
    } catch {
      /* ignore */
    }
  }
  return out;
}
