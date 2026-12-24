// The full national list, fetched once from our own server. The app works without it.
// national.json must never be imported here, or it would ship to everyone. The licence is for India.

import { z } from "zod";
import version from "../../data/medicines/version.json";
import { commonList, withNational, type MedicineList } from "./medicines";

const file = z.object({ release: z.string(), ingredients: z.array(z.string()), makers: z.array(z.string()), rows: z.string().min(1) });
export const NATIONAL_URL = `/api/medicines?v=${version.version}`;

let full: Promise<MedicineList> | null = null;

/**
 * 79,000 brands, about 760 KB on the wire with gzip and 610 KB with Brotli.
 * Call it after the first paint and pass the result to buildPad. The browser keeps the file for a year.
 * Outside India the server sends nothing and this gives the common set. A failed try is made again next time.
 */
export function loadFullList(): Promise<MedicineList> {
  full ??= fetchList().catch(() => {
    full = null;
    return commonList;
  });
  return full;
}

async function fetchList(): Promise<MedicineList> {
  const reply = await fetch(NATIONAL_URL, { cache: "force-cache" });
  if (reply.status === 204) return commonList;
  if (!reply.ok) throw new Error(`medicines ${reply.status}`);
  return withNational(file.parse(await reply.json()));
}
