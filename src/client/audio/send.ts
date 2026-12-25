import { z } from "zod";
import type { Heard } from "@/domain/types";
import type { Reply } from "./outbox";
import type { Clip } from "./store";

const Answer: z.ZodType<{ visitId: string; segmentId: string; heard: Heard[] }> = z.object({
  visitId: z.string(),
  segmentId: z.string(),
  heard: z.array(
    z.object({
      listener: z.enum(["sarvam", "deepgram", "gemini", "typed", "photo"]),
      text: z.string(),
      words: z.array(z.object({ text: z.string(), startMs: z.number(), endMs: z.number() })).optional(),
      error: z.string().optional(),
    }),
  ),
});
const Refusal = z.object({ error: z.object({ code: z.string(), message: z.string() }) });

const LATE_MS = 28_000;

/** One attempt at /api/listen. Rejects only when the network itself failed. */
export async function sendClip(clip: Clip, signal: AbortSignal): Promise<Reply> {
  const form = new FormData();
  form.set("audio", new Blob([clip.wav], { type: "audio/wav" }), "segment.wav");
  form.set("visitId", clip.visitId);
  form.set("segmentId", clip.id);
  form.set("hints", JSON.stringify(clip.hints));
  // Written out, because phones from before 2024 have no AbortSignal.any.
  const stop = new AbortController();
  const drop = () => stop.abort();
  signal.addEventListener("abort", drop, { once: true });
  if (signal.aborted) drop();
  let late = false;
  const timer = setTimeout(() => {
    late = true;
    drop();
  }, LATE_MS);
  let response: Response;
  let body: unknown;
  try {
    response = await fetch("/api/listen", { method: "POST", body: form, signal: stop.signal });
    body = await response.json().catch(() => null);
  } catch (e) {
    if (late) return { ok: false, again: true, message: "The listening service took too long." };
    throw e;
  } finally {
    clearTimeout(timer);
    signal.removeEventListener("abort", drop);
  }
  if (response.ok) {
    const answer = Answer.safeParse(body);
    if (answer.success && answer.data.visitId === clip.visitId && answer.data.segmentId === clip.id) return { ok: true, heard: answer.data.heard };
    return { ok: false, again: true, message: "The listening service sent a broken answer." };
  }
  const refusal = Refusal.safeParse(body);
  const code = refusal.success ? refusal.data.error.code : "";
  const again = response.status >= 500 || (response.status === 429 && !code.startsWith("limit-")) || response.status === 400;
  return { ok: false, again, message: refusal.success ? refusal.data.error.message : "The listening service isn’t answering." };
}
