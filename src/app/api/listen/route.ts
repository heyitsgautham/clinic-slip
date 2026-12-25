import { z } from "zod";
import { listen } from "@/server/listen";
import { spend } from "@/server/listen/limits";
import { readWav } from "@/server/listen/wav";

export const maxDuration = 30;

// Segments are cut before 12 seconds. The rest is slack for a recorder that runs a little over.
const LONGEST_S = 20;
const MAX_BYTES = LONGEST_S * 32_000 + 16_000;

const id = z.string().regex(/^[\w-]{1,100}$/);
const Fields = z.object({
  visitId: id,
  segmentId: id,
  hints: z
    .string()
    .max(10_000)
    .transform((text, ctx): unknown => {
      try {
        return JSON.parse(text);
      } catch {
        ctx.addIssue("not JSON");
        return z.NEVER;
      }
    })
    .pipe(z.array(z.string()).max(50))
    // A name with odd characters in it is left out. It must not stop the doctor from being heard.
    .transform((names) => [...new Set(names.map((n) => n.trim()))].filter((n) => /^[\p{L}\p{M}\p{N} .+\-/%&']{2,64}$/u.test(n))),
});

const fail = (status: number, code: string, message: string) => Response.json({ error: { code, message } }, { status });

export async function POST(request: Request) {
  const site = request.headers.get("sec-fetch-site");
  if (site && site !== "same-origin" && site !== "none") return fail(403, "other-site", "This only works from the Clinic Slip page.");

  const body = await readUpTo(request, MAX_BYTES);
  if (!body) return fail(413, "too-long", "That stretch of sound is too long to send in one go.");

  let form: FormData;
  try {
    form = await new Response(body, { headers: { "Content-Type": request.headers.get("content-type") ?? "" } }).formData();
  } catch {
    return fail(400, "bad-request", "The sound didn't arrive in one piece. It will be sent again.");
  }
  const fields = Fields.safeParse({ visitId: form.get("visitId"), segmentId: form.get("segmentId"), hints: form.get("hints") ?? "[]" });
  if (!fields.success) return fail(400, "bad-request", "The sound came without its visit details.");

  const audio = form.get("audio");
  const wav = audio instanceof Blob ? readWav(await audio.arrayBuffer()) : null;
  if (!wav) return fail(415, "bad-audio", "That sound could not be read.");
  if (wav.seconds > LONGEST_S) return fail(413, "too-long", "That stretch of sound is too long to send in one go.");

  const allowed = spend(request.headers.get("x-forwarded-for")?.split(",")[0].trim() || "local", wav.seconds);
  if (allowed === "visitor") return fail(429, "limit-visitor", "You have used today's listening time for this demo. Typing still works.");
  if (allowed === "day") return fail(429, "limit-day", "This demo has used its listening time for today. Typing still works.");

  const { visitId, segmentId, hints } = fields.data;
  const heard = await listen(wav, hints);
  // Only names and times, never the sound or the words.
  const failed = heard.filter((h) => h.error).map((h) => `${h.listener}: ${h.error}`);
  if (failed.length) console.warn(`listen: ${failed.join(" ")}`);
  if (heard.every((h) => h.error)) return fail(502, "nobody-heard", "The listening service didn't answer. The sound is saved and will be tried again.");
  return Response.json({ visitId, segmentId, heard }, { headers: { "Cache-Control": "no-store" } });
}

/** Reads the body but gives up as soon as it passes the limit, so a huge upload is never held in memory. */
async function readUpTo(request: Request, limit: number): Promise<ArrayBuffer | null> {
  if (Number(request.headers.get("content-length") ?? 0) > limit) return null;
  const reader = request.body?.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (let part = await reader?.read(); part && !part.done; part = await reader?.read()) {
    size += part.value.byteLength;
    if (size > limit) {
      void reader?.cancel();
      return null;
    }
    chunks.push(part.value);
  }
  const all = new Uint8Array(size);
  let at = 0;
  for (const chunk of chunks) {
    all.set(chunk, at);
    at += chunk.byteLength;
  }
  return all.buffer;
}
