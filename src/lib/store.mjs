// SQLite store via node:sqlite (Node >= 22.5). Zero dependencies, FTS5 included.
import { DatabaseSync } from "node:sqlite";
import { mkdirSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { newEntryId, nowIso } from "./util.mjs";

const DDL = `
CREATE TABLE IF NOT EXISTS meta(key TEXT PRIMARY KEY, value TEXT);
CREATE TABLE IF NOT EXISTS sources(
  id INTEGER PRIMARY KEY,
  url TEXT UNIQUE,
  kind TEXT NOT NULL,
  title TEXT,
  fetchedAt TEXT,
  processed INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS chunks(
  id INTEGER PRIMARY KEY,
  sourceId INTEGER NOT NULL,
  anchor TEXT,
  title TEXT,
  text TEXT NOT NULL,
  processed INTEGER NOT NULL DEFAULT 0
);
CREATE VIRTUAL TABLE IF NOT EXISTS chunks_fts USING fts5(title, text, content='chunks', content_rowid='id');
CREATE TRIGGER IF NOT EXISTS chunks_ai AFTER INSERT ON chunks BEGIN
  INSERT INTO chunks_fts(rowid, title, text) VALUES (new.id, new.title, new.text);
END;
CREATE TABLE IF NOT EXISTS entries(
  id TEXT PRIMARY KEY,
  status TEXT NOT NULL DEFAULT 'proposed',
  kind TEXT NOT NULL,
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  scopeKind TEXT NOT NULL DEFAULT 'workspace',
  scopeId TEXT,
  scopeLabel TEXT,
  tags TEXT NOT NULL DEFAULT '[]',
  sourceKind TEXT NOT NULL DEFAULT 'external',
  sourceRef TEXT,
  changeNote TEXT,
  badge TEXT NOT NULL,
  citations TEXT NOT NULL DEFAULT '[]',
  supersedes TEXT NOT NULL DEFAULT '[]',
  confidence REAL,
  question TEXT,
  decidedAt TEXT,
  origin TEXT NOT NULL DEFAULT 'llm',
  chunkId INTEGER,
  createdAt TEXT NOT NULL,
  updatedAt TEXT NOT NULL
);
CREATE VIRTUAL TABLE IF NOT EXISTS entries_fts USING fts5(title, body, content='entries', content_rowid='rowid');
CREATE TRIGGER IF NOT EXISTS entries_ai AFTER INSERT ON entries BEGIN
  INSERT INTO entries_fts(rowid, title, body) VALUES (new.rowid, new.title, new.body);
END;
CREATE TRIGGER IF NOT EXISTS entries_au AFTER UPDATE ON entries BEGIN
  INSERT INTO entries_fts(entries_fts, rowid, title, body) VALUES ('delete', old.rowid, old.title, old.body);
  INSERT INTO entries_fts(rowid, title, body) VALUES (new.rowid, new.title, new.body);
END;
CREATE TRIGGER IF NOT EXISTS entries_ad AFTER DELETE ON entries BEGIN
  INSERT INTO entries_fts(entries_fts, rowid, title, body) VALUES ('delete', old.rowid, old.title, old.body);
END;
CREATE TABLE IF NOT EXISTS checks(
  id INTEGER PRIMARY KEY,
  kind TEXT NOT NULL,
  entryA TEXT NOT NULL,
  entryB TEXT NOT NULL,
  verdict TEXT,
  reasoning TEXT,
  status TEXT NOT NULL DEFAULT 'candidate',
  createdAt TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS questions(
  id INTEGER PRIMARY KEY,
  area TEXT,
  question TEXT NOT NULL,
  entryId TEXT,
  createdAt TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS seeds(
  id INTEGER PRIMARY KEY,
  app TEXT NOT NULL,
  record TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS usage(
  pass TEXT PRIMARY KEY,
  calls INTEGER NOT NULL DEFAULT 0,
  promptTokens INTEGER NOT NULL DEFAULT 0,
  completionTokens INTEGER NOT NULL DEFAULT 0
);
`;

export class Store {
  constructor(dbPath) {
    if (dbPath !== ":memory:") mkdirSync(dirname(dbPath), { recursive: true });
    this.db = new DatabaseSync(dbPath);
    this.db.exec(DDL);
    this.path = dbPath;
  }

  close() {
    this.db.close();
  }

  // ---- meta ----
  getMeta(key) {
    const row = this.db.prepare("SELECT value FROM meta WHERE key=?").get(key);
    return row ? row.value : null;
  }
  setMeta(key, value) {
    this.db
      .prepare(
        "INSERT INTO meta(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value",
      )
      .run(key, String(value));
  }

  // ---- usage accounting ----
  addUsage(pass, promptTokens, completionTokens) {
    this.db
      .prepare(
        `INSERT INTO usage(pass,calls,promptTokens,completionTokens) VALUES(?,1,?,?)
         ON CONFLICT(pass) DO UPDATE SET calls=calls+1,
           promptTokens=promptTokens+excluded.promptTokens,
           completionTokens=completionTokens+excluded.completionTokens`,
      )
      .run(pass, promptTokens, completionTokens);
  }
  usage() {
    return this.db
      .prepare("SELECT pass,calls,promptTokens,completionTokens FROM usage ORDER BY pass")
      .all();
  }
  usageTotals() {
    return (
      this.db
        .prepare(
          "SELECT COALESCE(SUM(calls),0) calls, COALESCE(SUM(promptTokens),0) promptTokens, COALESCE(SUM(completionTokens),0) completionTokens FROM usage",
        )
        .get() ?? { calls: 0, promptTokens: 0, completionTokens: 0 }
    );
  }

  // ---- sources & chunks ----
  upsertSource({ url, kind, title }) {
    this.db
      .prepare(
        "INSERT INTO sources(url,kind,title,fetchedAt) VALUES(?,?,?,?) ON CONFLICT(url) DO UPDATE SET title=excluded.title",
      )
      .run(url, kind, title ?? null, nowIso());
    return this.db.prepare("SELECT id FROM sources WHERE url=?").get(url).id;
  }
  addChunk(sourceId, { anchor, title, text }) {
    const r = this.db
      .prepare("INSERT INTO chunks(sourceId,anchor,title,text) VALUES(?,?,?,?)")
      .run(sourceId, anchor ?? null, title ?? null, text);
    return Number(r.lastInsertRowid);
  }
  chunks({ unprocessedOnly = false } = {}) {
    const sql = `
      SELECT c.id, c.sourceId, c.anchor, c.title, c.text, s.url AS sourceUrl, s.title AS sourceTitle
      FROM chunks c JOIN sources s ON s.id = c.sourceId
      ${unprocessedOnly ? "WHERE c.processed = 0" : ""}
      ORDER BY c.id`;
    return this.db.prepare(sql).all();
  }
  markChunksProcessed(ids) {
    const stmt = this.db.prepare("UPDATE chunks SET processed=1 WHERE id=?");
    for (const id of ids) stmt.run(id);
  }
  sourcesByUrlPattern(re) {
    return this.db
      .prepare("SELECT c.id, c.anchor, c.title, c.text, s.url AS sourceUrl FROM chunks c JOIN sources s ON s.id=c.sourceId ORDER BY c.id")
      .all()
      .filter((c) => re.test(c.sourceUrl));
  }

  // ---- entries ----
  insertEntry(entry, { origin = "llm", chunkId = null, status = "proposed" } = {}) {
    const id = entry.id ?? newEntryId();
    const now = nowIso();
    this.db
      .prepare(
        `INSERT INTO entries(id,status,kind,title,body,scopeKind,scopeId,scopeLabel,tags,
          sourceKind,sourceRef,changeNote,badge,citations,supersedes,confidence,question,decidedAt,
          origin,chunkId,createdAt,updatedAt)
         VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      )
      .run(
        id, status, entry.kind, entry.title, entry.body, entry.scopeKind,
        entry.scopeId ?? null, entry.scopeLabel ?? null, JSON.stringify(entry.tags ?? []),
        "external", entry.sourceRef ?? null, entry.changeNote ?? null,
        entry.badge, JSON.stringify(entry.citations ?? []),
        JSON.stringify(entry.supersedes ?? []), entry.confidence ?? null,
        entry.question ?? null, entry.decidedAt ?? null,
        origin, chunkId, now, now,
      );
    return id;
  }
  entries({ status, kind, badge } = {}) {
    const where = [];
    const args = [];
    if (status) { where.push("status=?"); args.push(status); }
    if (kind) { where.push("kind=?"); args.push(kind); }
    if (badge) { where.push("badge=?"); args.push(badge); }
    const sql = `SELECT * FROM entries ${where.length ? "WHERE " + where.join(" AND ") : ""} ORDER BY kind, createdAt`;
    return this.db.prepare(sql).all(...args).map(hydrateEntry);
  }
  entry(id) {
    const row = this.db.prepare("SELECT * FROM entries WHERE id=?").get(id);
    return row ? hydrateEntry(row) : null;
  }
  setEntryStatus(id, status, patch = {}) {
    const e = this.entry(id);
    if (!e) return false;
    const merged = { ...e, ...patch };
    this.db
      .prepare(
        `UPDATE entries SET status=?, kind=?, title=?, body=?, scopeKind=?, scopeId=?, scopeLabel=?,
          tags=?, sourceRef=?, changeNote=?, badge=?, citations=?, supersedes=?, confidence=?,
          question=?, decidedAt=?, updatedAt=? WHERE id=?`,
      )
      .run(
        status, merged.kind, merged.title, merged.body, merged.scopeKind,
        merged.scopeId ?? null, merged.scopeLabel ?? null,
        JSON.stringify(merged.tags ?? []), merged.sourceRef ?? null,
        merged.changeNote ?? null, merged.badge,
        JSON.stringify(merged.citations ?? []), JSON.stringify(merged.supersedes ?? []),
        merged.confidence ?? null, merged.question ?? null, merged.decidedAt ?? null,
        nowIso(), id,
      );
    return true;
  }
  searchEntries(query, { status = "accepted", kind, limit = 10 } = {}) {
    const fts = sanitizeMatchQuery(query);
    if (!fts) return [];
    const args = [fts, status, limit];
    let kindClause = "";
    if (kind) { kindClause = " AND e.kind=?"; args.splice(2, 0, kind); }
    const sql = `
      SELECT e.* FROM entries e
      JOIN entries_fts f ON f.rowid = e.rowid
      WHERE entries_fts MATCH ? AND e.status=?${kindClause}
      ORDER BY rank LIMIT ?`;
    return this.db.prepare(sql).all(...args).map(hydrateEntry);
  }
  entryCounts() {
    return this.db
      .prepare(
        `SELECT status, kind, badge, COUNT(*) n FROM entries GROUP BY status, kind, badge ORDER BY kind, status`,
      )
      .all();
  }

  // ---- checks ----
  addCheck({ kind, entryA, entryB }) {
    const r = this.db
      .prepare("INSERT INTO checks(kind,entryA,entryB,createdAt) VALUES(?,?,?,?)")
      .run(kind, entryA, entryB, nowIso());
    return Number(r.lastInsertRowid);
  }
  checks({ status } = {}) {
    const sql = `SELECT * FROM checks ${status ? "WHERE status=?" : ""} ORDER BY id`;
    return status ? this.db.prepare(sql).all(status) : this.db.prepare(sql).all();
  }
  setCheckVerdict(id, { verdict, reasoning, status }) {
    this.db
      .prepare("UPDATE checks SET verdict=?, reasoning=?, status=? WHERE id=?")
      .run(verdict ?? null, reasoning ?? null, status, id);
  }
  linkSupersedes(entryId, supersedesId) {
    const e = this.entry(entryId);
    if (!e) return;
    const s = new Set([...(e.supersedes ?? []), supersedesId]);
    this.db
      .prepare("UPDATE entries SET supersedes=?, updatedAt=? WHERE id=?")
      .run(JSON.stringify([...s]), nowIso(), entryId);
  }

  // ---- questions ----
  addQuestions(items) {
    const stmt = this.db
      .prepare("INSERT INTO questions(area,question,entryId,createdAt) VALUES(?,?,?,?)");
    for (const q of items) stmt.run(q.area ?? "general", q.question, q.entryId ?? null, nowIso());
  }
  questions() {
    return this.db.prepare("SELECT * FROM questions ORDER BY id").all();
  }

  // ---- seeds ----
  addSeed(app, record) {
    const r = this.db
      .prepare("INSERT INTO seeds(app,record) VALUES(?,?)")
      .run(app, JSON.stringify(record));
    return Number(r.lastInsertRowid);
  }
  seeds(app) {
    const sql = `SELECT id, app, record FROM seeds ${app ? "WHERE app=?" : ""} ORDER BY id`;
    return (app ? this.db.prepare(sql).all(app) : this.db.prepare(sql).all()).map((r) => ({
      id: r.id, app: r.app, record: JSON.parse(r.record),
    }));
  }
}

export function hydrateEntry(row) {
  return {
    ...row,
    tags: JSON.parse(row.tags ?? "[]"),
    citations: JSON.parse(row.citations ?? "[]"),
    supersedes: JSON.parse(row.supersedes ?? "[]"),
  };
}

/** FTS5 query sanitization: bare-term AND queries only. */
export function sanitizeMatchQuery(q) {
  const terms = String(q)
    .toLowerCase()
    .split(/[^\p{L}\p{N}_-]+/u)
    .filter((t) => t.length >= 2 && !["and", "or", "not", "the", "a"].includes(t))
    .slice(0, 8);
  if (!terms.length) return "";
  return terms.map((t) => `"${t.replace(/"/g, "")}"`).join(" ");
}

/** Default store location for a target directory. */
export function storePathFor(dir) {
  return join(dir, ".bottle", "bottle.sqlite");
}
