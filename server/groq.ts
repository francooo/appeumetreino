const apiKey = process.env.GROQ_API_KEY;
const model = process.env.GROQ_MODEL || "qwen/qwen3.8-27b";
// Modelo de visão reserva, com cota própria. Vazio = sem reserva (hoje a conta só tem um modelo com visão).
const fallbackModel = process.env.GROQ_MODEL_FALLBACK || "";

export const isGroqConfigured = Boolean(apiKey);

/** A Groq recusou por limite de uso (429). retryAfter = segundos sugeridos para tentar de novo. */
export class GroqRateLimitError extends Error {
  constructor(public retryAfter: number) {
    super(`Groq API 429: limite atingido, tentar em ${retryAfter}s`);
  }
}

// "retry-after" vem em segundos; "x-ratelimit-reset-tokens" em formatos como "7.66s" ou "1m26.4s"
function waitSeconds(headers: Headers): number {
  const ra = Number(headers.get("retry-after"));
  if (isFinite(ra) && ra > 0) return Math.ceil(ra);
  const reset = headers.get("x-ratelimit-reset-tokens") || "";
  const m = reset.match(/(?:(\d+)m)?(?:([\d.]+)s)?/);
  const secs = (Number(m?.[1]) || 0) * 60 + (Number(m?.[2]) || 0);
  return secs > 0 ? Math.ceil(secs) : 20;
}

async function call(useModel: string, base64Jpeg: string, prompt: string, maxTokens: number): Promise<string> {
  const res = await fetch("https://api.groq.com/openai/v1/chat/completions", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model: useModel,
      temperature: 0.2,
      // A cota gratuita conta entrada (inclusive a imagem) + saída por minuto: pedir só o necessário
      max_tokens: maxTokens,
      reasoning_effort: "none",
      messages: [
        {
          role: "user",
          content: [
            { type: "text", text: prompt },
            { type: "image_url", image_url: { url: `data:image/jpeg;base64,${base64Jpeg}` } },
          ],
        },
      ],
    }),
  });

  if (res.status === 429) throw new GroqRateLimitError(waitSeconds(res.headers));
  if (!res.ok) {
    throw new Error(`Groq API ${res.status}: ${await res.text()}`);
  }

  const data = await res.json();
  return data.choices?.[0]?.message?.content ?? "";
}

export async function identifyImage(base64Jpeg: string, prompt: string, maxTokens = 1000): Promise<string> {
  try {
    return await call(model, base64Jpeg, prompt, maxTokens);
  } catch (e) {
    if (e instanceof GroqRateLimitError && fallbackModel && fallbackModel !== model) {
      return await call(fallbackModel, base64Jpeg, prompt, maxTokens);
    }
    throw e;
  }
}

// ---------- texto (assistente de nutrição) ----------
export interface ChatMessage {
  role: "system" | "user" | "assistant";
  content: string;
}

async function callText(useModel: string, messages: ChatMessage[], maxTokens: number): Promise<string> {
  const res = await fetch("https://api.groq.com/openai/v1/chat/completions", {
    method: "POST",
    headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      model: useModel,
      temperature: 0.4,
      max_tokens: maxTokens,
      reasoning_effort: "none",
      response_format: { type: "json_object" },
      messages,
    }),
  });
  if (res.status === 429) throw new GroqRateLimitError(waitSeconds(res.headers));
  if (!res.ok) throw new Error(`Groq API ${res.status}: ${await res.text()}`);
  const data = await res.json();
  return data.choices?.[0]?.message?.content ?? "";
}

/** Conversa só com texto; a resposta precisa ser um objeto JSON. Devolve o objeto (ou null se não vier JSON). */
export async function chatJson<T = Record<string, unknown>>(messages: ChatMessage[], maxTokens = 700): Promise<T | null> {
  if (!apiKey) return null;
  let text: string;
  try {
    text = await callText(model, messages, maxTokens);
  } catch (e) {
    if (e instanceof GroqRateLimitError && fallbackModel && fallbackModel !== model) {
      text = await callText(fallbackModel, messages, maxTokens);
    } else {
      throw e;
    }
  }
  const m = text.match(/\{[\s\S]*\}/);
  if (!m) return null;
  try {
    return JSON.parse(m[0]) as T;
  } catch {
    return null;
  }
}
