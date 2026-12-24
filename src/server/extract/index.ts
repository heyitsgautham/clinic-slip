import { z } from "zod";
import type { ExtractRequest, Proposal } from "@/domain/types";
import { askJson, models, type Answer, type Model } from "@/server/llm";
import { toLines } from "./locate";
import { FACTS_SYSTEM, ORDERS_SYSTEM, visitPrompt } from "./prompt";
import { emptyProposal, facts, orders, toProposal, type Dropped } from "./wire";

const MAX_CHARS = 40_000;

export const extractRequest = z.object({
  visitId: z.string().min(1).max(100),
  revision: z.number().int().nonnegative(),
  segments: z
    .array(
      z.object({
        id: z.string().min(1).max(100),
        source: z.enum(["mic", "upload", "text", "photo"]),
        startMs: z.number(),
        endMs: z.number(),
        text: z.string(),
        // Not read here, so nothing about it can fail a visit.
        heard: z.array(z.any()).transform(() => []).catch([]),
        speakerHint: z.literal("doctor").optional(),
      }),
    )
    .max(1000)
    .refine((s) => s.reduce((n, x) => n + x.text.length, 0) <= MAX_CHARS, { error: "too-long" }),
  patient: z.object({
    ageYears: z.number().nullable(),
    sex: z.enum(["F", "M", "other"]).nullable(),
    weightKg: z.number().nullable(),
  }),
  previousMedicines: z.array(z.string().max(200)).max(50),
});

export type Extraction = { proposal: Proposal; dropped: Dropped[]; answer: Omit<Answer<unknown>, "value"> | null };

/** Reads the whole visit and sorts its words. Only the evals pass `use`. */
export async function extract(
  req: Pick<ExtractRequest, "segments" | "patient" | "previousMedicines">,
  use: Model[] = models(),
): Promise<Extraction> {
  const lines = toLines(req.segments);
  if (!lines.length) return { proposal: emptyProposal(), dropped: [], answer: null };
  const chars = lines.reduce((n, l) => n + l.text.length, 0);
  // A long pasted visit takes longer to write out, so it gets longer before we give up.
  const ask = { prompt: visitPrompt(req, lines), timeoutMs: 8000 + chars * 2 };
  const [a, b] = await Promise.all([
    askJson({ ...ask, system: ORDERS_SYSTEM, schema: orders }, use),
    askJson({ ...ask, system: FACTS_SYSTEM, schema: facts }, use),
  ]);
  return {
    ...toProposal({ ...a.value, ...b.value }, lines),
    answer: {
      model: a.model === b.model ? a.model : `${a.model} + ${b.model}`,
      ms: Math.max(a.ms, b.ms),
      attempts: Math.max(a.attempts, b.attempts),
      usage: { input: a.usage.input + b.usage.input, cached: a.usage.cached + b.usage.cached, output: a.usage.output + b.usage.output },
    },
  };
}
