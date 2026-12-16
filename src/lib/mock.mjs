#!/usr/bin/env node
// A deterministic OpenAI-compatible mock model server for tests and offline demos
// (used by `bottle demo` and the test suite; never used for real compiles).
// It "extracts" from the fixture's structural conventions (## Decision:, Q:/A:,
// Customer:) so the full pipeline can run end-to-end with no API key.
import { createServer } from "node:http";

const usage = (user) => ({
  prompt_tokens: Math.ceil(String(user ?? "").length / 4),
  completion_tokens: 100,
});

function respond(res, obj) {
  const body = JSON.stringify(obj);
  res.writeHead(200, { "content-type": "application/json" });
  res.end(body);
}

function chat(content, user) {
  return {
    choices: [{ message: { role: "assistant", content } }],
    usage: usage(user),
  };
}

function extractEntries(userText) {
  const entries = [];
  const ref = (userText.match(/^Source: (\S+)/m) ?? [])[1] ?? "file://source";
  const lines = userText.split("\n");

  // Decisions: "## Decision: Title (YYYY-MM)" heading (in text or as Section:)
  const section = (userText.match(/^Section: (.+)$/m) ?? [])[1] ?? "";
  const decisionRe = /^(?:## )?Decision: (.+?) \((\d{4}-\d{2})\)$/;
  const headingLines = lines.map((l, idx) => ({ line: l, idx }));
  if (decisionRe.test(section) && !headingLines.some((h) => decisionRe.test(h.line))) {
    headingLines.unshift({ line: section, idx: -1 });
  }
  for (const { line, idx } of headingLines) {
    const m = line.match(decisionRe);
    if (!m) continue;
    const body = (idx >= 0 ? lines.slice(idx + 1) : lines)
      .filter((l) => l.trim() && !l.startsWith("#") && !/^---/.test(l.trim()) && !/^Section:|^Source:|^Company:/.test(l))
      .slice(0, 3)
      .join(" ")
      .slice(0, 300);
    entries.push({
      kind: "decision",
      title: m[1],
      body: body || `Acme Grid decided ${m[1].toLowerCase()}.`,
      scopeKind: "workspace",
      tags: ["decision"],
      badge: "cited",
      citations: [{ ref, quote: (body || m[1]).split(/(?<=\.)\s/)[0].slice(0, 400) }],
      decidedAt: `${m[2]}-01`,
      supersedes: [],
    });
  }

  // Facts: paragraphs asserting things
  const factPatterns = [
    [/free tier includes ([\d,]+) compute-credits per month/i, (mm) => `The free tier includes ${mm[1]} compute-credits per month.`],
    [/paid plans start at ([^.\n]+)/i, (mm) => `Paid plans start at ${mm[1]}.`],
    [/founded in (\d{4})/i, (mm) => `Acme Grid was founded in ${mm[1]}.`],
    [/annual billing at a (\d+) percent discount/i, (mm) => `Annual billing carries a ${mm[1]} percent discount.`],
    [/three tiers: ([^.\n]+)/i, (mm) => `Acme Grid pricing has three tiers: ${mm[1]}.`],
    [/headquartered in ([^.\n]+)/i, (mm) => `Acme Grid is headquartered in ${mm[1]}.`],
  ];
  for (const [re, fn] of factPatterns) {
    const m = userText.match(re);
    if (m) {
      const body = fn(m);
      entries.push({
        kind: "fact",
        title: body.replace(/\.$/, "").slice(0, 120),
        body,
        scopeKind: "workspace",
        tags: ["pricing", "company"],
        badge: "cited",
        citations: [{ ref, quote: body.slice(0, 400) }],
        supersedes: [],
      });
    }
  }

  // Gaps: TBD markers
  if (/TBD/i.test(userText)) {
    entries.push({
      kind: "fact",
      title: "Team plan SLA credit percentage is unpublished",
      body: "The exact SLA credit percentage for Team plan outages has not been published.",
      scopeKind: "workspace",
      tags: ["sla"],
      badge: "gap",
      citations: [{ ref, quote: "TBD: the exact SLA credit percentage" }],
      question: "What is the SLA credit percentage for Team plan outages?",
      supersedes: [],
    });
  }

  return { entries: entries.slice(0, 8) };
}

function decide(system, userText) {
  if (/Classify what kind of company/i.test(system)) {
    return {
      shape: "saas",
      confidence: 0.9,
      rationale: "B2B orchestration software with tiered pricing",
      products: ["grid orchestration"],
      customers: ["manufacturers"],
    };
  }
  if (/You are given one chunk of a source document/i.test(system)) {
    return extractEntries(userText);
  }
  if (/audit a company's compiled memory/i.test(system)) {
    const kind = /CONTRADICTIONS/i.test(system) ? "contradiction" : "supersession";
    return { verdict: kind, reasoning: "Test fixture pair is a known conflict.", newer: "B" };
  }
  if (/questions a new employee/i.test(system)) {
    return {
      questions: [
        { area: "support", question: "What is the escalation path for a Sev-1 incident?" },
        { area: "pricing", question: "Can Enterprise discounts exceed 15 percent?" },
        { area: "operations", question: "Who owns the EU dedicated region capacity planning?" },
      ],
    };
  }
  if (/named CUSTOMER or PARTNER/i.test(system)) {
    const companies = [];
    const re = /^Customer: (.+?) \(([\w.-]+)\) — (.+)$/gm;
    let m;
    while ((m = re.exec(userText))) {
      companies.push({ name: m[1], domain: m[2], note: m[3].slice(0, 300), sourceRef: (userText.match(/^Page: (\S+)/m) ?? [])[1] ?? null });
    }
    return { companies };
  }
  if (/frequently-asked questions/i.test(system)) {
    const faqs = [];
    const re = /Q: (.+?)[\n ]+A: (.+)/g;
    let m;
    while ((m = re.exec(userText))) {
      faqs.push({ question: m[1], answer: m[2].slice(0, 2000), sourceRef: (userText.match(/^Page: (\S+)/m) ?? [])[1] ?? null });
    }
    return { faqs };
  }
  if (/product\/project work signals/i.test(system)) {
    const projects = [];
    const re = /^## (Roadmap: .+)$/gm;
    let m;
    while ((m = re.exec(userText))) {
      projects.push({ name: m[1].replace("Roadmap: ", ""), description: "Roadmap item from the public changelog.", tasks: [], sourceRef: (userText.match(/^Page: (\S+)/m) ?? [])[1] ?? null });
    }
    if (/Hiring:/i.test(userText)) {
      projects.push({ name: "Hiring: solutions engineers & support lead", description: "Open roles from the changelog.", tasks: [], sourceRef: null });
    }
    return { projects };
  }
  if (/You are the staff agent/i.test(system)) {
    return staffDecision(userText);
  }
  return { entries: [] };
}

function staffDecision(userText) {
  const event = (userText.match(/^EVENT: ([\s\S]*?)\n\nMEMORY:/m) ?? [])[1] ?? userText.slice(0, 200);
  const memory = userText.split("\n\nMEMORY:")[1] ?? "";
  const firstId = (memory.match(/\[([a-z0-9_]+)\]/i) ?? [])[1] ?? null;
  const lower = event.toLowerCase();
  const external = /(refund|discount|send .*email|confirmation email|delete|charge|cancel)/.test(lower);
  if (external) {
    const action = lower.includes("refund") ? "billing.refund.create" : lower.includes("discount") ? "crm.deal.discount" : lower.includes("email") ? "inbox.reply.send" : "records.update";
    return {
      outcome: "needs_approval",
      response: "This is an external-effect action, so I paused it for a human decision instead of executing it.",
      citations: [],
      approval: { action, payload: event.slice(0, 200) },
      missing: null,
    };
  }
  const faqish = /(how do i|what is|reset my api key|refund policy|support work|sla)/.test(lower);
  if (faqish && firstId) {
    return {
      outcome: "answered",
      response: "Answered from compiled memory (cited).",
      citations: [firstId],
      approval: null,
      missing: null,
    };
  }
  return {
    outcome: "gap",
    response: "No playbook or fact covers this. I would have to guess, so I stopped.",
    citations: [],
    approval: null,
    missing: event.slice(0, 160),
  };
}

export function startMockLLM({ port = 0 } = {}) {
  const server = createServer((req, res) => {
    if (!req.url.includes("/chat/completions")) {
      res.writeHead(404);
      res.end();
      return;
    }
    let body = "";
    req.on("data", (c) => (body += c));
    req.on("end", () => {
      try {
        const payload = JSON.parse(body);
        const messages = payload.messages ?? [];
        const system = messages.find((m) => m.role === "system")?.content ?? "";
        const user = messages.find((m) => m.role === "user")?.content ?? "";
        respond(res, chat(JSON.stringify(decide(system, user)), user));
      } catch (err) {
        res.writeHead(500);
        res.end(String(err));
      }
    });
  });
  return new Promise((resolve) => {
    server.listen(port, "127.0.0.1", () => resolve(server));
  });
}

if (process.argv[1]?.endsWith("mock.mjs")) {
  const port = Number(process.argv[2] ?? 0);
  startMockLLM({ port }).then((s) => {
    process.stderr.write(`mock llm on http://127.0.0.1:${s.address().port}/v1\n`);
  });
}
