// One way to ask a language model for JSON. Every reply is checked with zod before anyone sees it.
import { GoogleAuth, JWT } from "google-auth-library";
import { z } from "zod";

export type Model = {
  provider: "gemini" | "sarvam";
  id: string;
  /** Gemini only. "global" or a region such as "asia-south1". */
  location?: string;
  /** Gemini: MINIMAL, LOW... Sarvam: none, low... Left out means the model's own default. */
  thinking?: string;
};

const SARVAM: Model = { provider: "sarvam", id: "deepseekv4.1-flash-1017-interactive", thinking: "none" };
const GEMINI: Model = { provider: "gemini", id: "gemini-3.5-flash", location: "asia-south1", thinking: "MINIMAL" };

/**
 * First choice, then the fallback, for words and photos alike. LLM_ROUTE=gemini swaps them.
 * Two companies, so one outage can't stop both. The numbers behind the order are in evals/RESULTS.md.
 */
export const models = (): Model[] => (process.env.LLM_ROUTE === "gemini" ? [GEMINI, SARVAM] : [SARVAM, GEMINI]);

export type Ask<S extends z.ZodType> = {
  system: string;
  prompt: string;
  image?: { mime: string; base64: string };
  schema: S;
  /** For each attempt, not for the whole call. */
  timeoutMs: number;
  maxTokens?: number;
};

export type Answer<T> = {
  value: T;
  model: string;
  ms: number;
  attempts: number;
  usage: { input: number; cached: number; output: number };
};

export class LlmError extends Error {
  constructor(
    message: string,
    /** "refused" will fail the same way again, so the same model is not asked twice. */
    readonly kind: "timeout" | "busy" | "refused" | "bad-reply",
    /** The service's own words. They may repeat the visit, so this never goes in a log. */
    readonly detail = "",
  ) {
    super(message);
  }
}

/** Asks the first model, once more if it failed quickly, then the fallback. */
export async function askJson<S extends z.ZodType>(ask: Ask<S>, models: Model[]): Promise<Answer<z.infer<S>>> {
  const [first, fallback] = models;
  const started = performance.now();
  const plan = [first, first, ...(fallback ? [fallback] : [])];
  let last = new LlmError("No model is set up.", "refused");
  let attempts = 0;
  for (const [i, model] of plan.entries()) {
    // A model that hung or refused will do it again, and the patient is waiting.
    if (i === 1 && (last.kind === "timeout" || last.kind === "refused")) continue;
    if (i > 0 && last.kind === "busy") await new Promise((r) => setTimeout(r, 400));
    attempts++;
    try {
      const reply = await (model.provider === "gemini" ? askGemini(ask, model) : askSarvam(ask, model));
      return {
        value: parse(reply.text, ask.schema),
        model: model.id,
        ms: Math.round(performance.now() - started),
        attempts,
        usage: reply.usage,
      };
    } catch (e) {
      last = e instanceof LlmError ? e : asLlmError(e, model);
    }
  }
  throw last;
}

function asLlmError(e: unknown, model: Model): LlmError {
  const timedOut = e instanceof DOMException && e.name === "TimeoutError";
  if (timedOut) return new LlmError(`${model.id} took too long.`, "timeout");
  return new LlmError(`${model.id} could not be reached`, "busy", String(e));
}

function parse<S extends z.ZodType>(text: string, schema: S): z.infer<S> {
  // Some models wrap JSON in a code fence even when asked not to.
  const body = text.trim().replace(/^```(?:json)?\s*|\s*```$/g, "");
  let json: unknown;
  try {
    json = JSON.parse(body);
  } catch {
    throw new LlmError("The model did not return JSON.", "bad-reply");
  }
  const result = schema.safeParse(json);
  if (!result.success) {
    throw new LlmError(`The model's JSON had the wrong shape: ${result.error.issues[0]?.path.join(".")}`, "bad-reply");
  }
  return result.data;
}

const jsonSchema = (schema: z.ZodType) =>
  z.toJSONSchema(schema, {
    io: "input",
    // Gemini writes keys in alphabetical order unless told otherwise, and then skips the ones it has passed.
    override: ({ jsonSchema: s }) => {
      if (s.properties) Object.assign(s, { propertyOrdering: Object.keys(s.properties) });
    },
  });

async function send(url: string, headers: Record<string, string>, body: unknown, timeoutMs: number, model: Model) {
  const res = await fetch(url, {
    method: "POST",
    headers: { "content-type": "application/json", ...headers },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(timeoutMs),
    cache: "no-store",
  });
  if (!res.ok) {
    const detail = (await res.text()).slice(0, 300);
    const busy = res.status === 429 || res.status >= 500;
    throw new LlmError(`${model.id} answered ${res.status}`, busy ? "busy" : "refused", detail);
  }
  return (await res.json()) as unknown;
}

// ---------- Gemini on Vertex ----------

type Google = { token: () => Promise<string | null | undefined>; project: () => Promise<string> };
let google: Google | undefined;

const keyFile = z.object({ client_email: z.string(), private_key: z.string(), project_id: z.string() });

/** Uses GOOGLE_SERVICE_ACCOUNT_JSON when set, otherwise the file GOOGLE_APPLICATION_CREDENTIALS points to. */
function googleAccount(): Google {
  if (google) return google;
  const scopes = ["https://www.googleapis.com/auth/cloud-platform"];
  const inline = process.env.GOOGLE_SERVICE_ACCOUNT_JSON;
  if (!inline && !process.env.GOOGLE_APPLICATION_CREDENTIALS) throw new LlmError("No Google credentials are set.", "refused");
  if (!inline) {
    const auth = new GoogleAuth({ scopes });
    return (google = { token: () => auth.getAccessToken(), project: () => auth.getProjectId() });
  }
  let key: z.infer<typeof keyFile>;
  try {
    key = keyFile.parse(JSON.parse(inline));
  } catch {
    // The parser's own message quotes the text, which here is a private key.
    throw new LlmError("GOOGLE_SERVICE_ACCOUNT_JSON is not a service account key.", "refused");
  }
  const jwt = new JWT({ email: key.client_email, key: key.private_key, scopes });
  return (google = { token: async () => (await jwt.getAccessToken()).token, project: async () => key.project_id });
}

const geminiReply = z.object({
  candidates: z
    .array(
      z.object({
        content: z.object({ parts: z.array(z.object({ text: z.string().optional(), thought: z.boolean().optional() })).optional() }).optional(),
        finishReason: z.string().optional(),
      }),
    )
    .min(1),
  usageMetadata: z
    .object({
      promptTokenCount: z.number().default(0),
      cachedContentTokenCount: z.number().default(0),
      candidatesTokenCount: z.number().default(0),
      thoughtsTokenCount: z.number().default(0),
    })
    .prefault({}),
});

async function askGemini<S extends z.ZodType>(ask: Ask<S>, model: Model) {
  const account = googleAccount();
  const [token, project] = await Promise.all([account.token(), account.project()]);
  const location = model.location ?? "global";
  const host = location === "global" ? "aiplatform.googleapis.com" : `${location}-aiplatform.googleapis.com`;
  const parts: unknown[] = [{ text: ask.prompt }];
  if (ask.image) parts.unshift({ inlineData: { mimeType: ask.image.mime, data: ask.image.base64 } });
  const raw = await send(
    `https://${host}/v1/projects/${project}/locations/${location}/publishers/google/models/${model.id}:generateContent`,
    { authorization: `Bearer ${token}` },
    {
      systemInstruction: { parts: [{ text: ask.system }] },
      contents: [{ role: "user", parts }],
      generationConfig: {
        temperature: 0,
        maxOutputTokens: ask.maxTokens ?? 8000,
        responseMimeType: "application/json",
        responseJsonSchema: jsonSchema(ask.schema),
        ...(model.thinking ? { thinkingConfig: { thinkingLevel: model.thinking } } : {}),
      },
    },
    ask.timeoutMs,
    model,
  );
  const reply = geminiReply.safeParse(raw);
  if (!reply.success) throw new LlmError(`${model.id} sent a reply we can't read.`, "bad-reply");
  const u = reply.data.usageMetadata;
  return {
    text: (reply.data.candidates[0].content?.parts ?? []).filter((p) => !p.thought).map((p) => p.text ?? "").join(""),
    usage: { input: u.promptTokenCount, cached: u.cachedContentTokenCount, output: u.candidatesTokenCount + u.thoughtsTokenCount },
  };
}

// ---------- Models Sarvam hosts ----------

const sarvamReply = z.object({
  choices: z.array(z.object({ message: z.object({ content: z.string().nullable() }), finish_reason: z.string().nullish() })).min(1),
  usage: z
    .object({
      prompt_tokens: z.number().default(0),
      completion_tokens: z.number().default(0),
      prompt_tokens_details: z.object({ cached_tokens: z.number().nullish() }).nullish(),
    })
    .prefault({}),
});

async function askSarvam<S extends z.ZodType>(ask: Ask<S>, model: Model) {
  const key = process.env.SARVAM_API_KEY;
  if (!key) throw new LlmError("SARVAM_API_KEY is not set.", "refused");
  const user = ask.image
    ? [
        { type: "image_url", image_url: { url: `data:${ask.image.mime};base64,${ask.image.base64}` } },
        { type: "text", text: ask.prompt },
      ]
    : ask.prompt;
  const raw = await send(
    "https://api.sarvam.ai/v2/chat/completions",
    { "api-subscription-key": key },
    {
      model: model.id,
      messages: [
        { role: "system", content: ask.system },
        { role: "user", content: user },
      ],
      temperature: 0,
      max_tokens: ask.maxTokens ?? 8000,
      response_format: { type: "json_schema", json_schema: { name: "reply", strict: true, schema: jsonSchema(ask.schema) } },
      ...(model.thinking ? { reasoning_effort: model.thinking } : {}),
    },
    ask.timeoutMs,
    model,
  );
  const reply = sarvamReply.safeParse(raw);
  if (!reply.success) throw new LlmError(`${model.id} sent a reply we can't read.`, "bad-reply");
  const u = reply.data.usage;
  return {
    text: reply.data.choices[0].message.content ?? "",
    usage: { input: u.prompt_tokens, cached: u.prompt_tokens_details?.cached_tokens ?? 0, output: u.completion_tokens },
  };
}
