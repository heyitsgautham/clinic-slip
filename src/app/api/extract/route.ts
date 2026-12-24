import type { ExtractResponse } from "@/domain/types";
import { extract, extractRequest } from "@/server/extract";
import { LlmError } from "@/server/llm";
import { fail, refuse } from "@/server/llm/guard";

export const maxDuration = 60;

export async function POST(request: Request) {
  const no = refuse(request);
  if (no) return no;

  const body = extractRequest.safeParse(await request.json().catch(() => null));
  if (!body.success) {
    const long = body.error.issues.some((i) => i.message === "too-long");
    return long ? fail(413, "too-long", "This visit is too long to read in one go. Start a new visit for the next patient.") : fail(400, "bad-request", "The visit didn't arrive in one piece. It will be sent again.");
  }
  const { visitId, revision } = body.data;
  try {
    const { proposal, answer } = await extract(body.data);
    const reply: ExtractResponse = { visitId, revision, proposal, ms: answer?.ms ?? 0 };
    return Response.json(reply, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    // Never the words of the visit, only what went wrong.
    console.warn(`extract: ${e instanceof LlmError ? `${e.kind} ${e.message}` : "failed"}`);
    return fail(502, "no-answer", "The page couldn't read your words just now. They are saved and will be tried again.");
  }
}
