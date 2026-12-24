// The full national list, loaded once as its own file. The app works without it.

import { commonList, withNational, type MedicineList, type NationalFile } from "./medicines";

let full: Promise<MedicineList> | null = null;

/**
 * 79,000 brands, about 760 KB on the wire with gzip and 610 KB with Brotli.
 * Call it after the first paint and pass the result to buildPad. The bundler gives the file a
 * content hash, so the browser keeps it, and it falls back to the common set if it can't load.
 */
export function loadFullList(): Promise<MedicineList> {
  full ??= import("../../data/medicines/national.json").then(
    (m) => withNational(m.default as NationalFile),
    () => {
      full = null;
      return commonList;
    },
  );
  return full;
}
