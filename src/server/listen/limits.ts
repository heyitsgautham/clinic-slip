import { createHash, randomBytes } from "node:crypto";

// Stops strangers from using up the speech credit while the link is public.
// ponytail: counts live in this server's memory, so each running copy has its own and a restart clears them.
// That is enough for one small demo. A strict limit needs a shared store or a rate rule at the host.

const DAY = 86_400_000;

type Count = { day: number; seconds: number };

const total: Count = { day: 0, seconds: 0 };
const visitors = new Map<string, Count>();
const salt = randomBytes(16);

const minutes = (name: string, fallback: number) => {
  const value = Number(process.env[name]);
  return Number.isFinite(value) && value > 0 ? value : fallback;
};

/**
 * 120 minutes a day is about 60 Sarvam credits, so a week of full days costs near 410.
 * Takes the time off today's allowance, or says which one has run out.
 */
export function spend(address: string, seconds: number, now = Date.now()): "ok" | "visitor" | "day" {
  const day = Math.floor(now / DAY);
  if (total.day !== day) {
    total.day = day;
    total.seconds = 0;
    visitors.clear();
  }
  // A flood of tiny clips still costs something.
  const cost = Math.max(seconds, 2);
  if (total.seconds + cost > minutes("LISTEN_MINUTES_PER_DAY", 120) * 60) return "day";
  // Addresses are never kept, only a scrambled form that dies with this process.
  const who = createHash("sha256").update(salt).update(address).digest("base64url");
  const mine = visitors.get(who) ?? { day, seconds: 0 };
  if (mine.seconds + cost > minutes("LISTEN_MINUTES_PER_VISITOR", 30) * 60) return "visitor";
  mine.seconds += cost;
  total.seconds += cost;
  visitors.set(who, mine);
  return "ok";
}
