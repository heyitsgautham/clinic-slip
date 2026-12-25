import national from "../../../../data/medicines/national.json";
import { fail } from "@/server/llm/guard";

// The list's licence allows sharing it within India, so only visitors in India get the whole thing.
// Everyone else gets an empty answer and the page carries on with the common set. See data/ATTRIBUTION.md.

const YEAR = 31_536_000;
let body: string | undefined;

/** Vercel sets the country itself, so a visitor can't choose it. It is missing only on a developer's machine. */
export function mayShare(country: string | null, production = process.env.NODE_ENV === "production"): boolean {
  return country === null ? !production : country.toUpperCase() === "IN";
}

export async function GET(request: Request) {
  const site = request.headers.get("sec-fetch-site");
  if (site && site !== "same-origin" && site !== "none") return fail(403, "other-site", "This only works from the Clinic Slip page.");
  if (!mayShare(request.headers.get("x-vercel-ip-country"))) return new Response(null, { status: 204, headers: { "Cache-Control": "private, no-store" } });
  body ??= JSON.stringify(national);
  // The address carries the list's version, so a year is safe. "private" keeps shared caches from holding a copy.
  return new Response(body, { headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": `private, max-age=${YEAR}, immutable` } });
}
