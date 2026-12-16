// pour: import accepted entries (and CRM seeds, best-effort) into an
// OwnEverything workspace via its MCP HTTP transport (POST /api/mcp).
import { sleep } from "./util.mjs";
import { toOwnEverythingCreate } from "./schema.mjs";

/**
 * Stateless JSON-RPC client for OwnEverything's MCP HTTP transport.
 * Handles both stateless (2026-07-28) and session-ful (2025) responses.
 */
export class McpHttpClient {
  constructor({ url, token, fetchImpl = fetch, log = () => {} } = {}) {
    this.url = url;
    this.token = token;
    this.fetchImpl = fetchImpl;
    this.log = log;
    this.sessionId = null;
    this.nextId = 1;
    this.serverInfo = null;
    this.availableTools = null;
  }

  async rpc(method, params) {
    const body = { jsonrpc: "2.0", id: this.nextId++, method, ...(params ? { params } : {}) };
    const headers = {
      "content-type": "application/json",
      accept: "application/json, text/event-stream",
    };
    if (this.token) headers.authorization = `Bearer ${this.token}`;
    if (this.sessionId) headers["mcp-session-id"] = this.sessionId;
    const res = await this.fetchImpl(this.url, { method: "POST", headers, body: JSON.stringify(body) });
    const sid = res.headers.get("mcp-session-id");
    if (sid) this.sessionId = sid;
    if (!res.ok) {
      const text = await res.text().catch(() => "");
      throw new Error(`MCP HTTP ${res.status} from ${this.url}: ${text.slice(0, 300)}`);
    }
    const type = res.headers.get("content-type") || "";
    let json;
    if (type.includes("text/event-stream")) {
      const text = await res.text();
      const dataLine = text.split("\n").find((l) => l.startsWith("data:"));
      json = dataLine ? JSON.parse(dataLine.slice(5).trim()) : null;
    } else {
      json = await res.json();
    }
    if (!json) throw new Error("Empty MCP response");
    if (json.error) throw new Error(`MCP error ${json.error.code}: ${json.error.message}`);
    return json.result;
  }

  async initialize() {
    const result = await this.rpc("initialize", {
      protocolVersion: "2025-06-18",
      capabilities: {},
      clientInfo: { name: "company-in-a-bottle", version: "0.1.0" },
    });
    this.serverInfo = result?.serverInfo ?? null;
    this.log(`connected: ${this.serverInfo?.name ?? "owneverything"} ${this.serverInfo?.version ?? ""}`.trim());
    await this.rpc("notifications/initialized").catch(() => {});
    return result;
  }

  async listTools() {
    const result = await this.rpc("tools/list");
    this.availableTools = (result?.tools ?? []).map((t) => t.name);
    return this.availableTools;
  }

  async callTool(name, args) {
    return this.rpc("tools/call", { name, arguments: args });
  }
}

export function pourPlan(store) {
  const accepted = store.entries({ status: "accepted" });
  const crmSeeds = store.seeds("crm");
  return {
    memoryEntries: accepted.map((e) => ({
      action: "memory.entry.create",
      args: toOwnEverythingCreate(e),
      badge: e.badge,
      title: e.title,
    })),
    crmCompanies: crmSeeds.map((s) => ({
      action: "crm.company.create",
      args: { name: s.record.name, domain: s.record.domain ?? undefined, onDuplicate: "reject" },
      sourceRef: s.record.sourceRef ?? null,
    })),
  };
}

export async function pour(store, { url, token, dryRun = false, log = () => {}, fetchImpl = fetch } = {}) {
  const plan = pourPlan(store);
  if (dryRun) {
    log(`dry run: ${plan.memoryEntries.length} memory.entry.create, ${plan.crmCompanies.length} crm.company.create — no requests sent`);
    return { poured: 0, pendingApproval: 0, failed: 0, dryRun: true, plan };
  }
  if (!url) throw new Error("No OwnEverything MCP URL given (use --url https://host/api/mcp)");
  const client = new McpHttpClient({ url, token, fetchImpl, log });
  await client.initialize();

  const tools = await client.listTools();
  const summary = { poured: 0, pendingApproval: 0, failed: 0, dryRun: false, plan: null };

  for (const item of plan.memoryEntries) {
    if (tools.length && !tools.includes(item.action)) {
      log(`skip "${item.title}": tool ${item.action} not available to this credential`);
      summary.failed++;
      continue;
    }
    try {
      const result = await client.callTool(item.action, item.args);
      const content = result?.structuredContent ?? {};
      if (content.status === "pending_approval") {
        summary.pendingApproval++;
        log(`queued for approval: "${item.title}" (approval ${content.approvalId ?? "?"})`);
      } else {
        summary.poured++;
      }
      await sleep(50);
    } catch (err) {
      summary.failed++;
      log(`failed "${item.title}": ${String(err?.message ?? err).slice(0, 160)}`);
    }
  }

  let crmPoured = 0;
  for (const item of plan.crmCompanies) {
    if (tools.length && !tools.includes(item.action)) continue;
    try {
      await client.callTool(item.action, item.args);
      crmPoured++;
    } catch (err) {
      log(`crm seed skipped "${item.args.name}": ${String(err?.message ?? err).slice(0, 120)}`);
    }
  }
  summary.crmPoured = crmPoured;
  return summary;
}
