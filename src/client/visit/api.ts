// Calls to our own server. Every reply is checked before it can reach the pad.

import { z } from "zod";
import type { ExtractRequest, ExtractResponse, PhotoMedicine, Proposal } from "@/domain/types";

// Loose on purpose. A field added to the contract later must reach the rules, not be dropped here without a word.
const quote = z.looseObject({ segmentId: z.string(), quote: z.string(), start: z.number().optional() });
const words = z.string().nullable();
const fact = z.looseObject({
  quotes: z.array(quote),
  text: z.string(),
  present: z.boolean(),
  about: z.enum(["patient", "other", "unclear"]),
  saidBy: z.enum(["doctor", "patient", "relative", "unclear"]),
});

export const proposal: z.ZodType<Proposal> = z.looseObject({
  complaints: z.array(fact),
  history: z.array(fact),
  allergies: z.array(fact),
  findings: z.array(fact),
  diagnosis: z.array(fact),
  medicines: z.array(
    z.looseObject({
      quotes: z.array(quote),
      action: z.enum(["start", "continue", "change", "stop", "taking", "cancelled"]),
      name: z.string(),
      strength: words,
      form: words,
      amount: words,
      timing: words,
      food: words,
      duration: words,
      condition: words,
      route: words,
      side: words,
      steps: z.array(z.looseObject({ amount: words, timing: words, duration: words, quote })).optional(),
      previously: words,
      cancelledBy: quote.nullish(),
      instructions: z.array(z.string()).optional(),
      about: z.enum(["patient", "other", "unclear"]).optional(),
    }),
  ),
  tests: z.array(fact),
  advice: z.array(fact),
  review: z.looseObject({ quotes: z.array(quote), text: z.string() }).nullable(),
  repeatPrevious: z.looseObject({ quotes: z.array(quote), exceptNames: z.array(z.string()) }).nullable(),
  toldPatient: z.array(z.looseObject({ quotes: z.array(quote), medicineName: z.string(), timing: words, duration: words })),
  patient: z.looseObject({
    ageYears: z.number().nullable(),
    weightKg: z.number().nullable(),
    pregnant: z.boolean().nullable(),
    name: z.string().nullish(),
    sex: z.enum(["F", "M", "other"]).nullish(),
    quotes: z.array(quote),
  }),
  newPatientAt: quote.nullable(),
});

const extractReply: z.ZodType<ExtractResponse> = z.object({
  visitId: z.string(),
  revision: z.number().int(),
  proposal,
  ms: z.number(),
});

const photoReply = z.object({
  visitId: z.string(),
  segmentId: z.string(),
  text: z.string(),
  medicines: z.array(z.object({ text: z.string(), readable: z.boolean() })),
});

const failure = z.object({ error: z.object({ code: z.string(), message: z.string() }) });

/** Something went wrong, in words the doctor can read. */
export class Trouble extends Error {
  constructor(
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

async function call<T>(url: string, init: RequestInit, schema: z.ZodType<T>, timeoutMs: number): Promise<T> {
  let response: Response;
  try {
    response = await fetch(url, { ...init, method: "POST", signal: AbortSignal.timeout(timeoutMs) });
  } catch (cause) {
    if (cause instanceof DOMException && cause.name === "TimeoutError") {
      throw new Trouble("timeout", "This is taking too long. Your words are saved.");
    }
    throw new Trouble("offline", "No connection. Your words are saved.");
  }
  const body: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const known = failure.safeParse(body);
    throw new Trouble(
      known.success ? known.data.error.code : `http-${response.status}`,
      known.success ? known.data.error.message : "The page couldn’t read your words just now. They are saved.",
    );
  }
  const reply = schema.safeParse(body);
  if (!reply.success) throw new Trouble("bad-reply", "The answer came back broken, so it was not used. Your words are saved.");
  return reply.data;
}

export const extract = (request: ExtractRequest): Promise<ExtractResponse> =>
  call("/api/extract", { headers: { "content-type": "application/json" }, body: JSON.stringify(request) }, extractReply, 30_000);

export type PhotoReply = { visitId: string; segmentId: string; text: string; medicines: PhotoMedicine[] };

export function readPhoto(image: Blob, visitId: string, segmentId: string): Promise<PhotoReply> {
  const form = new FormData();
  form.set("image", image, "photo.jpg");
  form.set("visitId", visitId);
  form.set("segmentId", segmentId);
  return call("/api/photo", { body: form }, photoReply, 40_000);
}

/** Phone photos are many times larger than reading them needs. */
export async function shrinkPhoto(file: Blob): Promise<Blob> {
  const LONG_SIDE = 1800;
  const image = await createImageBitmap(file);
  const scale = Math.min(1, LONG_SIDE / Math.max(image.width, image.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(image.width * scale);
  canvas.height = Math.round(image.height * scale);
  canvas.getContext("2d")?.drawImage(image, 0, 0, canvas.width, canvas.height);
  image.close();
  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("The photo could not be read"))), "image/jpeg", 0.85),
  );
}
