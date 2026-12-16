// Text processing: HTML→text, chunking, PII scrubbing. No dependencies.
// Deterministic: same input, same output. Used by both LLM drivers and the skill.

const ENTITIES = {
  "&amp;": "&", "&lt;": "<", "&gt;": ">", "&quot;": '"', "&#39;": "'",
  "&apos;": "'", "&nbsp;": " ", "&mdash;": "—", "&ndash;": "–",
  "&hellip;": "…", "&rsquo;": "'", "&lsquo;": "'", "&ldquo;": '"',
  "&rdquo;": '"', "&copy;": "©", "&trade;": "™", "&reg;": "®",
};

export function decodeEntities(s) {
  return s
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(parseInt(d, 10)))
    .replace(/&[a-z]+;/gi, (m) => ENTITIES[m.toLowerCase()] ?? m);
}

/** Strip markup noise, keep structure (headings, list items, paragraphs). */
export function htmlToText(html) {
  let s = String(html);
  s = s.replace(/<!--[\s\S]*?-->/g, " ");
  s = s.replace(/<(script|style|noscript|svg|template)[\s\S]*?<\/\1>/gi, " ");
  s = s.replace(/<(nav|header|footer|aside|form)[\s\S]*?<\/\1>/gi, " ");
  // Preserve structure as markdown-ish text.
  s = s.replace(/<h([1-6])[^>]*>([\s\S]*?)<\/h\1>/gi, (_, level, inner) => {
    const hashes = "#".repeat(Number(level));
    return `\n\n${hashes} ${stripTags(inner).trim()}\n\n`;
  });
  s = s.replace(/<li[^>]*>([\s\S]*?)<\/li>/gi, (_, inner) => `\n- ${stripTags(inner).trim()}`);
  s = s.replace(/<t[dh][^>]*>/gi, " ");
  s = s.replace(/<(p|div|section|article|br|tr|table|ul|ol|dl)[^>]*>/gi, "\n");
  s = s.replace(/<\/(p|div|section|article|li|tr|table|ul|ol|dl)>/gi, "\n");
  s = stripTags(s);
  s = decodeEntities(s);
  s = s.replace(/[ \t]+/g, " ");
  s = s.replace(/\s+([.,;:!?])/g, "$1");
  s = s.replace(/\n{3,}/g, "\n\n");
  return s.trim();
}

function stripTags(s) {
  return s.replace(/<[^>]+>/g, "");
}

export function pageTitle(html) {
  const m = String(html).match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  return m ? decodeEntities(m[1]).trim().slice(0, 200) : null;
}

export function metaRobots(html) {
  const m = String(html).match(
    /<meta[^>]+name=["']robots["'][^>]+content=["']([^"']*)["']/i,
  );
  return m ? m[1].toLowerCase() : "";
}

/** Never record people's contact details or social profiles, even from public pages. */
export function piiScrub(text) {
  return String(text)
    .replace(/[\w.+-]+@[\w-]+\.[\w.-]+/g, "[email removed]")
    // Phone numbers: digit groups joined by separators, 9-15 digits total, no
    // letters inside (so "EUR 390 to EUR 490" is never mistaken for a phone).
    .replace(/(?<![\w+])(?:\+\d{1,3}[\s.-]?)?(?:\(\d{1,4}\)[\s.-]?)?\d{2,4}(?:[\s.-]\d{2,4}){2,3}(?![\w])/g, (m) => {
      const digits = m.replace(/\D/g, "");
      return digits.length >= 9 && digits.length <= 15 ? "[phone removed]" : m;
    })
    .replace(
      /(?:https?:\/\/)?(?:[a-z0-9-]+\.)*(?:linkedin\.com\/(?:in|pub)\/|twitter\.com\/|x\.com\/|instagram\.com\/|facebook\.com\/)[\w./-]*/gi,
      "[social profile removed]",
    );
}

/** Extract same-origin hrefs from an HTML document. */
export function extractLinks(html, baseUrl) {
  const out = new Set();
  const re = /href=["']([^"']+)["']/gi;
  let m;
  while ((m = re.exec(String(html)))) {
    try {
      const u = new URL(m[1], baseUrl);
      if (u.protocol !== "http:" && u.protocol !== "https:") continue;
      u.hash = "";
      out.add(u.toString());
    } catch {
      /* ignore malformed hrefs */
    }
  }
  return [...out];
}

/**
 * Chunk plain text for extraction. Returns [{ title, text }] where title is the
 * nearest preceding heading (or the source title) and text is ~maxChars long.
 */
export function chunkText(text, { maxChars = 1200, sourceTitle = "" } = {}) {
  const paragraphs = String(text)
    .split(/\n{2,}/)
    .map((p) => p.replace(/\n(?!\s*[-#])/g, " ").trim())
    .filter(Boolean);
  const chunks = [];
  let heading = sourceTitle;
  let buf = [];
  let len = 0;
  const flush = () => {
    if (buf.length) {
      chunks.push({ title: heading || sourceTitle, text: buf.join("\n\n") });
      buf = [];
      len = 0;
    }
  };
  for (const p of paragraphs) {
    if (/^#{1,6}\s/.test(p)) {
      flush();
      heading = p.replace(/^#{1,6}\s+/, "").trim();
      // Short standalone headings ride along with the next chunk, not alone.
      if (p.length < 80) continue;
    }
    const isHeadingOnly = /^#{1,6}\s/.test(p) && p.length < 80;
    if (isHeadingOnly) continue;
    if (len + p.length > maxChars && buf.length) flush();
    buf.push(p);
    len += p.length;
    if (len >= maxChars) flush();
  }
  flush();
  return chunks;
}

const STOPWORDS = new Set(
  ("a an and are as at be by for from has have how i in is it its of on or that the their this to was we were what when where which who will with you your our not can do does did they them then than also more most other some such only own same so too very s t just don now"
    .split(" ")),
);

export function significantTokens(text) {
  const words = String(text)
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, " ")
    .split(/\s+/)
    .filter((w) => w.length > 3 && !STOPWORDS.has(w));
  return new Set(words);
}

export function tokenOverlap(a, b) {
  const A = significantTokens(a);
  const B = significantTokens(b);
  if (!A.size || !B.size) return { shared: 0, jaccard: 0 };
  let shared = 0;
  for (const t of A) if (B.has(t)) shared++;
  return { shared, jaccard: shared / (A.size + B.size - shared) };
}
