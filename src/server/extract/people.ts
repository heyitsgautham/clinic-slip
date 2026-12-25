// Two people in one conversation: "I am Hema, 45, and my husband is Prabhu, 50." An order that names one of them is that
// person's and nobody else's. Names are found by the words around them, because no list holds every name.
import { conceptsIn } from "@/domain/concepts";
import { alike as likeness, find, isIndic, plain, sound } from "@/domain/text";
import { NOT_NAMES } from "@/domain/nobody";
import { takesIt, type Sight } from "./sights";
import { GIVE as GIVES, kinWord, KIN_LATIN, KIN_WORDS, type Kin } from "./whose";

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
  /** Came along with the patient: "main iski maa Sunita". */
  minder?: boolean;
  /** "Mera naam Salim hai, pachaas saal": speaks for themselves. */
  self?: boolean;
  /** Something says they are one of those being seen, and not only spoken to. */
  seen?: boolean;
  /** An age said of them may stand over their orders: "Rahul, nine years. Cetzine 5 ml." "Angioplasty two years. Telma 40" is no person. */
  heads?: boolean;
  /** "The older one" in place of a name. */
  label?: boolean;
};

const N = "\\p{Lu}[\\p{Ll}\\p{M}'’]+(?:\\s+\\p{Lu}[\\p{Ll}\\p{M}'’]+)?";
const TITLE = "(?:Mr|Mrs|Ms|Miss|Master|Baby|Smt|Shri)\\.?";
const L = "(?<![\\p{L}\\p{M}])";
const R = "(?![\\p{L}\\p{M}])";
const isName = (words: string, isMedicine: (w: string) => boolean) =>
  words.split(/\s+/).every((w) => !find(plain(w), NOT_NAMES) && (!kinWord(w.toLowerCase()) || /^anna$/i.test(w))) && !conceptsIn(words).length && !isMedicine(words) && !isMedicine(words.split(/\s+/)[0]);
const letters = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{M}]/gu, "");
/** "कबीर" and "kabir", "Meena" and "Mina": one name, however it was spelled. */
const oneSound = (a: string, b: string) => letters(a) === letters(b) || (sound(a) !== "" && (sound(a) === sound(b) || (isIndic(a) !== isIndic(b) && likeness(sound(a), sound(b)) >= 0.8)));
/** "Dev" and "Devansh" are one child, and "Isha" and "Ishan" given side by side are two. */
const alike = (a: string, b: string, exact: boolean) => oneSound(a, b) || letters(a) === letters(b.split(/\s+/)[0]) || letters(b) === letters(a.split(/\s+/)[0]) || (!exact && a.length >= 3 && b.length >= 3 && (letters(a).startsWith(letters(b)) || letters(b).startsWith(letters(a))));

const manly = (title: string) => (/^(?:mr(?!s)|master|shri)/i.test(title) ? "M" : /^(?:mrs|ms|miss|smt)/i.test(title) ? "F" : null);
const kinSex = (k: Kin | null): "M" | "F" | null => (k && ["son", "father", "husband", "brother", "grandfather"].includes(k) ? "M" : k && ["daughter", "mother", "wife", "sister", "grandmother"].includes(k) ? "F" : null);

const AGE = "(?:\\s*(?:is|hai|,|ji|age|aged|umar)\\s*)*\\s*,?\\s*(\\d{1,3}(?:\\.\\d)?)(?!\\s*(?:mg|ml|mcg|%|x|\\d|times|days|din|weeks|drops|tab|units?))(?:\\s*(kg|kgs|kilos?))?";

/** Everybody the words introduce, in the order they first come up. `isMedicine` keeps "Telma, 40" out. */
export function peopleIn(said: string[], isMedicine: (w: string) => boolean, patient: string | null = null, shown: Sight[][] = []): Person[] {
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
  // "Kishore Lal 45 M" and "Lal" are one man.
  const fullName = (word: string) => out.find((p) => p.name.split(/\s+/).some((w) => oneSound(w, word)))?.name ?? word;
  // "Hypertension ten years" has an age and nothing else, so an age or a weight alone makes nobody.
  const signs = (name: string) => shown.flat().filter((s) => s.name === name).reduce((n, s) => n + Number(s.age !== null) + Number(s.kg !== null) + Number(s.sexed) * 2 + Number(s.ill || s.to || s.intro || !!s.kin || !!s.call), 0);
  for (const [i, some] of shown.entries())
    for (const s of some) {
      const measured = (s.age !== null || s.kg !== null) && (signs(s.name) > 1 || (!!patient && patient.split(/\s+/).some((w) => oneSound(w, s.name))));
      if (s.label || !(measured || s.intro || s.kin || (s.ill && !s.gone) || s.call === "ji")) continue;
      meet(fullName(s.name), i, { known: true, age: s.age, kg: s.kg, kin: s.kin });
      const who = out.find((p) => p.name === fullName(s.name) || alike(p.name, s.name, true));
      // The model writes "Dinesh" where the visit says "dinesh", so where they come up is where they were seen.
      if (who) Object.assign(who, { first: Math.min(who.first, i), minder: who.minder || s.minder, self: who.self || (s.intro && !s.minder), heads: who.heads || measured, seen: who.seen || measured || (s.ill && !s.gone && !s.also) });
    }
  // "Rahul ko cetirizine", and nobody said who Rahul is. "Give X, give Y" needs two, because X may be any word at all.
  const flat = shown.flatMap((some, i) => some.map((s) => ({ s, i })));
  const gives = new Set(flat.filter(({ s }) => s.given === "give").map(({ s }) => letters(s.name)));
  // "விஜய்க்கு ..." in two sentences is somebody, though "காய்ச்சலுக்கு" once may be what it is for.
  const often = (name: string) => new Set(flat.filter(({ s }) => s.to && s.name === name).map(({ i }) => i)).size > 1;
  for (const { s, i } of flat) if (s.given === "to" || s.told || (s.to && !s.label && often(s.name)) || (s.given === "give" && gives.size > 1)) meet(fullName(s.name), i, {});
  // "Bade ko ..., chhote ko ...": one of them alone is any "small child", and "the second child" is never the only one.
  const said2 = new Set(flat.filter(({ s }) => s.label).map(({ s }) => s.label));
  if (said2.size > 1 || said2.has("second") || (said2.size && bothIll(said))) for (const { s, i } of flat) if (s.label && !out.some((p) => p.name === s.label)) out.push({ name: s.label, sex: null, age: s.age, kg: null, kin: null, first: i, known: true, seen: true, label: true });
  // A name said before it was introduced, as in "How is Meera's cough?", counts from there.
  for (const p of out) {
    const at = said.findIndex((s) => new RegExp(`${L}${p.name}${R}`, "iu").test(s.replace(/^\s*\p{L}[\p{L} .'-]{0,20}:/u, "")));
    const seen = shown.findIndex((some) => some.some((s) => !s.label && fullName(s.name) === p.name));
    p.first = Math.min(p.first, ...[at, seen].filter((i) => i >= 0));
  }
  // "அருணுக்கு" does not hold அருண் letter for letter, so the sight says where it stands.
  const position = (p: Person) => shown[p.first]?.find((s) => fullName(s.name) === p.name || s.label === p.name)?.start ?? said[p.first].indexOf(p.name);
  return out.map((p, i) => ({ p, i })).sort((a, b) => a.p.first - b.p.first || position(a.p) - position(b.p) || a.i - b.i).map(({ p }) => p);
}

const TAKE = /(?<!\p{L})(?:take|takes|taking|have|use|need|needs|start|lo|lena|leni|lijiye|lein|khao|khana|khaiye)(?!\p{L})/iu;
const GIVE = /(?<!\p{L})(?:give|giving|dena|dijiye|de do|pilana|pila|khilana|khila|lagana|laga|bring|come|call|keep)(?!\p{L})/iu;
/** Who an order names, by one of the known names, nearest to the medicine. `text` is what stands around the medicine and `at` where it is. */
export function namedFor(text: string, at: Range, everybody: Person[]): { person: Person; start: number } | null {
  // The rest are found by `sightFor`.
  const people = everybody.filter((p) => /\p{Lu}/u.test(p.name));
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

/** The same for people nobody wrote with a capital. `others` is whether somebody else already has an order. */
export function sightFor(text: string, at: Range, shown: Sight[], people: Person[], others: (p: Person) => boolean): { person: Person; start: number } | null {
  const whoIs = (s: Sight) => people.find((p) => (s.label ? p.label && p.name === s.label : !p.label && p.name.split(/\s+/).some((w) => alike(w, s.name, true))) || (!p.label && alike(p.name, s.name, true)));
  const hits = shown.flatMap((s) => { const person = whoIs(s); return person ? [{ s, person }] : []; });
  const isFor = ({ s, person }: (typeof hits)[number]) => {
    if (s.start >= at.end) return s.to && !s.ill && /^(?:for|give|to)\s|(?:ke liye|के लिए)\s*$/i.test(text.slice(s.start, s.end));
    if (s.ill) return !s.gone && (!s.also || others(person));
    if (s.to) return true;
    if (s.bare && s.call !== "you") return !person.minder && (!!person.seen || !!person.kin || !!person.self);
    if (s.call) {
      const next = hits.find((h) => h.s.start >= s.end && h.person !== person)?.s.start ?? text.length;
      const does = takesIt(text.slice(s.end, next).split(/[.;!?।]/)[0]);
      // "Sunita ji, ye syrup le lijiye, 5 ml pilana" is about the child.
      return does === "takes" ? !!person.seen || !GIVES.test(text.slice(s.end, next).split(/[.;!?।]/)[0]) : does === null && !person.minder && !!person.seen;
    }
    return !!person.heads;
  };
  const before = hits.filter((h) => h.s.end <= at.start + 1 && isFor(h)).sort((a, b) => b.s.start - a.s.start)[0];
  const after = hits.filter((h) => h.s.start >= at.end && isFor(h)).sort((a, b) => a.s.start - b.s.start)[0];
  const hit = before ?? after;
  return hit ? { person: hit.person, start: hit.s.start } : null;
}

const SICK = "hai|hain|dikhana|dikhane|bukhar|khaansi|khansi|sardi|zukam|khujli|dast|ulti|dard|है|हैं|दिखाना|दिखाने|बुखार|खांसी|खाँसी|सर्दी|जुकाम|खुजली|दस्त|उल्टी|दर्द";
const KIDS = "bachch\\p{L}*|bacch\\p{L}*|bete|beton|betiyon|betiyan|ladk\\p{L}*|बच्च[\\p{L}\\p{M}]*|बेट[\\p{L}\\p{M}]*";
const BOTH_ILL = new RegExp(
  `${L}(?:both of us|we are both|we both|both (?:my |the |our )?(?:kids|children|sons|daughters|boys|girls)|both (?:are|have|got)|(?:hum|ham|हम) (?:dono|दोनों)|dono (?:${KIDS})|दोनों (?:${KIDS})|(?:dono|दोनों) (?:beemar|bimar|बीमार)|dono ko (?:hi )?(?:${SICK})|दोनों को (?:ही )?(?:${SICK})|(?:naanga )?rendu perukkum|(?:naanga )?rendu perum (?:vandh|vand|sick)|rendu (?:kuzhandhai|pasang|ponnu)\\p{L}*|(?:ரெண்டு|இரண்டு) (?:பேருக்கும்|பேரையும்|குழந்தை[\\p{L}\\p{M}]*|பசங்க[\\p{L}\\p{M}]*|பொண்ணு[\\p{L}\\p{M}]*|பையன்[\\p{L}\\p{M}]*))${R}`,
  "iu",
);
/** "Inko bhi dekh lijiye", "please see my wife too": a second one to be seen. "Report bhi dekh lijiye" and "isko bhi" may be about a thing. */
const SEE_TOO = new RegExp(
  `${L}(?:(?:inko|unko|inhe|unhe|इनको|उनको|इन्हें|उन्हें|(?:${KIN_WORDS}) (?:ko|को)) (?:bhi|भी) (?:\\p{L}+ )?(?:dikhana|dikhane|dekh\\p{L}*|check kar\\p{L}*|दिखाना|दिखाने|देख[\\p{L}\\p{M}]*)|(?:see|check|examine) (?:him|her|them|my (?:${KIN_LATIN})) (?:too|also|as well)|(?:இவரை|இவளை|இவனை|இவங்களை|அவரை|அவங்களை|(?:மனைவி|கணவர|பையன|பொண்ண|குழந்தை|அம்மாவ|அப்பாவ)[\\p{L}\\p{M}]*)யும் (?:கொஞ்சம் )?(?:பாரு|பாக்க|பார்க்க|பாத்து)[\\p{L}\\p{M}]*)${R}`,
  "iu",
);
const ALSO_ILL = new RegExp(`${L}(?:(?:${KIN_WORDS}) (?:ko|को) (?:bhi|भी)|(?:inko|unko|इनको|उनको) (?:bhi|भी)(?! (?:de|do|dena|dijiye|दे|दो|देना|दीजिए)${R})|(?:my|her|his) (?:${KIN_LATIN}) (?:also|too)|(?:[\\p{L}\\p{M}]+(?:வு|னு|ரு|ளு|டி|பி|ண்ணு|ந்தை))க்கும்)${R}`, "iu");
const PAST = new RegExp(`${L}(?:thi|tha|the|had|was|last|pichhle|pichle|थी|था|थे|पिछले|இருந்தது|இருந்துச்சு|வந்தது|வந்துச்சு|போன)${R}`, "iu");
const ME_TOO = new RegExp(`${L}(?:mujhe bhi|mujhko bhi|mereko bhi|mere ko bhi|मुझे भी|मुझको भी|enakkum|எனக்கும்|i (?:also|too) (?:have|am|feel|got)|me too|i have (?:it|the same|\\p{L}+) too)${R}`, "iu");
const WE_BOTH = new RegExp(`${L}(?:both of us|we both|we are both|and i (?:both|have|are)|(?:hum|ham|हम) (?:dono|दोनों)|(?:aur|और) (?:main|mujhe|मैं|मुझे) (?:dono|दोनों)|naanga rendu per\\p{L}*|(?:நாங்க|எங்க) (?:ரெண்டு|இரண்டு) பேர[\\p{L}\\p{M}]*)${R}`, "iu");
const ORDERED = new RegExp(`${L}(?:lena|leni|lijiye|dena|dijiye|lagana|take|give|apply|लेना|लीजिए|देना|दीजिए|लगाना|लगाइए|சாப்பிடுங்க|குடுங்க|போடுங்க)${R}`, "iu");
/** "My roommate Farah and I both got it": the one who speaks is ill too. */
export const weBoth = (said: string[]) => said.some((s) => WE_BOTH.test(undotted(s)));
/** Two people are ill, so an order that names nobody is nobody's yet. "Dono bachchon ko Calpol dena" is an order for two. */
/** "ज़ुकाम" is written with a dot or without one. */
const undotted = (s: string) => s.normalize("NFKD").replace(/\u093C/g, "").normalize("NFC");
/** The sentence where a second one is to be seen too, or -1. What was ordered before it was the first one's. */
export const seenToo = (said: string[]) => said.findIndex((s) => !/[?？]\s*$/.test(s) && SEE_TOO.test(undotted(s)));
/** "Choti behen ko bhi hai doctor": the sentences that say somebody else has it now. */
/** "Mujhe bhi khaansi hai", from the parent who brought the child: "aap" from there on may be the parent. */
export const meToo = (said: string[]) => said.findIndex((s) => !/[?？]\s*$/.test(s) && ME_TOO.test(undotted(s)) && !PAST.test(undotted(s).slice(undotted(s).search(ME_TOO))));
export const alsoIll = (said: string[]) => said.flatMap((s, i) => (!/[?？]\s*$/.test(s) && ALSO_ILL.test(undotted(s)) && !PAST.test(undotted(s)) ? [i] : []));
export const bothIll = (said: string[]) =>
  said.some((raw) => {
    const s = undotted(raw);
    if (/[?？]\s*$/.test(s)) return false;
    const m = BOTH_ILL.exec(s);
    return (!!m && !ORDERED.test(s.slice(m.index + m[0].length).split(/[.;!?।,]/)[0].split(/\s+/).slice(0, 7).join(" ")));
  });
export const samePerson = (a: string, b: string) => alike(a.replace(new RegExp(`^${TITLE}\\s+`, "u"), ""), b.replace(new RegExp(`^${TITLE}\\s+`, "u"), ""), false);
