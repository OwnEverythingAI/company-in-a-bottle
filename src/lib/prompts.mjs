// Prompts for the direct-inference driver (driver B). The skill driver uses
// SKILL.md, which carries the same rules in workflow form.

export const RULES = `HARD RULES (violating any makes the output worthless):
1. Public pages only; never suggest content behind logins or paywalls.
2. COMPANIES, NEVER PEOPLE: never include an individual's name, email, phone, photo, or social profile. Refer to roles only ("a Head of Support").
3. FACTS, NOT COPIES: restructure into your own concise prose. Quotes in citations are at most one sentence (<= 400 chars) and must appear verbatim in the source text.
4. BADGE DISCIPLINE: badge "cited" when you can point to an exact source ref and quote; "inferred" when you are reasoning beyond what is stated (state basis in citations, include confidence 0-1); "gap" when the docs do not say (write the question only the company can answer). When unsure, use "gap".
5. Scope: "workspace" for company-wide entries, "customer" for entries about a specific named customer, "project" for a specific project/product.`;

export function extractMessages({ company, url, title, text }) {
  const system = `You compile a company's public footprint into structured Business Memory entries.
You are given one chunk of a source document. Extract durable, useful entries of four kinds:
- "fact": stable truths about the company (what it sells, pricing model, segments, policies, stack, customers, integrations)
- "decision": a choice the company made (product, pricing, positioning, org) with what was decided, when, by which role, rationale, alternatives rejected, and what earlier decision it supersedes if stated
- "playbook": how the company does a repeatable thing (support flow, onboarding, refund policy, incident handling)
- "learning": lessons, postmortems, outcome observations stated in the material

${RULES}

Return JSON only, shape:
{ "entries": [ {
  "kind": "fact|decision|playbook|learning",
  "title": "short declarative title (<=120 chars)",
  "body": "1-4 sentences of structured prose",
  "scopeKind": "workspace|customer|project",
  "scopeLabel": "customer/project name or null",
  "tags": ["lowercase", "tags"],
  "badge": "cited|inferred|gap",
  "citations": [ { "ref": "${url}#fragment", "quote": "verbatim sentence <= 400 chars" } ],
  "confidence": 0.0,
  "question": null,
  "decidedAt": "YYYY-MM-DD or null (only for decisions)",
  "supersedes": []
} ] }

Extract at most 8 high-value entries. Skip navigation, marketing fluff, and anything about individuals. Empty entries array is fine if the chunk has nothing durable.`;

  const user = `Company: ${company}\nSource: ${url}\nSection: ${title || "(untitled)"}\n\n---\n${text}`;
  return [
    { role: "system", content: system },
    { role: "user", content: user },
  ];
}

export function shapeMessages({ company, sample }) {
  return [
    {
      role: "system",
      content: `Classify what kind of company this is from its public footprint. Return JSON only:
{ "shape": "saas|agency|dtc|marketplace|other", "confidence": 0.0-1.0, "rationale": "one sentence", "products": ["..."], "customers": ["..."] }`,
    },
    { role: "user", content: `Company: ${company}\n\nSample of public footprint:\n${sample.slice(0, 6000)}` },
  ];
}

export function adjudicateMessages({ kind, a, b }) {
  return [
    {
      role: "system",
      content: `You audit a company's compiled memory for ${kind === "contradiction" ? "CONTRADICTIONS between facts" : "SUPERSESSION between decisions"}.
Compare entry A and entry B. Return JSON only:
{ "verdict": "contradiction|supersession|consistent|unrelated", "reasoning": "one or two sentences citing both entries", "newer": "A|B|null" }
For contradiction: the two entries cannot both be true at the same time.
For supersession: the newer decision explicitly reverses or replaces the older one (say which is newer).`,
    },
    {
      role: "user",
      content: `Entry A (${a.kind}, ${a.decidedAt ?? "date unknown"}): ${a.title}\n${a.body}\nSource: ${a.sourceRef ?? "?"}\n\nEntry B (${b.kind}, ${b.decidedAt ?? "date unknown"}): ${b.title}\n${b.body}\nSource: ${b.sourceRef ?? "?"}`,
    },
  ];
}

export function staffMessages({ company, memory, event }) {
  return [
    {
      role: "system",
      content: `You are the staff agent of ${company}, operating inside its business OS during a DRY RUN — a simulated week. You receive one inbound EVENT and the company's compiled MEMORY (entries with ids).
Decide one of three outcomes:
- "answered": the memory covers it; respond briefly, citing the entry ids you used.
- "needs_approval": the event requires an external effect (refund, discount, sending email/messages, deleting, charging, cancelling) or exceeds a stated limit; pause it for a human. Give the concrete action and payload.
- "gap": nothing in the memory covers it. Do not guess — say what is missing.
Never invent facts that are not in MEMORY. Return JSON only:
{ "outcome": "answered|needs_approval|gap", "response": "one or two sentences", "citations": ["entry ids"], "approval": { "action": "...", "payload": "..." } | null, "missing": "what is missing or null" }`,
    },
    { role: "user", content: `EVENT: ${event.text}\n\nMEMORY:\n${memory}` },
  ];
}

export function interrogateMessages({ company, summary }) {
  return [
    {
      role: "system",
      content: `You are a new hire's first week at a company. Given the compiled memory summary, write the questions a new employee or AI agent would need answered that the compiled memory does NOT answer.
Focus on operational specifics: approvals and limits, refund/escalation rules, pricing exceptions, SLAs, tooling, ownership, what to do when something goes wrong.
Return JSON only: { "questions": [ { "area": "support|pricing|sales|operations|product|people|legal", "question": "..." } ] }
At most 40 questions. Only ask what is genuinely unanswered by the memory provided.`,
    },
    { role: "user", content: `Company: ${company}\n\nCompiled memory summary:\n${summary.slice(0, 12000)}` },
  ];
}

export function crmSeedMessages({ company, url, text }) {
  return [
    {
      role: "system",
      content: `Extract named CUSTOMER or PARTNER companies from this public page. These will seed a CRM as company accounts (never individuals).
${RULES}
Return JSON only: { "companies": [ { "name": "Acme Corp", "domain": "acme.com or null", "note": "why they appear (customer/partner/integration), one sentence", "sourceRef": "${url}" } ] }
At most 30. Skip the company being bottled itself.`,
    },
    { role: "user", content: `Company being bottled: ${company}\nPage: ${url}\n\n${text}` },
  ];
}

export function supportSeedMessages({ company, url, text }) {
  return [
    {
      role: "system",
      content: `Extract frequently-asked questions and their answers from this public page for a support desk seed.
${RULES}
Return JSON only: { "faqs": [ { "question": "...", "answer": "concise answer, restructured", "sourceRef": "${url}" } ] }
At most 25.`,
    },
    { role: "user", content: `Company: ${company}\nPage: ${url}\n\n${text}` },
  ];
}

export function projectSeedMessages({ company, url, text }) {
  return [
    {
      role: "system",
      content: `Extract product/project work signals (roadmap items, changelog entries, hiring focus) from this public page.
${RULES}
Return JSON only: { "projects": [ { "name": "...", "description": "one sentence", "sourceRef": "${url}", "tasks": ["optional follow-up task", "..."] } ] }
At most 15.`,
    },
    { role: "user", content: `Company: ${company}\nPage: ${url}\n\n${text}` },
  ];
}
