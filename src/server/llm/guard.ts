import { createHash, randomBytes } from "node:crypto";

// Keeps strangers from spending the model credit while the link is public.
// ponytail: counts live in this server's memory, like the speech limits. A strict limit needs a rate rule at the host.
const PER_VISITOR = 800;
const PER_DAY = 5000;
const DAY = 86_400_000;

let today = 0;
let total = 0;
const visitors = new Map<string, number>();
const salt = randomBytes(16);

export const fail = (status: number, code: string, message: string) => Response.json({ error: { code, message } }, { status });

/** Says no to other sites and to anyone past today's share. Null means go ahead. */
export function refuse(request: Request, now = Date.now()): Response | null {
  const site = request.headers.get("sec-fetch-site");
  if (site && site !== "same-origin" && site !== "none") return fail(403, "other-site", "This only works from the Clinic Slip page.");
  const day = Math.floor(now / DAY);
  if (day !== today) {
    today = day;
    total = 0;
    visitors.clear();
  }
  const address = request.headers.get("x-forwarded-for")?.split(",")[0].trim() || "local";
  const who = createHash("sha256").update(salt).update(address).digest("base64url");
  const mine = visitors.get(who) ?? 0;
  if (mine >= PER_VISITOR || total >= PER_DAY) {
    return fail(429, "limit", "This demo has reached its limit for today. Typing straight onto the pad still works.");
  }
  visitors.set(who, mine + 1);
  total++;
  return null;
}
