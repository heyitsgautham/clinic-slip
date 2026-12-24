import { z } from "zod";
import { imageKind, readPhoto } from "@/server/extract/photo";
import { LlmError } from "@/server/llm";
import { fail, refuse } from "@/server/llm/guard";

export const maxDuration = 60;

// The host takes about 4.5 MB in one request, and the page shrinks photos well below that.
const MAX_BYTES = 4_400_000;
const id = z.string().min(1).max(100);
const fields = z.object({ visitId: id, segmentId: id, image: z.instanceof(Blob) });

export async function POST(request: Request) {
  const no = refuse(request);
  if (no) return no;
  if (Number(request.headers.get("content-length") ?? 0) > MAX_BYTES) return fail(413, "too-big", "That photo is too big. Try a smaller one.");

  const form = await request.formData().catch(() => null);
  const body = fields.safeParse({ visitId: form?.get("visitId"), segmentId: form?.get("segmentId"), image: form?.get("image") });
  if (!body.success) return fail(400, "bad-request", "The photo didn't arrive in one piece. Please send it again.");

  const { visitId, segmentId, image } = body.data;
  if (image.size > MAX_BYTES) return fail(413, "too-big", "That photo is too big. Try a smaller one.");
  const bytes = new Uint8Array(await image.arrayBuffer());
  const mime = imageKind(bytes);
  if (!mime) return fail(415, "bad-image", "That file isn't a photo we can read. Use a JPG or PNG.");
  try {
    const { text, medicines } = await readPhoto({ mime, base64: Buffer.from(bytes).toString("base64") });
    return Response.json({ visitId, segmentId, text, medicines }, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    console.warn(`photo: ${e instanceof LlmError ? `${e.kind} ${e.message}` : "failed"}`);
    return fail(502, "no-answer", "The photo couldn't be read just now. Please try again.");
  }
}
