// Interrogate: the 40 questions your docs don't answer + a coverage score.
import { interrogateMessages } from "./prompts.mjs";
import { summaryForPrompt, resolveCompany } from "./extract.mjs";

export async function interrogate(llm, store, { log = () => {} } = {}) {
  const company = resolveCompany(store);
  const summary = summaryForPrompt(store);
  const statsBefore = { ...llm.stats };
  const out = await llm.chatJson(interrogateMessages({ company, summary }), { maxTokens: 3000 });
  const questions = (Array.isArray(out?.questions) ? out.questions : [])
    .filter((q) => q && typeof q.question === "string" && q.question.trim())
    .slice(0, 40)
    .map((q) => ({ area: String(q.area ?? "general").toLowerCase(), question: q.question.trim() }));
  store.addQuestions(questions);
  const d = (s) => llm.stats[s] - statsBefore[s];
  store.addUsage("interrogate", d("promptTokens"), d("completionTokens"));
  const coverage = coverageScore(store);
  store.setMeta("coverage", coverage.percent);
  log(`coverage: ${coverage.percent}% (${coverage.answered} cited entries vs ${coverage.open} open questions)`);
  return { questions, coverage };
}

export function coverageScore(store) {
  const cited = store.entries({ status: "accepted" }).filter((e) => e.badge === "cited").length;
  const open = store.questions().length;
  const total = cited + open;
  const percent = total === 0 ? 0 : Math.round((cited / total) * 100);
  return { cited, answered: cited, open, percent };
}

export function questionList(store) {
  return store.questions().map((q) => ({ area: q.area, question: q.question }));
}
