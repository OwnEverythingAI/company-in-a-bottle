// Purpose-built validator for schemas/memory-entry.schema.json.
// No dependencies; deterministic; enforces the epistemic rules and the PII rule.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const HERE = dirname(fileURLToPath(import.meta.url));
export const SCHEMA_PATH = join(HERE, "..", "..", "schemas", "memory-entry.schema.json");

export const KINDS = ["fact", "decision", "playbook", "learning"];
export const BADGES = ["cited", "inferred", "gap"];
export const SCOPES = ["workspace", "customer", "project"];

const has = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
const isStr = (v) => typeof v === "string";
const isStrOrNull = (v) => v === null || typeof v === "string";

const EMAIL_RE = /[\w.+-]+@[\w-]+\.[\w.-]+/;
const PHONE_RE = /(?:\+?\d[\d\s().-]{8,}\d)/;
const SOCIAL_RE = /(?:linkedin\.com\/(?:in|pub)\/|twitter\.com\/|x\.com\/|instagram\.com\/|facebook\.com\/)/i;

export function loadSchema() {
  return JSON.parse(readFileSync(SCHEMA_PATH, "utf8"));
}

/**
 * Validate one candidate memory entry.
 * Returns { ok: true, entry } with normalized fields, or { ok: false, errors: [...] }.
 */
export function validateEntry(raw) {
  const errors = [];
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return { ok: false, errors: ["entry must be an object"] };
  }
  const e = {};

  // kind
  if (!KINDS.includes(raw.kind)) errors.push(`kind must be one of ${KINDS.join("/")}`);
  else e.kind = raw.kind;

  // title
  if (!isStr(raw.title) || !raw.title.trim()) errors.push("title is required");
  else if (raw.title.trim().length > 200) errors.push("title exceeds 200 chars");
  else e.title = raw.title.trim();

  // body
  if (!isStr(raw.body) || !raw.body.trim()) errors.push("body is required");
  else if (raw.body.trim().length > 20000) errors.push("body exceeds 20000 chars");
  else e.body = raw.body.trim();

  // scope
  e.scopeKind = raw.scopeKind ?? "workspace";
  if (!SCOPES.includes(e.scopeKind)) errors.push(`scopeKind must be one of ${SCOPES.join("/")}`);
  e.scopeId = raw.scopeId ?? null;
  if (!isStrOrNull(e.scopeId)) errors.push("scopeId must be a string or null");
  e.scopeLabel = raw.scopeLabel ?? null;
  if (!isStrOrNull(e.scopeLabel)) errors.push("scopeLabel must be a string or null");
  else if (e.scopeLabel && e.scopeLabel.length > 200) errors.push("scopeLabel exceeds 200 chars");

  // tags
  e.tags = raw.tags ?? [];
  if (!Array.isArray(e.tags) || e.tags.length > 30) errors.push("tags must be an array of at most 30");
  else {
    e.tags = e.tags.map((t) => String(t).trim().toLowerCase()).filter(Boolean);
    for (const t of e.tags) {
      if (t.length > 60) errors.push(`tag "${t.slice(0, 20)}…" exceeds 60 chars`);
    }
  }

  // provenance
  e.sourceKind = "external";
  e.sourceRef = raw.sourceRef ?? null;
  if (!isStrOrNull(e.sourceRef)) errors.push("sourceRef must be a string or null");
  else if (e.sourceRef && e.sourceRef.length > 500) errors.push("sourceRef exceeds 500 chars");
  e.changeNote = raw.changeNote ?? null;
  if (!isStrOrNull(e.changeNote)) errors.push("changeNote must be a string or null");
  else if (e.changeNote && e.changeNote.length > 500) errors.push("changeNote exceeds 500 chars");

  // badge + epistemic requirements
  e.badge = raw.badge;
  if (!BADGES.includes(e.badge)) errors.push(`badge must be one of ${BADGES.join("/")}`);

  e.citations = raw.citations ?? [];
  if (!Array.isArray(e.citations)) errors.push("citations must be an array");
  else {
    e.citations = e.citations.map((c, i) => {
      if (!c || typeof c !== "object") {
        errors.push(`citations[${i}] must be an object`);
        return null;
      }
      const out = { ref: String(c.ref ?? "").trim(), quote: String(c.quote ?? "").trim() };
      if (!out.ref) errors.push(`citations[${i}].ref is required`);
      if (out.ref.length > 500) errors.push(`citations[${i}].ref exceeds 500 chars`);
      if (out.quote.length > 400) errors.push(`citations[${i}].quote exceeds 400 chars (one sentence max)`);
      if (c.retrievedAt) out.retrievedAt = String(c.retrievedAt);
      return out;
    }).filter(Boolean);
  }

  e.supersedes = raw.supersedes ?? [];
  if (!Array.isArray(e.supersedes)) errors.push("supersedes must be an array of entry ids");
  else e.supersedes = e.supersedes.map(String).filter(Boolean);

  e.confidence = raw.confidence ?? null;
  if (e.confidence !== null && (typeof e.confidence !== "number" || e.confidence < 0 || e.confidence > 1)) {
    errors.push("confidence must be a number between 0 and 1, or null");
  }

  e.question = raw.question ?? null;
  if (!isStrOrNull(e.question)) errors.push("question must be a string or null");
  else if (e.question && e.question.length > 500) errors.push("question exceeds 500 chars");

  e.decidedAt = raw.decidedAt ?? null;
  if (!isStrOrNull(e.decidedAt)) errors.push("decidedAt must be a string or null");
  else if (e.decidedAt && !/^\d{4}(-\d{2})?(-\d{2})?$/.test(e.decidedAt)) {
    errors.push("decidedAt must be YYYY, YYYY-MM or YYYY-MM-DD");
  }

  // badge-conditioned requirements
  if (e.badge === "cited") {
    if (!e.sourceRef && !e.citations.some((c) => c.ref)) errors.push("badge=cited requires sourceRef or a citation ref");
    if (!e.citations.length) errors.push("badge=cited requires at least one citation");
  }
  if (e.badge === "inferred") {
    if (e.confidence === null) errors.push("badge=inferred requires confidence");
    if (!e.citations.length) errors.push("badge=inferred requires at least one citation stating its basis");
  }
  if (e.badge === "gap") {
    if (!e.question) errors.push("badge=gap requires question");
  }

  // Hard rule: companies, never people. Deterministic guard on all text fields.
  const textFields = [e.title, e.body, e.question ?? "", ...e.citations.map((c) => c.quote)].join("\n");
  if (EMAIL_RE.test(textFields)) errors.push("entry contains an email address (PII rule: companies, never people)");
  if (SOCIAL_RE.test(textFields)) errors.push("entry contains a personal social profile link (PII rule)");
  if (PHONE_RE.test(textFields)) errors.push("entry contains a phone number (PII rule)");

  if (errors.length) return { ok: false, errors };
  return { ok: true, entry: e };
}

/** Convert a stored/validated entry into OwnEverything's memory.entry.create input. */
export function toOwnEverythingCreate(entry, { badgeNote = true } = {}) {
  const changeNote = [
    "Imported by company-in-a-bottle",
    badgeNote ? `(epistemic badge: ${entry.badge})` : null,
  ]
    .filter(Boolean)
    .join(" ");
  return {
    kind: entry.kind,
    title: entry.title,
    body: entry.body,
    scopeKind: entry.scopeKind,
    scopeId: entry.scopeId ?? null,
    scopeLabel: entry.scopeLabel ?? null,
    tags: entry.tags ?? [],
    sourceKind: "external",
    sourceRef: entry.sourceRef ?? entry.citations?.[0]?.ref ?? null,
    changeNote: changeNote.slice(0, 500),
  };
}
