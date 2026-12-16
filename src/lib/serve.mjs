// stdio MCP server exposing the compiled bottle to any MCP client.
// Minimal JSON-RPC 2.0 over newline-delimited stdio (MCP 2025-06-18 shape).
import { Store } from "./store.mjs";

const PROTOCOL_VERSION = "2025-06-18";

export function toolDefs() {
  return [
    {
      name: "memory.search",
      description: "Full-text search across the compiled company memory (accepted entries).",
      inputSchema: {
        type: "object",
        properties: {
          query: { type: "string", description: "Search terms" },
          kind: { type: "string", enum: ["fact", "decision", "playbook", "learning"] },
          limit: { type: "integer", minimum: 1, maximum: 50, default: 10 },
        },
        required: ["query"],
      },
    },
    {
      name: "memory.get",
      description: "Get one memory entry by id, with citations and supersedes links.",
      inputSchema: {
        type: "object",
        properties: { id: { type: "string" } },
        required: ["id"],
      },
    },
    {
      name: "memory.timeline",
      description: "Decision timeline: every extracted decision in chronological order with supersession links.",
      inputSchema: { type: "object", properties: {} },
    },
    {
      name: "memory.contradictions",
      description: "Confirmed contradictions and supersessions found in the compiled memory.",
      inputSchema: { type: "object", properties: {} },
    },
  ];
}

export function callTool(store, name, args) {
  switch (name) {
    case "memory.search": {
      const rows = store.searchEntries(String(args?.query ?? ""), {
        kind: args?.kind,
        limit: Number(args?.limit ?? 10),
      });
      return {
        count: rows.length,
        entries: rows.map(publicEntry),
      };
    }
    case "memory.get": {
      const e = store.entry(String(args?.id ?? ""));
      if (!e) throw new Error(`No entry with id ${args?.id}`);
      return { entry: publicEntry(e) };
    }
    case "memory.timeline": {
      const decisions = store
        .entries({ status: "accepted" })
        .filter((e) => e.kind === "decision")
        .sort((a, b) => String(a.decidedAt ?? "").localeCompare(String(b.decidedAt ?? "")));
      return { timeline: decisions.map(publicEntry) };
    }
    case "memory.contradictions": {
      const checks = store.checks({ status: "confirmed" });
      return {
        conflicts: checks.map((c) => ({
          kind: c.kind,
          verdict: c.verdict,
          reasoning: c.reasoning,
          a: store.entry(c.entryA)?.title ?? c.entryA,
          b: store.entry(c.entryB)?.title ?? c.entryB,
        })),
        openQuestions: store.questions().map((q) => ({ area: q.area, question: q.question })),
      };
    }
    default:
      throw new Error(`Unknown tool: ${name}`);
  }
}

function publicEntry(e) {
  return {
    id: e.id,
    kind: e.kind,
    title: e.title,
    body: e.body,
    badge: e.badge,
    scope: e.scopeKind + (e.scopeLabel ? `:${e.scopeLabel}` : ""),
    tags: e.tags,
    citations: e.citations,
    supersedes: e.supersedes,
    decidedAt: e.decidedAt ?? null,
    confidence: e.confidence ?? null,
  };
}

/** Serve MCP over stdio. Call from a thin CLI entry; never logs to stdout. */
export function serveStdio(store) {
  const send = (msg) => process.stdout.write(JSON.stringify(msg) + "\n");
  let buffer = "";
  process.stdin.setEncoding("utf8");
  process.stdin.on("data", (chunk) => {
    buffer += chunk;
    let idx;
    while ((idx = buffer.indexOf("\n")) >= 0) {
      const line = buffer.slice(0, idx).trim();
      buffer = buffer.slice(idx + 1);
      if (!line) continue;
      let req;
      try {
        req = JSON.parse(line);
      } catch {
        continue;
      }
      handleRequest(req, send, store).catch((err) => {
        if (req.id != null) {
          send({ jsonrpc: "2.0", id: req.id, error: { code: -32603, message: String(err?.message ?? err) } });
        }
      });
    }
  });
}

async function handleRequest(req, send, store) {
  const { id, method, params } = req;
  if (method === "initialize") {
    send({
      jsonrpc: "2.0",
      id,
      result: {
        protocolVersion: PROTOCOL_VERSION,
        capabilities: { tools: {} },
        serverInfo: { name: "company-in-a-bottle", version: "0.1.0" },
      },
    });
    return;
  }
  if (method === "notifications/initialized" || method === "ping") {
    if (method === "ping" && id != null) send({ jsonrpc: "2.0", id, result: {} });
    return;
  }
  if (method === "tools/list") {
    send({ jsonrpc: "2.0", id, result: { tools: toolDefs() } });
    return;
  }
  if (method === "tools/call") {
    let result;
    try {
      const data = callTool(store, params?.name, params?.arguments ?? {});
      result = {
        content: [{ type: "text", text: JSON.stringify(data) }],
        structuredContent: data,
        isError: false,
      };
    } catch (err) {
      result = {
        content: [{ type: "text", text: String(err?.message ?? err) }],
        isError: true,
      };
    }
    send({ jsonrpc: "2.0", id, result });
    return;
  }
  if (id != null) {
    send({ jsonrpc: "2.0", id, error: { code: -32601, message: `Method not found: ${method}` } });
  }
}

export function openStoreForServe(dbPath) {
  return new Store(dbPath);
}
