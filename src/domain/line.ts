// Small helpers for one medicine line, shared by the pad and the look at leftover words.

import type { Choice, Evidence, Field, MedicineLine, Timing } from "./types";
import { foodText, FORM_WORDS, mealsIn, perDay, strengthUnit, TIMES, timingText, type SaidStrength } from "./parse";
import { find, tokens, type Token } from "./text";

export const FIELDS = ["strength", "form", "amount", "timing", "food", "duration", "condition", "route", "side"] as const;
export const blank = <T>(): Field<T> => ({ value: null, text: "", state: "blank", evidence: [] });
export const ask = <T>(f: Field<T>, question: string, choices?: Choice[]): Field<T> => ({ ...f, state: "check", question, ...(choices?.length ? { choices } : {}) });
/** The answers to a yes or no question about a whole line. */
export const YES = "yes: that is right";
export const NO = "no: not that";
/** "No" to "Still order it?" takes the order out, where "no" to "Order it, or already taken?" keeps the medicine in sight. */
export const DROP = "no: leave it out";
/** The order was said for somebody else, so it leaves this page. */
export const NOT_THEIRS = "no: for somebody else";
export const yesNo = (line: MedicineLine, question: string, no = NO): Field<string> => ask(line.name, question, [{ label: "Yes", value: YES }, { label: "No", value: no }]);

/** The same number of doses, whichever way it was said. `exact` also compares how many at each time. */
export function sameRate(a: Timing | null, b: Timing | null, exact = false): boolean {
  if (!a || !b) return false;
  if (exact && a.kind === "daily" && b.kind === "daily") return (["morning", "noon", "evening", "night"] as const).every((s) => a[s] === b[s]);
  if (exact && a.kind === "weekly" && b.kind === "weekly" && a.day !== b.day) return false;
  if (exact && a.kind === "once" && b.kind === "once" && a.at !== b.at) return false;
  if (a.kind === "sips" || b.kind === "sips") return a.kind === b.kind;
  // Two different limits are two orders. A limit on one side only is still the same "if needed".
  if (a.kind === "asNeeded" && b.kind === "asNeeded") return !exact || !((a.maxPerDay && b.maxPerDay && a.maxPerDay !== b.maxPerDay) || (a.most && b.most && a.most.value !== b.most.value) || (!!a.most && !!b.maxPerDay && !a.maxPerDay && !b.most) || (!!b.most && !!a.maxPerDay && !b.maxPerDay && !a.most));
  if (a.kind === "asNeeded" || b.kind === "asNeeded" || a.kind === "once" || b.kind === "once") return a.kind === b.kind;
  // Evening and night are one time in talk. The counts are not: 20 and 10 units once passed for 20 and 14.
  if (a.kind === "daily" && b.kind === "daily") return (["morning", "noon"] as const).every((s) => a[s] === b[s]) && a.evening + a.night === b.evening + b.night && (a.evening > 0 && a.night > 0) === (b.evening > 0 && b.night > 0);
  return perDay(a) === perDay(b);
}

/**
 * "Once a day before breakfast": the meal says when. Read as any food, a sugar tablet could be taken at dinner.
 * `at` is where the food was said. The chemist reads the meal itself, and "daily" becomes that time of day.
 */
export function byMeal(line: MedicineLine, words: string, at: Evidence[]) {
  const meals = mealsIn(words);
  if (!meals.length || !line.food.value || line.food.value === "empty") return;
  line.food = { ...line.food, text: `${foodText(line.food.value).split(" ")[0]} ${meals.map((m) => m.name).join(" and ")}` };
  const now = line.timing.value;
  if (now?.kind !== "times" || now.perDay !== meals.length || line.timing.state === "doctor" || line.timing.choices?.length) return;
  const each = line.amount.value && ["tablet", "capsule", "unit"].includes(line.amount.value.unit) ? line.amount.value.value : 1;
  const time: Timing = { kind: "daily", morning: 0, noon: 0, evening: 0, night: 0, ...Object.fromEntries(meals.map((m) => [m.slot, each])) };
  line.timing = { ...line.timing, value: time, text: timingText(time), evidence: [...line.timing.evidence, ...at] };
}

const DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
/** The weekdays a timing names, or none. */
export const daysNamed = (t: Timing | null): string[] => (t?.kind === "weekly" && t.day ? [t.day] : t?.kind === "spaced" && t.on ? t.on : []).filter((d) => DAYS.includes(d));
/** "3 mg Monday to Friday" and "2 mg Saturday, Sunday" are two lines of one medicine, and never one said twice. */
export function onOtherDays(a: Timing | null, b: Timing | null): boolean {
  const [x, y] = [daysNamed(a), daysNamed(b)];
  return x.length > 0 && y.length > 0 && !x.some((d) => y.includes(d));
}

const COUNT_WORDS = "hourly|hrly|hours?|hrs?|ghante|ghanta|घंटे|tablets?|tabs?|caps?|capsules?|goli|goliyan|गोली|ml|drops?|boond|puffs?|sachets?|spoons?|teaspoons?|tsp|chammach|चम्मच";
/** Takes the strength off the front, so "40 दिन में तीन बार" is read as three times a day. */
export function withoutStrength(text: string, said: SaidStrength | null): string {
  const t = tokens(text);
  let cut = 0;
  for (let i = 0; i < t.length; i++) {
    const x = t[i];
    // "20 units subah" is a dose of insulin.
    if (x.n !== undefined && find(` ${t[i + 1]?.c ?? ""} `, "units?|यूनिट|யூனிட்") && !said?.amounts.includes(x.n)) break;
    // "650 6 hourly", "800 5 times a day", "650 10 tablets": once the strength is off, a number that counts hours, times, days or tablets is the order.
    const nextWord = ` ${t[i + 1]?.c ?? ""} `;
    const part = /^(?:\/|per|by|\+|in)$/.test(t[i - 1]?.c ?? "");
    if (x.n !== undefined && !part && find(nextWord, `${COUNT_WORDS}|${TIMES}`) && !(cut === 0 && said?.amounts.includes(x.n))) break;
    if (x.n !== undefined && !part && cut > 0 && find(nextWord, "days?|din|weeks?|hafte|hafta|months?|mahine|mahina|दिन|हफ्ते|महीने|நாள்|வாரம்|மாசம்")) break;
    // "0.5 half tablet": the strength is a number, and the half after it is how much to take.
    if (cut > 0 && x.n !== undefined && x.n < 1 && /\p{L}/u.test(text.slice(x.start, x.end))) break;
    const strengthLike = x.n !== undefined && (x.n >= 5 || said?.amounts.includes(x.n) || !!strengthUnit(t[i + 1]?.c ?? "") || (t[i + 1]?.n ?? 0) >= 10);
    if (strengthLike || (cut > 0 && (strengthUnit(x.c) || /^[/-]$/.test(x.c) || x.c === "by")) || (cut === 0 && !!find(` ${x.c} `, FORM_WORDS))) cut = x.end;
    else if (/[\p{L}\p{N}]/u.test(x.c)) break;
  }
  return text.slice(cut);
}

/** The fewest words that still read as the same value. */
export function pin<T>(text: string, read: (s: string) => T | null, same: (a: T, b: T) => boolean): { value: T; start: number; end: number } | null {
  const value = read(text);
  if (value === null) return null;
  const t = tokens(text).filter((x) => /[\p{L}\p{N}½¼¾]/u.test(x.c));
  let [a, b] = [0, t.length - 1];
  const still = (x: number, y: number) => {
    const v = read(text.slice(t[x].start, t[y].end));
    return v !== null && same(v, value);
  };
  while (a < b && still(a + 1, b)) a++;
  while (a < b && still(a, b - 1)) b--;
  return { value, start: t[a].start, end: t[b].end };
}

export const joined = (w: Token[]) => ` ${w.map((t) => t.c).join(" ")} `;
/** Every place a pattern matches among the words, as first and last word. */
export function places(words: Token[], pattern: string): [number, number][] {
  const out: [number, number][] = [];
  for (let from = 0; from < words.length; ) {
    const hit = find(joined(words.slice(from)), pattern);
    if (!hit) break;
    const first = from + joined(words.slice(from)).slice(0, hit.index).trim().split(" ").filter(Boolean).length;
    const last = first + hit[0].trim().split(" ").length - 1;
    out.push([first, last]);
    from = last + 1;
  }
  return out;
}
