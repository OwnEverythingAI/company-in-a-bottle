// Per-app seeders: derive OwnEverything CRM / Support / Docs / Projects seed
// records from the crawled footprint (direct-inference driver).
import { LLM, fanOut } from "./llm.mjs";
import { crmSeedMessages, supportSeedMessages, projectSeedMessages } from "./prompts.mjs";
import { resolveCompany } from "./extract.mjs";
import { escapeHtml } from "./util.mjs";

export const SHAPES = {
  saas: {
    enabledApps: ["crm", "support", "documents", "memory", "projects", "agents", "automations"],
    workflowDefaults: { externalEffectApproval: "always", internalWriteApproval: "on-risk" },
    agentRoleTemplates: [
      { name: "inbound-triage", description: "Triage new support tickets against FAQ playbooks; draft replies, pause external sends for approval.", tools: ["support.ticket.*", "memory.entry.search"] },
      { name: "onboarding-guide", description: "Guide new customers through onboarding using compiled playbooks.", tools: ["crm.company.*", "memory.entry.search", "support.ticket.create"] },
    ],
  },
  agency: {
    enabledApps: ["crm", "projects", "documents", "memory", "agents"],
    workflowDefaults: { externalEffectApproval: "always", internalWriteApproval: "on-risk" },
    agentRoleTemplates: [
      { name: "client-intake", description: "Qualify inbound client enquiries and create companies/projects from playbooks.", tools: ["crm.company.*", "projects.*", "memory.entry.search"] },
    ],
  },
  dtc: {
    enabledApps: ["crm", "support", "memory", "broadcasts", "billing", "agents"],
    workflowDefaults: { externalEffectApproval: "always", internalWriteApproval: "on-risk" },
    agentRoleTemplates: [
      { name: "customer-support", description: "Answer common questions from compiled FAQ; escalate refunds and exceptions.", tools: ["support.ticket.*", "memory.entry.search"] },
    ],
  },
  marketplace: {
    enabledApps: ["crm", "support", "documents", "memory", "projects", "agents"],
    workflowDefaults: { externalEffectApproval: "always", internalWriteApproval: "on-risk" },
    agentRoleTemplates: [
      { name: "dispute-triage", description: "Triage marketplace disputes using compiled policies.", tools: ["support.ticket.*", "memory.entry.search"] },
    ],
  },
  other: {
    enabledApps: ["memory", "documents", "crm", "agents"],
    workflowDefaults: { externalEffectApproval: "always", internalWriteApproval: "on-risk" },
    agentRoleTemplates: [
      { name: "company-concierge", description: "Answer questions from compiled memory with citations.", tools: ["memory.entry.search", "memory.entry.get"] },
    ],
  },
};

export function starterPackFor(shape) {
  const base = SHAPES[shape] ?? SHAPES.other;
  return {
    format: "company-in-a-bottle/starter-pack@0.1",
    shape,
    ...base,
    note: "Generated from a public footprint. Every app is enabled for review; agents are drafted disabled and must be enabled by a human in the Approvals Inbox.",
  };
}

const CRM_PAGES = /\/(customers?|case-stud(y|ies)|integrations?|partners?|clients?)/i;
const FAQ_PAGES = /\/(faq|help|support|docs?|guides?)/i;
const PROJECT_PAGES = /\/(changelog|roadmap|careers?|jobs?|releases?)/i;
const DOC_PAGES = /\/docs?\//i;

export async function generateSeeds(llm, store, { log = () => {} } = {}) {
  const company = resolveCompany(store);
  const chunks = store.chunks();
  const statsBefore = { ...llm.stats };
  const results = { crm: 0, support: 0, docs: 0, projects: 0 };

  const run = async (app, selected, messagesFor, extractor, cap) => {
    if (!selected.length) return;
    await fanOut(
      selected.slice(0, cap),
      async (chunk) => {
        const out = await llm.chatJson(messagesFor({ company, url: chunkUrl(chunk), text: chunktText(chunk) }), { maxTokens: 2000 });
        for (const rec of extractor(out)) {
          store.addSeed(app, rec);
          results[app]++;
        }
      },
      { concurrency: 6 },
    );
  };

  await run("crm", chunks.filter((c) => CRM_PAGES.test(chunkUrl(c))), crmSeedMessages,
    (out) => (Array.isArray(out?.companies) ? out.companies : [])
      .filter((c) => c && c.name && String(c.name).length < 120)
      .map((c) => ({ name: String(c.name).trim(), domain: c.domain ?? null, note: String(c.note ?? "").slice(0, 300), sourceRef: c.sourceRef ?? null })),
    12);

  await run("support", chunks.filter((c) => FAQ_PAGES.test(chunkUrl(c))), supportSeedMessages,
    (out) => (Array.isArray(out?.faqs) ? out.faqs : [])
      .filter((f) => f && f.question && f.answer)
      .map((f) => ({ question: String(f.question).slice(0, 200), answer: String(f.answer).slice(0, 2000), sourceRef: f.sourceRef ?? null })),
    12);

  await run("projects", chunks.filter((c) => PROJECT_PAGES.test(chunkUrl(c))), projectSeedMessages,
    (out) => (Array.isArray(out?.projects) ? out.projects : [])
      .filter((p) => p && p.name)
      .map((p) => ({ name: String(p.name).slice(0, 200), description: String(p.description ?? "").slice(0, 500), tasks: Array.isArray(p.tasks) ? p.tasks.slice(0, 6).map(String) : [], sourceRef: p.sourceRef ?? null })),
    8);

  // Docs seeds are deterministic: one per ingested doc page.
  const docChunks = chunks.filter((c) => DOC_PAGES.test(chunkUrl(c)));
  const bySource = new Map();
  for (const c of docChunks) if (!bySource.has(c.sourceUrl)) bySource.set(c.sourceUrl, c.sourceTitle ?? c.title ?? c.sourceUrl);
  for (const [url, title] of bySource) {
    store.addSeed("docs", { title, url, sourceRef: url });
    results.docs++;
  }

  const d = (s) => llm.stats[s] - statsBefore[s];
  store.addUsage("seeds", d("promptTokens"), d("completionTokens"));
  log(`seeds: crm=${results.crm} support=${results.support} docs=${results.docs} projects=${results.projects}`);
  return results;
}

function chunkUrl(c) { return c.sourceUrl ?? ""; }
function chunktText(c) { return c.text ?? ""; }

export { escapeHtml };
