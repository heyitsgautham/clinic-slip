import { createHash, randomBytes } from "node:crypto";

// Keeps strangers from spending the model credit while the link is public.
// The counts live in this server's memory, like the speech limits, so each running copy has its own. The host has a rate rule as well.
const PER_VISITOR = 300;
const PER_DAY = 1000;
const DAY = 86_400_000;

let today = 0;
let total = 0;
const visitors = new Map<string, number>();
const salt = randomBytes(16);

export const fail = (status: number, code: string, message: string) => Response.json({ error: { code, message } }, { status });

/** True unless the page itself is asking. Browsers from before Sec-Fetch-Site still say where a request comes from. */
export function isOtherSite(request: Request): boolean {
  const site = request.headers.get("sec-fetch-site");
  if (site) return site !== "same-origin";
  const origin = request.headers.get("origin");
  const host = request.headers.get("x-forwarded-host") ?? request.headers.get("host");
  if (origin && host) return !URL.canParse(origin) || new URL(origin).host !== host;
  // A script with no headers of a browser is let in on a developer's machine only.
  return Boolean(process.env.VERCEL);
}

/** Says no to other sites and to anyone past today's share. Null means go ahead. */
export function refuse(request: Request, now = Date.now()): Response | null {
  if (isOtherSite(request)) return fail(403, "other-site", "This only works from the Clinic Slip page.");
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
