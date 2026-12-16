// Small shared utilities. No dependencies.
import { randomUUID } from "node:crypto";
import { mkdirSync, existsSync, readFileSync } from "node:fs";

export const nowIso = () => new Date().toISOString();

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export function newEntryId() {
  return "ent_" + randomUUID().slice(0, 8);
}

export function slugify(text) {
  return String(text)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60) || "company";
}

export function readJsonFile(file) {
  return JSON.parse(readFileSync(file, "utf8"));
}

export function mkdirp(dir) {
  if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
  return dir;
}

export function hostOf(url) {
  try {
    return new URL(url).host;
  } catch {
    return null;
  }
}

export function escapeHtml(s) {
  return String(s ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

export function truncate(s, n) {
  s = String(s ?? "");
  return s.length <= n ? s : s.slice(0, n - 1) + "…";
}

export class UserError extends Error {}

export function fail(msg) {
  throw new UserError(msg);
}
