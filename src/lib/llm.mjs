// OpenAI-compatible chat client + parallel fan-out. Zero dependencies.
// Works with Fireworks (default), any OpenAI-compatible server, or self-hosted.
import { sleep } from "./util.mjs";

export const DEFAULT_ENDPOINT = "https://api.fireworks.ai/inference/v1";
export const DEFAULT_MODEL = "accounts/fireworks/models/deepseek-v4-1-flash";

export class LLM {
  constructor({ endpoint, apiKey, model } = {}) {
    this.endpoint = (endpoint || process.env.BOTTLE_ENDPOINT || DEFAULT_ENDPOINT).replace(/\/+$/, "");
    this.apiKey = apiKey || process.env.BOTTLE_API_KEY || process.env.FIREWORKS_API_KEY || "";
    this.model = model || process.env.BOTTLE_MODEL || DEFAULT_MODEL;
    this.stats = { calls: 0, promptTokens: 0, completionTokens: 0, errors: 0 };
  }

  available() {
    if (process.env.BOTTLE_ENDPOINT) return true; // self-hosted endpoints may not need a key
    return Boolean(this.apiKey);
  }

  async chat(messages, { json = true, temperature = 0.2, maxTokens = 2048 } = {}) {
    const body = {
      model: this.model,
      messages,
      temperature,
      max_tokens: maxTokens,
      ...(json ? { response_format: { type: "json_object" } } : {}),
    };
    let lastErr;
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        const res = await fetch(`${this.endpoint}/chat/completions`, {
          method: "POST",
          headers: {
            "content-type": "application/json",
            ...(this.apiKey ? { authorization: `Bearer ${this.apiKey}` } : {}),
          },
          body: JSON.stringify(body),
        });
        if (res.status === 429 || res.status >= 500) {
          lastErr = new Error(`HTTP ${res.status}`);
          await sleep(1000 * 2 ** attempt);
          continue;
        }
        if (!res.ok) {
          const text = await res.text().catch(() => "");
          throw new Error(`LLM request failed: HTTP ${res.status} ${text.slice(0, 300)}`);
        }
        const data = await res.json();
        const usage = data.usage ?? {};
        this.stats.calls++;
        this.stats.promptTokens += usage.prompt_tokens ?? 0;
        this.stats.completionTokens += usage.completion_tokens ?? 0;
        const content = data.choices?.[0]?.message?.content ?? "";
        return { content, usage };
      } catch (err) {
        lastErr = err;
        if (attempt < 2) await sleep(500 * 2 ** attempt);
      }
    }
    this.stats.errors++;
    throw lastErr ?? new Error("LLM request failed");
  }

  async chatJson(messages, opts = {}) {
    const { content } = await this.chat(messages, opts);
    return parseJsonLoose(content);
  }
}

/** Models sometimes wrap JSON in prose or fences despite json_object. Be forgiving. */
export function parseJsonLoose(text) {
  const s = String(text ?? "").trim();
  try {
    return JSON.parse(s);
  } catch {
    /* fall through */
  }
  const fenced = s.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenced) {
    try {
      return JSON.parse(fenced[1]);
    } catch {
      /* fall through */
    }
  }
  const first = s.search(/[[{]/);
  if (first >= 0) {
    const opener = s[first];
    const closer = opener === "{" ? "}" : "]";
    const last = s.lastIndexOf(closer);
    if (last > first) {
      try {
        return JSON.parse(s.slice(first, last + 1));
      } catch {
        /* fall through */
      }
    }
  }
  throw new Error(`Could not parse JSON from model output: ${s.slice(0, 200)}`);
}

/** Run an async worker over items with bounded concurrency. Never rejects. */
export async function fanOut(items, worker, { concurrency = 8, onProgress } = {}) {
  const results = new Array(items.length);
  const errors = [];
  let next = 0;
  let done = 0;
  async function run() {
    while (true) {
      const i = next++;
      if (i >= items.length) return;
      try {
        results[i] = { ok: true, value: await worker(items[i], i) };
      } catch (err) {
        results[i] = { ok: false, error: String(err?.message ?? err) };
        errors.push({ index: i, error: String(err?.message ?? err) });
      }
      done++;
      if (onProgress) onProgress(done, items.length);
    }
  }
  await Promise.all(Array.from({ length: Math.min(concurrency, items.length || 1) }, run));
  return { results, errors };
}
