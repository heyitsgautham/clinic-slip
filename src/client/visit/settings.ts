// The doctor's own pad: letterhead, paper, usual words, and what it learned from their corrections.

import { z } from "zod";
import { commonList } from "@/domain/medicines";
import { alike, sound } from "@/domain/text";
import type { Pad } from "@/domain/types";
import type { Visit } from "./visit";

const words = z.array(z.string().max(200)).max(200);

export const settingsSchema = z.object({
  letterhead: z.object({
    doctor: z.string().max(80),
    degrees: z.string().max(120),
    regNo: z.string().max(80),
    clinic: z.string().max(80),
    address: z.string().max(160),
    phone: z.string().max(80),
    hours: z.string().max(120),
  }),
  paper: z.enum(["A5", "A4"]),
  stock: z.enum(["plain", "preprinted"]),
  /** Space left for a pre-printed letterhead, in millimetres. */
  topMarginMm: z.number().min(0).max(120),
  lang: z.enum(["hi", "ta", "en"]),
  habits: z.object({
    medicines: words,
    corrections: z.record(z.string(), z.string()),
  }),
  phrases: z.object({ findings: words, advice: words }),
  /** Set after the first visit of their own, so the pad opens blank and not on the sample. */
  started: z.boolean(),
});

export type Settings = z.infer<typeof settingsSchema>;

export const DEFAULT_SETTINGS: Settings = {
  letterhead: {
    doctor: "Dr. Nandita Sample",
    degrees: "MBBS, MD (General Medicine)",
    regNo: "Reg. No. 00000 (invented)",
    clinic: "Neem Tree Clinic",
    address: "14 Example Road, Nowhere Nagar 000000",
    phone: "Phone 00000 00000",
    hours: "Mon to Sat, 10 am to 1 pm and 5 pm to 9 pm",
  },
  paper: "A5",
  stock: "plain",
  topMarginMm: 45,
  lang: "hi",
  habits: { medicines: [], corrections: {} },
  phrases: { findings: [], advice: [] },
  started: false,
};

const USUAL_LIMIT = 50;

/** Moves a word to the front, so the most recently used is offered first. */
export const toFront = (list: string[], word: string): string[] => {
  const clean = word.trim();
  if (!clean) return list;
  return [clean, ...list.filter((w) => w.toLowerCase() !== clean.toLowerCase())].slice(0, USUAL_LIMIT);
};

/**
 * Names the listeners are told to expect, last prescription first. Names only, never a strength.
 * Told to expect "Telma 40", one listener wrote "Telma 40" when the doctor said "Telma 80".
 */
export function hintsFor(visit: Visit, settings: Settings): string[] {
  const before = (visit.previous?.pad.medicines ?? []).map((m) => m.name.text);
  const names = [...before, ...settings.habits.medicines].map((name) =>
    name.replace(/\s+\d+(\.\d+)?\s*(mg|mcg|ml|g|iu|units?)?(?=\s|$).*$/i, "").trim(),
  );
  return [...new Set(names)].filter((name) => /\p{L}{2}/u.test(name)).slice(0, USUAL_LIMIT);
}

/** Below this, two names don't sound alike, so the doctor changed the medicine and corrected nobody's hearing. */
const MISHEARD = 0.5;
const letters = (name: string) => sound(name.replace(/[\d.]+\s*(?:mg|mcg|ml|g|iu|units?)?/gi, " "));

/**
 * What a finished visit teaches the pad.
 * Only names the doctor let stand and words they typed themselves. Nothing is learned from a patient's words.
 */
export function learn(settings: Settings, visit: Visit, pad: Pad): Settings {
  let { medicines } = settings.habits;
  const corrections = { ...settings.habits.corrections };
  let { findings, advice } = settings.phrases;

  for (const line of pad.medicines) {
    const ordered = line.status === "new" || line.status === "continue" || line.status === "changed";
    const sure = line.name.state === "ok" || line.name.state === "doctor";
    if (ordered && sure) medicines = toFront(medicines, line.name.text);
  }
  for (const edit of visit.edits) {
    if (edit.kind === "add-fact" && edit.section === "findings") findings = toFront(findings, edit.text);
    if (edit.kind === "add-fact" && edit.section === "advice") advice = toFront(advice, edit.text);
    if (edit.kind === "field" && edit.field === "name") {
      const line = pad.medicines.find((m) => m.id === edit.lineId);
      const at = line?.name.evidence[0] ?? line?.evidence[0];
      const segment = visit.segments.find((s) => s.id === at?.segmentId);
      const heard = at && segment ? segment.text.slice(at.start, at.end).trim() : "";
      // The name on the page, not the tapped answer. An answer can be "yes", and a yes is not a name.
      const meant = line?.name.text.trim() ?? "";
      // A long stretch of speech is not a misheard name. Neither is a name that sounds like another medicine altogether:
      // "Mox" changed to Azithral is a new choice, and learning it would put Azithral on every later "Mox".
      const misheard = heard.split(/\s+/).length <= 4 && alike(letters(heard), letters(meant)) >= MISHEARD;
      // "Telma" changed to Telma H was heard right, so there is nothing to learn.
      if (heard && meant && misheard && !commonList.exact(heard).length && heard.toLowerCase() !== meant.toLowerCase()) {
        corrections[heard.toLowerCase()] = meant;
      }
    }
  }
  return { ...settings, started: true, habits: { medicines, corrections }, phrases: { findings, advice } };
}
