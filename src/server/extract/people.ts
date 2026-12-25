// Two people in one conversation: "I am Hema, 45, and my husband is Prabhu, 50." An order that names one of them is that
// person's and nobody else's. Names are found by the words around them, because no list holds every name.
import { conceptsIn } from "@/domain/concepts";
import { find, plain } from "@/domain/text";
import { kinWord, KIN_LATIN, type Kin } from "./whose";

type Range = { start: number; end: number };
export type Person = {
  name: string;
  sex: "M" | "F" | null;
  age: number | null;
  kg: number | null;
  kin: Kin | null;
  /** The first sentence that names them. */
  first: number;
  /** Something says who they are: an age, a weight, a title, a relation or "I am". A bare name may be the patient's other name. */
  known: boolean;
};

const N = "\\p{Lu}[\\p{Ll}\\p{M}'’]+(?:\\s+\\p{Lu}[\\p{Ll}\\p{M}'’]+)?";
const TITLE = "(?:Mr|Mrs|Ms|Miss|Master|Baby|Smt|Shri)\\.?";
const L = "(?<![\\p{L}\\p{M}])";
const R = "(?![\\p{L}\\p{M}])";
/** Capitalised words that open a sentence, or stand where a name could. */
const NOT_NAMES =
  "doctor|dr|mother|father|wife|husband|patient|daughter|son|nurse|sister|brother|relative|mummy|papa|beta|beti|baby|child|both|all|the|this|that|these|those|he|she|they|we|you|i|it|and|but|or|for|give|take|yes|no|ok|okay|tab|tablet|tablets|cap|capsule|capsules|syp|syrup|inj|injection|drops|cream|gel|ointment|spray|inhaler|lotion|sachet|tonic|one|two|three|four|five|six|seven|eight|nine|ten|half|ek|do|teen|chaar|paanch|raat|subah|dopahar|shaam|din|roz|aaj|kal|ab|aur|haan|nahi|theek|dono|sab|sabko|isko|usko|unko|inko|iske|uske|jisko|kisko|kisi|aap|main|mera|meri|mere|unka|unki|uski|uska|dawai|goli|paani|khane|khana|dard|monday|tuesday|wednesday|thursday|friday|saturday|sunday|somvar|mangalvar|budhvar|guruvar|shukravar|shanivar|ravivar|itvar|january|february|march|april|may|june|july|august|september|october|november|december|morning|night|evening|afternoon|today|tomorrow|now|then|also|after|before|with|without|if|when|every|daily|next|review|come|start|stop|continue|same|only|rx|adv|bp|ecg|cbc|ors|sugar|water|milk|food|rest|steam|weight|age|name|naam|umar|report|test|x|hospital|surgery|twins|weeks|days|months|years|on|in|at|to|of|from|by|till|until|last|her|his|your|my|our|please|use|apply|put|wash|drink|avoid|not|new|old|left|right|temp|temperature|pulse|hb|spo2|day|bed|room|grade|stage|category|dose|platelets|platelet|wbc|tsh|creatinine|crp|esr|inr|height|ht|wt|visit|case|pt|token|class|level|score|eat|walk|do|get|keep|call|bring|no|nurse|teacher|maam|sir|madam|ji|sirf|phir|agar|jab|christmas|diwali|holi|eid|india|english|hindi|tamil";
const isName = (words: string, isMedicine: (w: string) => boolean) =>
  words.split(/\s+/).every((w) => !find(plain(w), NOT_NAMES)) && !conceptsIn(words).length && !isMedicine(words) && !isMedicine(words.split(/\s+/)[0]);
const letters = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{M}]/gu, "");
/** "Dev" and "Devansh" are one child, and "Isha" and "Ishan" given side by side are two. */
const alike = (a: string, b: string, exact: boolean) => letters(a) === letters(b) || letters(a) === letters(b.split(/\s+/)[0]) || letters(b) === letters(a.split(/\s+/)[0]) || (!exact && a.length >= 3 && b.length >= 3 && (letters(a).startsWith(letters(b)) || letters(b).startsWith(letters(a))));

const manly = (title: string) => (/^(?:mr(?!s)|master|shri)/i.test(title) ? "M" : /^(?:mrs|ms|miss|smt)/i.test(title) ? "F" : null);
const kinSex = (k: Kin | null): "M" | "F" | null => (k && ["son", "father", "husband", "brother", "grandfather"].includes(k) ? "M" : k && ["daughter", "mother", "wife", "sister", "grandmother"].includes(k) ? "F" : null);

const AGE = "(?:\\s*(?:is|hai|,|ji|age|aged|umar)\\s*)*\\s*,?\\s*(\\d{1,3}(?:\\.\\d)?)(?!\\s*(?:mg|ml|mcg|%|x|\\d|times|days|din|weeks|drops|tab|units?))(?:\\s*(kg|kgs|kilos?))?";

/** Everybody the words introduce, in the order they first come up. `isMedicine` keeps "Telma, 40" out. */
export function peopleIn(said: string[], isMedicine: (w: string) => boolean, patient: string | null = null): Person[] {
  const out: Person[] = [];
  const meet = (raw: string, i: number, more: Partial<Person>) => {
    const title = new RegExp(`^(${TITLE})\\s+`, "u").exec(raw)?.[1] ?? "";
    // "Give Arjun Ambrodil" is one name and one medicine.
    const name = raw.replace(new RegExp(`^${TITLE}\\s+`, "u"), "").trim().split(/\s+/).filter((w) => !find(plain(w), NOT_NAMES)).filter((w, k) => k === 0 || !isMedicine(w)).join(" ");
    if (!name || !isName(name, isMedicine)) return;
    const sex = manly(title) ?? kinSex(more.kin ?? null);
    // Mr and Mrs Rao share a name and are two people.
    const same = out.find((p) => alike(p.name, name, true) && !(sex && p.sex && sex !== p.sex));
    const known = !!(title && !/^baby/i.test(title)) || !!more.known || !!more.kin || !!more.age || !!more.kg;
    if (!same) out.push({ name, sex: null, age: null, kg: null, kin: null, first: i, ...more, ...(sex ? { sex } : {}), known });
    else Object.assign(same, { age: same.age ?? more.age ?? null, kg: same.kg ?? more.kg ?? null, kin: same.kin ?? more.kin ?? null, sex: same.sex ?? sex, known: same.known || known });
  };
  const patterns: [RegExp, (m: RegExpMatchArray, i: number) => void][] = [
    [new RegExp(`${L}(?:I am|I'm|my name is|this is|[Mm]ain|[Mm]era naam)\\s+((?:${TITLE}\\s+)?${N})(?:${AGE})?`, "gu"), (m, i) => meet(m[1], i, { known: true, ...number(m[2], m[3]) })],
    [new RegExp(`${L}(${KIN_LATIN})\\s+(?:is\\s+|hai\\s+|ka naam\\s+|named\\s+)?(${N})(?:${AGE})?`, "gu"), (m, i) => meet(m[2], i, { kin: kinWord(m[1]) ?? null, ...number(m[3], m[4]) })],
    [new RegExp(`${L}(${TITLE}\\s+${N})(?:${AGE})?`, "gu"), (m, i) => meet(m[1], i, number(m[2], m[3]))],
    [new RegExp(`${L}(${N})${AGE}`, "gu"), (m, i) => meet(m[1], i, number(m[2], m[3]))],
    [new RegExp(`${L}(?:[Ff]or|[Gg]ive)\\s+(${N})(?=\\s*,|\\s+(?:\\d|\\p{Lu}|a |some |the |her |his ))`, "gu"), (m, i) => meet(m[1], i, {})],
    [new RegExp(`${L}(${N})(?:\\s+ji)?\\s*,\\s*(?:you|aap|tum)${R}`, "gu"), (m, i) => meet(m[1], i, {})],
    [new RegExp(`${L}(${N})(?:\\s+ji)?\\s+(?:ko|ke liye)${R}`, "gu"), (m, i) => meet(m[1], i, {})],
  ];
  const number = (n: string | undefined, kilo: string | undefined): Partial<Person> => (!n ? {} : kilo ? { kg: Number(n) } : Number(n) <= 110 ? { age: Number(n) } : {});
  for (const [i, s] of said.entries()) {
    const text = s.replace(/^\s*\p{L}[\p{L} .'-]{0,20}:\s*/u, (label) => " ".repeat(label.length));
    for (const [re, take] of patterns) for (const m of text.matchAll(re)) take(m, i);
    // "Her brother Dev has it, he is 4", "Nisha ko bukhar hai, 7 saal ki hai, 21 kilo".
    const last = out.filter((p) => p.first <= i && new RegExp(`${L}${p.name}${R}`, "u").test(text)).at(-1);
    const he = last && /(?<!\p{L})(?:he|she)(?:'s| is)\s+(?:only\s+)?(\d{1,3})(?!\s*(?:kg|kilo|days|weeks))|(?<![\p{L}\d])(\d{1,2})\s*(?:saal|years?|yrs?)(?!\p{L})(?!\s+(?:se|since|ago))/iu.exec(text);
    if (last && he) Object.assign(last, { age: last.age ?? Number(he[1] ?? he[2]), known: true });
    const kilos = last && /(?<![\p{L}\d])(\d{1,3}(?:\.\d)?)\s*(?:kg|kgs|kilos?)(?!\p{L})/iu.exec(text);
    if (last && kilos && out.filter((p) => new RegExp(`${L}${p.name}${R}`, "u").test(text)).length === 1) Object.assign(last, { kg: last.kg ?? Number(kilos[1]), known: true });
  }
  // "How is Meera's cough?" "Meera is fine." A capitalised word that does things in two sentences is somebody.
  const spoken = said.map((s) => s.replace(/^\s*\p{L}[\p{L} .'-]{0,20}:\s*/u, ""));
  const doing = new RegExp(`${L}(\\p{Lu}[\\p{Ll}\\p{M}]+)(?:['’]s|\\s+(?:ji\\s+)?(?:is|has|can|should|will|needs|was|had|ab|theek|bhi|ka|ki|ke|ko|kaisa|kaisi|ne))${R}`, "gu");
  for (const [i, s] of spoken.entries()) for (const m of s.matchAll(doing)) if (isName(m[1], isMedicine) && spoken.filter((x) => new RegExp(`${L}${m[1]}${R}`, "u").test(x)).length > 1) meet(m[1], i, { known: true });
  // The one the visit is about may only ever be called by name.
  if (patient && isName(patient.replace(new RegExp(`^${TITLE}\\s+`, "u"), ""), isMedicine)) meet(patient, said.length - 1, { known: true });
  // A name said before it was introduced, as in "How is Meera's cough?", counts from there.
  for (const p of out) {
    const at = said.findIndex((s) => new RegExp(`${L}${p.name}${R}`, "u").test(s.replace(/^\s*\p{L}[\p{L} .'-]{0,20}:/u, "")));
    if (at >= 0) p.first = Math.min(p.first, at);
  }
  return out.map((p, i) => ({ p, i })).sort((a, b) => a.p.first - b.p.first || position(said[a.p.first], a.p.name) - position(said[b.p.first], b.p.name) || a.i - b.i).map(({ p }) => p);
}
const position = (s: string, name: string) => s.indexOf(name);

const TAKE = /(?<!\p{L})(?:take|takes|taking|have|use|need|needs|start|lo|lena|leni|lijiye|lein|khao|khana|khaiye)(?!\p{L})/iu;
const GIVE = /(?<!\p{L})(?:give|giving|dena|dijiye|de do|pilana|pila|khilana|khila|lagana|laga|bring|come|call|keep)(?!\p{L})/iu;
/** Who an order names, by one of the known names, nearest to the medicine. `text` is what stands around the medicine and `at` where it is. */
export function namedFor(text: string, at: Range, people: Person[]): { person: Person; start: number } | null {
  const hits: { person: Person; start: number; end: number }[] = [];
  for (const person of people) {
    const title = person.sex === "M" ? "(?:Mr|Master|Shri)" : person.sex === "F" ? "(?:Mrs|Ms|Miss|Smt)" : "(?:Baby)";
    const twin = people.some((p) => p !== person && alike(p.name, person.name, true));
    const name = `${twin ? `${title}\\.?\\s+` : `(?:${TITLE}\\s+)?`}${person.name.split(/\s+/)[0]}${person.name.split(/\s+/).slice(1).map((w) => `(?:\\s+${w})?`).join("")}`;
    const re = new RegExp(`${L}(?:(?:[Ff]or|[Gg]ive|[Tt]o)\\s+)?(${name})(?:\\s+ji)?(\\s*,\\s*(?:\\d{1,3}\\s*(?:kg|kilos?|years?|yrs?|saal)?\\s*,?\\s*)?|\\s*:|\\s+(?:ko|ke liye|ka|ki|ke|needs?|should|must|can|takes?|has to|will|also|bhi|\\d)(?!\\p{L})|\\s+)`, "gu");
    for (const m of text.matchAll(re)) {
      const lead = /^(?:for|give|to)\s/i.test(m[0]);
      const end = m.index + m[0].length;
      // "Lata, you give Vivaan ..." speaks to Lata about somebody else.
      if (!lead && /^\s*,/.test(m[2])) {
        const verb = text.slice(end).split(/[.;!?।]/)[0];
        const [t, g] = [verb.search(TAKE), verb.search(GIVE)];
        if (g >= 0 && (t < 0 || g < t)) continue;
      } else if (!lead && /^\s+$/.test(m[2])) continue;
      if (/(?<!\p{L})(?:ask|tell|call|bring|not|like)\s+$/iu.test(text.slice(0, m.index))) continue;
      hits.push({ person, start: m.index, end });
    }
  }
  const before = hits.filter((h) => h.end <= at.start + 1).sort((a, b) => b.start - a.start)[0];
  const after = hits.filter((h) => h.start >= at.end && /^(?:for|give|to)\s/i.test(text.slice(h.start))).sort((a, b) => a.start - b.start)[0];
  return before ?? after ?? null;
}

/** "Both of us", "dono ko bukhar hai": two people are ill, so an order that names nobody is nobody's yet. */
export const bothIll = (said: string[]) =>
  said.some((s) => !/[?？]\s*$/.test(s) && /(?<!\p{L})(?:both of us|we are both|we both|both (?:my |the |our )?(?:kids|children|sons|daughters|boys|girls)|both (?:are|have|got)|hum dono|dono ko (?:hi )?(?:hai|dikhana|bukhar|khaansi|khansi|sardi|khujli|dast|ulti)|dono bachch\p{L}*|naanga rendu perum|rendu perukkum)(?!\p{L})|हम दोनों|दोनों को|दोनों बच्च/iu.test(s));
export const samePerson = (a: string, b: string) => alike(a.replace(new RegExp(`^${TITLE}\\s+`, "u"), ""), b.replace(new RegExp(`^${TITLE}\\s+`, "u"), ""), false);
