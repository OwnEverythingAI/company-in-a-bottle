// Footprint crawler: polite web crawl (sitemap + seeds) or local folder ingest.
import { readdirSync, statSync, readFileSync } from "node:fs";
import { join, extname, relative } from "node:path";
import { PoliteFetcher, parseRobots, robotsAllows, robotsCrawlDelay, parseSitemap } from "./net.mjs";
import { htmlToText, pageTitle, metaRobots, piiScrub, extractLinks, chunkText } from "./text.mjs";
import { hostOf } from "./util.mjs";

const SEED_PATHS = [
  "", "pricing", "docs", "blog", "changelog", "customers", "faq", "about",
  "careers", "help", "support", "terms", "privacy", "handbook", "company",
];

const SITEMAP_PRIORITY = /(pricing|docs|changelog|customers|faq|about|careers|handbook|help|support)/i;

function isFolder(target) {
  return !/^https?:\/\//i.test(target);
}

/** Crawl a URL (or ingest a local folder) into the store. Returns a summary. */
export async function crawl(target, store, { maxPages = 25, include = [], log = () => {} } = {}) {
  if (isFolder(target)) return ingestFolder(target, store, { log });
  return crawlWeb(target, store, { maxPages, include, log });
}

async function crawlWeb(rawUrl, store, { maxPages, include, log }) {
  const origin = new URL(rawUrl);
  const host = origin.host;
  const fetcher = new PoliteFetcher({});

  // robots.txt — respect it, including our opt-out directive.
  const robotsTxt = (await fetcher.fetchText(`${origin.origin}/robots.txt`, { accept: "text/plain,*/*" })) ?? "";
  if (/bottle:\s*off/i.test(robotsTxt)) {
    throw new Error(`Site ${host} has opted out via "bottle: off" in robots.txt. Aborting.`);
  }
  const robotsGroups = parseRobots(robotsTxt);
  const delay = robotsCrawlDelay(robotsGroups);
  if (delay) fetcher.minIntervalMs = Math.max(fetcher.minIntervalMs, delay * 1000);
  const allowed = (u) => {
    try {
      const p = new URL(u);
      return p.host === host && robotsAllows(robotsGroups, p.pathname);
    } catch {
      return false;
    }
  };

  // Candidate URLs: explicit target + seed paths + sitemap + extra includes.
  const queue = new Set();
  const add = (u) => {
    if (allowed(u) && !queue.has(u)) queue.add(u);
  };
  add(origin.toString());
  for (const p of SEED_PATHS) add(new URL(origin.origin + "/" + p).toString());
  for (const u of include) {
    try {
      add(new URL(u, origin).toString());
    } catch {
      /* ignore bad include */
    }
  }
  for (const smPath of ["/sitemap.xml", "/sitemap_index.xml", "/docs/sitemap.xml"]) {
    const xml = await fetcher.fetchText(origin.origin + smPath);
    if (xml) {
      const urls = parseSitemap(xml, origin.origin)
        .filter((u) => allowed(u) && SITEMAP_PRIORITY.test(u));
      for (const u of urls) add(u);
    }
  }

  // One polite hop from the first fetched pages, same-origin only.
  const seen = new Set();
  const queued = [];
  let pages = 0;
  let skipped = 0;

  const fetchPage = async (url) => {
    if (pages >= maxPages || seen.has(url)) return;
    seen.add(url);
    const html = await fetcher.fetchText(url);
    if (html == null) {
      skipped++;
      return;
    }
    if (metaRobots(html).includes("noindex")) {
      skipped++;
      return;
    }
    const title = pageTitle(html) ?? url;
    const text = piiScrub(htmlToText(html));
    if (!text || text.length < 60) {
      skipped++;
      return;
    }
    const sourceId = store.upsertSource({ url, kind: "web", title });
    const base = { sourceTitle: title };
    const chunks = chunkText(text, base);
    chunks.forEach((c, i) => store.addChunk(sourceId, { anchor: `${url}#chunk-${i + 1}`, ...c }));
    pages++;
    queued.push({ url, links: extractLinks(html, url) });
    log(`fetched ${url} (${chunks.length} chunks)`);
  };

  while (queue.size && pages < maxPages) {
    const url = queue.values().next().value;
    queue.delete(url);
    await fetchPage(url);
    if (queued.length > 0 && pages < maxPages) {
      // Expand one level from the most recent page (bounded).
      const { links } = queued.shift();
      const sameHostLinks = links
        .filter(allowed)
        .filter((u) => SITEMAP_PRIORITY.test(u) || /\/docs?\//.test(u))
        .slice(0, 12);
      for (const u of sameHostLinks) add(u);
    }
  }

  return { pages, skipped, chunks: store.chunks().length, host };
}

function ingestFolder(dir, store, { log } = {}) {
  const files = [];
  const walk = (d) => {
    let entries;
    try {
      entries = readdirSync(d);
    } catch {
      return;
    }
    for (const name of entries) {
      if ([".git", "node_modules", ".bottle", "dist", "coverage"].includes(name)) continue;
      const full = join(d, name);
      let st;
      try {
        st = statSync(full);
      } catch {
        continue;
      }
      if (st.isDirectory()) walk(full);
      else if ([".md", ".txt", ".markdown"].includes(extname(name).toLowerCase())) files.push(full);
    }
  };
  walk(dir);
  let chunks = 0;
  for (const file of files) {
    const raw = readFileSync(file, "utf8");
    // Local files are the user's own material; still scrub contact details.
    const text = piiScrub(raw);
    if (!text.trim()) continue;
    const url = `file://${file}`;
    const sourceId = store.upsertSource({ url, kind: "folder", title: relative(dir, file) });
    for (const c of chunkText(text, { sourceTitle: relative(dir, file) })) {
      store.addChunk(sourceId, { anchor: `${url}`, ...c });
      chunks++;
    }
    log(`ingested ${relative(dir, file)}`);
  }
  return { pages: files.length, skipped: 0, chunks, host: null, folder: dir };
}
