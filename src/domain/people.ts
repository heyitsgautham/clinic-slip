// Who an order is for, by its own words. "Prabhu, you take amoxicillin" once printed on his wife's sheet with no question.
// The reader may say whose page it is, and may miss that a second person came into the visit. This file reads only the words.

import type { Evidence, ProposedMedicine, Segment } from "./types";
import { conceptsIn, headersIn, NOT_A_NAME } from "./concepts";
import { sentence, type Source } from "./facts";
import { EVERYDAY, type MedicineList } from "./medicines";
import { ILLNESS, NOBODY_WORDS } from "./nobody";
import { mentionsIn } from "./orphans";
import { parseFood, parseTiming, WEEKDAYS } from "./parse";
import { find, key, plain, tokens } from "./text";
import { BODY, GRAMMAR } from "./whole";

/** `kin` is a relation. `of` says whose: "my father" is often the patient, and "her brother" never is. */
export type Named = { name?: string; title?: string; kin?: string; of?: "speaker" | "patient"; age?: number; kg?: number; sex?: "F" | "M"; /** Only the place of the word says it is a name, as in "for Tara". Enough to tell two people apart, and never printed as the patient's name. */ weak?: boolean };

const TITLE = "Mr|Mrs|Ms|Miss|Master|Baby|Smt|Shri|Sri";
const NAME = "[A-Z][a-z]+(?: (?!(?:And|For|Is|Has)\\b)[A-Z][a-z]+)?";
/** Relations in every script the page hears, as a word and as "to him": "pati", "पति को", "கணவருக்கு". A child is not here, because a parent often speaks for one. */
const KINS: [string, string, "F" | "M"][] = [
  ["husband", "husband|pati|पति|kanavar|kanavarukku|கணவர்|கணவருக்கு", "M"],
  ["wife", "wife|patni|biwi|पत्नी|बीवी|manaivi|manaivikku|மனைவி|மனைவிக்கு", "F"],
  ["brother", "brother|bhai|bhaiya|भाई|thambi|thambikku|annan|annanukku|தம்பி|தம்பிக்கு|அண்ணன்|அண்ணனுக்கு", "M"],
  ["sister", "sister|behen|bahan|behan|didi|बहन|दीदी|thangai|thangaikku|akka|akkavukku|தங்கை|தங்கைக்கு|தங்கச்சிக்கு|அக்கா|அக்காவுக்கு", "F"],
  ["father", "father|dad|papa|pitaji|पापा|पिताजी|पिता|appa|appavukku|அப்பா|அப்பாவுக்கு", "M"],
  ["mother", "mother|mom|mummy|mummyji|maa|मम्मी|मां|माँ|amma|ammavukku|அம்மா|அம்மாவுக்கு", "F"],
];
const ALL_KIN = KINS.map(([, w]) => w).join("|");
const kinOf = (w: string) => KINS.find(([, words]) => find(` ${plain(w).trim()} `, words))?.[0];
const sexOf = (w?: string) => (!w ? undefined : /^(?:mrs|ms|miss|smt|daughter|beti)$/i.test(w) ? ("F" as const) : /^(?:mr|master|shri|sri|son|beta)$/i.test(w) ? ("M" as const) : KINS.find(([k]) => k === w)?.[2]);
const YOU = "you|your|aap|aapko|aapke|tum|tumko|take";

/** Every person the visit names, with what was said of them. A medicine, a weekday or a common word is no name. */
export function peopleIn(segments: Segment[], list: MedicineList): Named[] {
  const out: Named[] = [];
  const add = (said: Named) => {
    const p = { ...said, ...(said.name ? { name: unbent(said.name.trim()) } : {}) };
    const name = p.name;
    if (name && !isName(name, list)) return;
    const old = out.find((x) => same(x, p));
    if (old && !p.weak) old.weak = undefined;
    if (old) Object.assign(old, Object.fromEntries(Object.entries(p).filter(([k, v]) => k !== "weak" && v !== undefined && old[k as "name"] === undefined)));
    else out.push({ ...p, sex: p.sex ?? sexOf(p.title) ?? sexOf(p.kin) });
  };
  const age = (x?: string) => (x && Number(x) > 0 && Number(x) <= 110 ? Number(x) : undefined);
  const kinWord = "husband|wife|son|daughter|brother|sister|father|mother|baby|child|pati|patni|beta|beti|bhai|behen|papa|mummy";
  const [kinDeva, kinTamil] = [/[\u0900-\u097F]/, /[\u0B80-\u0BFF]/].map((script) => `${ALL_KIN.split("|").filter((w) => script.test(w)).join("|")}|बेटा|बेटी|பையன்|பொண்ணு`);
  for (const { text, source } of segments) {
    if (source === "photo") continue;
    const each = (body: string, take: (m: RegExpMatchArray) => Named) => { for (const m of text.matchAll(new RegExp(body, "gu"))) add(take(m)); };
    for (const h of headersIn(text)) if (h.name) add({ name: h.name, age: h.ageYears, sex: h.sex });
    each(`\\b([Mm]y|[Hh]er|[Hh]is|[Yy]our|[Tt]he|[Mm]era|[Mm]eri|[Mm]ere|[Uu]ska|[Uu]ski|[Uu]ske) (${kinWord})(?:'s name is|,| is| named)? (${NAME})(?:,? (?:is |he is |she is )?(\\d{1,3})\\b(?! ?(?:mg|kg|ml|days?|weeks?|months?)))?`, (m) => ({ name: m[3], kin: kinOf(m[2]) ?? "child", of: /^(?:her|his|your|usk)/i.test(m[1]) ? "patient" : "speaker", age: age(m[4]) }));
    each(`\\b(?:I am|I'm|[Mm]y name is|[Mm]era naam) (${NAME})(?:,? (\\d{1,3})\\b)?`, (m) => ({ name: m[1], age: age(m[2]) }));
    each(`\\b(${TITLE})\\.? (${NAME})(?:,? (\\d{1,3})\\b(?! ?(?:mg|kg|ml|days?)))?`, (m) => ({ title: m[1], name: m[2], age: age(m[3]) }));
    each(`\\b(${NAME}) is (\\d{1,2})(?= and |[.,\\n]|$| years?| yrs?)`, (m) => ({ name: m[1], age: age(m[2]) }));
    each(`\\b[Ff]or (${NAME}),? (\\d{1,3}(?:\\.\\d)?) ?(kg|kgs|kilos?|years?|yrs?|y)\\b`, (m) => ({ name: m[1], ...(/^k/i.test(m[3]) ? { kg: Number(m[2]) } : { age: age(m[2]) }) }));
    // "Yes for Tara", "Give Dev", "Tara can stop her zinc", "Dev ko": a name in the place of a person.
    each(`\\b(?:[Ff]or|[Gg]ive) (${NAME})(?![\\p{L}])`, (m) => ({ name: m[1], weak: true }));
    each(`(?:^|[.?!\\n:] *)(${NAME}) (?:can|should|must|needs|will|ko|ke liye|ji)\\b`, (m) => ({ name: m[1], weak: true }));
    each(`\\b(${NAME}) (?:ko|ke liye)\\b`, (m) => ({ name: m[1], weak: true }));
    each(`(?:^|[.?!\\n:] *)(${NAME})(?: ji)?, (?:${YOU})\\b`, (m) => ({ name: m[1] }));
    each("(?:^|[.?!।\\n:] *)([\\u0900-\\u097F]{2,}|[\\u0B80-\\u0BFF]{2,})(?: जी)?, (?:आप|आपको|நீங்க|நீங்கள்|உங்களுக்கு)(?= )", (m) => ({ name: m[1] }));
    each(`(उसके|उसकी|उसका|इसके|इसकी|मेरे|मेरी|मेरा) (${kinDeva}) ([\\u0900-\\u097F]{2,})`, (m) => ({ name: m[3], kin: kinOf(m[2]) ?? "child", of: m[1].startsWith("म") ? "speaker" : "patient" }));
    each(`(அவளோட|அவனோட|அவரோட|என்னோட|என்) (${kinTamil}) ([\\u0B80-\\u0BFF]{2,})`, (m) => ({ name: m[3], kin: kinOf(m[2]) ?? "child", of: m[1].startsWith("எ") ? "speaker" : "patient" }));
    each("(?:मेरा नाम|नाम|என் பெயர்|பெயர்|நான்) ([\\u0900-\\u097F]{2,}|[\\u0B80-\\u0BFF]{2,})(?=[ ,.।]|$)", (m) => ({ name: m[1] }));
    each("(?<![\\u0900-\\u097F])([\\u0900-\\u097F]{2,}) (?:को|के लिए)(?= )", (m) => ({ name: m[1], weak: true }));
  }
  // "isha four years sixteen kilo ... rohan seven years", "aarav paanch saal ka aur myra aath saal ki", "பிரியாவுக்கு ஆறு வயசு, கார்த்திக்கு ஒன்பது வயசு".
  // One of these may be anything. Two different ones are two people.
  const aged = segments.filter((s) => s.source !== "photo").flatMap(({ text }) => {
    const t = tokens(text);
    return t.flatMap((x, i) => {
      if (x.n !== undefined || x.c.length < 3 || !/\p{L}/u.test(x.c) || t[i + 1]?.n === undefined || !find(` ${t[i + 2]?.c ?? ""} `, "years?|yrs?|y|saal|sal|साल|வயசு|வயது|வருஷம்|male|female|m|f|पुरुष|महिला|ஆண்|பெண்")) return [];
      const name = text.slice(x.start, x.end);
      const kilo = t[i + 3]?.n !== undefined && find(` ${t[i + 4]?.c ?? ""} `, "kg|kgs|kilos?|किलो|கிலோ") ? t[i + 3].n : undefined;
      return isName(name, list) && !find(` ${x.c} `, NOT_AGED) ? [{ name, age: t[i + 1].n, kg: kilo }] : [];
    });
  });
  if (new Set(aged.map((p) => key(p.name))).size > 1) aged.forEach(add);
  // "prakash you take azithral ... sudha you take ascoril", "aarav ko ... myra ko": the first word of a sentence, spoken to twice.
  const called = segments.filter((s) => s.source !== "photo").flatMap(({ text }) => text.split(/(?<=[.?!।\n])\s+|\n/).flatMap((x) => {
    const t = tokens(x.replace(/^\s*[\p{L} .]{2,20}:\s*/u, "")).filter((w) => /[\p{L}\p{N}]/u.test(w.c));
    const said = x.replace(/^\s*[\p{L} .]{2,20}:\s*/u, "");
    if (!t[0] || t[0].n !== undefined || t[0].c.length < 3 || !find(` ${t.slice(1, 3).map((w) => w.c).join(" ")} `, "(?<=^ )(?:(?:ji|जी) )?(?:you|aap|ko|आप|को|நீங்க|நீங்கள்)") && !/[\u0B80-\u0BFF]{2,}க்கு$/.test(t[0].c)) return [];
    const name = said.slice(t[0].start, t[0].end);
    return isName(name, list) && !find(` ${t[0].c} `, NOT_AGED) ? [{ name, weak: true }] : [];
  }));
  if (new Set(called.map((p) => key(p.name))).size > 1) called.forEach(add);
  return out;
}
/** Words before "two years" that are nobody. */
const NOT_AGED = "since|last|past|about|from|almost|nearly|around|age|aged|umar|umr|उम्र|vayasu|female|male|old|diabetic|smoker|pichhle|pichle|पिछले|karib|लगभग|kareeb|pain|dard|problem|takleef|bimari|disease|surgery|operation|after|before|every|over|under|till|until|married|शादी|वह|यह|மேல|கடந்த";
const NOBODY = new Set(NOBODY_WORDS.split("|").map((w) => plain(w).trim()));
function isName(name: string, list: MedicineList): boolean {
  const words = name.split(/\s+/);
  const s = plain(name);
  // "करने के लिए", "सोने को": a verb.
  if (/ने$/.test(name)) return false;
  return key(name).length > 1 && !words.some((w) => NOT_A_NAME.test(w) || find(plain(w), `${GRAMMAR}|${EVERYDAY}|${BODY}|${ALL_KIN}|${WEEKDAYS}`) || NOBODY.has(plain(w).trim()) || ILLNESS.test(plain(w).trim())) && !conceptsIn(name).length && !parseTiming(name).value && !parseFood(name).value && !find(s, "\\d+") && !list.exact(name).length && !mentionsIn(name, list).some((m) => m.sure);
}

/** One name in both, and nothing that tells them apart: Mr Rao is not Mrs Rao. */
export function same(a: Named, b: Named): boolean {
  if (!a.name || !b.name) return !a.name && !b.name && a.kin === b.kin;
  const [x, y] = [a, b].map((p) => p.name!.split(/\s+/).map(key).filter(Boolean));
  if (!x.some((w) => y.includes(w))) return false;
  const [s, t] = [a, b].map((p) => p.sex ?? sexOf(p.title) ?? sexOf(p.kin));
  // Two different people of one family name: "Mr Rao" and "Mrs Rao".
  return !(s && t && s !== t) && !(a.age && b.age && Math.abs(a.age - b.age) > 1);
}

type For = { who: Named; at: Evidence };
/** The person an order speaks to or of: "Give Dev", "For Rahul, 28 kg", "Mr Rao 60 needs", "Prabhu, you take", "amoxicillin for Prabhu". */
export function addressedBy(name: Evidence, src: Source, people: Named[], list: MedicineList): For | null {
  const text = src.segments[src.at.get(name.segmentId)!].text;
  const met = mentionsIn(text, list).filter((m) => m.sure);
  const s = sentence(text, name.start, name.end);
  const from = Math.max(s.start, ...met.filter((m) => m.end <= name.start && m.start >= s.start).map((m) => m.end));
  const to = Math.min(s.end, ...met.filter((m) => m.start >= name.end).map((m) => m.start));
  const lead = text.slice(from, name.start);
  const hits = (part: string, base: number, before: string): For[] => people.flatMap((who) => {
    if (!who.name) return [];
    const first = who.name.split(/\s+/)[0];
    const one = new RegExp(`${before}((?:(?:${TITLE})\\.? )?${spelt(who.name)}|(?:(?:${TITLE})\\.? )?${spelt(first)})(?![\\p{L}\\p{M}])`, "gu");
    return [...part.matchAll(one)].filter((m) => { const title = new RegExp(`^(${TITLE})\\b`).exec(m[1])?.[1]; return !(title && who.sex && sexOf(title) && sexOf(title) !== who.sex); }).map((m) => ({ who, at: { segmentId: name.segmentId, start: base + m.index + m[0].indexOf(m[1]), end: base + m.index + m[0].length } }));
  });
  // The hits come person by person, so the nearest name is found by where it stands.
  const near = hits(lead, from, "(?<![\\p{L}])").sort((a, b) => a.at.start - b.at.start).at(-1) ?? hits(text.slice(name.end, to), name.end, "(?:for|to|give|ko) ")[0];
  if (near) return near;
  const kin = kinTold(plain(lead), true) ?? kinTold(plain(text.slice(name.end, to)), false);
  const size = SIZES.find(([, w]) => find(plain(`${lead} ${text.slice(name.end, to)}`), w))?.[0];
  if (kin ?? size) return { who: { kin: kin ?? size }, at: { segmentId: name.segmentId, start: s.start, end: name.end } };
  // "For Rahul, 28 kg. Cetirizine 5 mg at night."
  const before = /([^.?!।\n]+)[.?!।]\s*$/.exec(text.slice(0, s.start))?.[1] ?? "";
  if (/^\s*(?:and |now )?for /i.test(before) && before.trim().split(/\s+/).length <= 7 && !mentionsIn(before, list).some((m) => m.sure)) return hits(before, s.start, "(?:[Ff]or) ")[0] ?? null;
  return null;
}
/** Two children with no names: "bade ko atarax 10, chhote ko atarax syrup". */
const SIZES: [string, string][] = [
  ["older one", "for the (?:older|elder|bigger|big) (?:one|1|child|son|daughter|boy|girl|brother|sister)|(?:bade|badi|bada)(?: (?:wale|wali|bete|beti|bhai|bachche))? (?:ko|ke liye)|(?:बड़े|बड़ी|बडे|बडी)(?: (?:वाले|वाली|बेटे|बेटी))? (?:को|के लिए)|periyavanukku|periyavalukku|பெரியவனுக்கு|பெரியவளுக்கு"],
  ["younger one", "for the (?:younger|smaller|little|small) (?:one|1|child|son|daughter|boy|girl|brother|sister)|(?:chhote|chhoti|chhota|chote|choti)(?: (?:wale|wali|bete|beti|bhai|bachche))? (?:ko|ke liye)|(?:छोटे|छोटी)(?: (?:वाले|वाली|बेटे|बेटी))? (?:को|के लिए)|chinnavanukku|chinnavalukku|சின்னவனுக்கு|சின்னவளுக்கு"],
];
/** "Your husband should take", "husband ko", "for your wife", "उनके पति को", "அப்பாவுக்கு". */
function kinTold(words: string, before: boolean): string | undefined {
  const whose = "your|my|the|her|his|aapke|aapki|apne|apni|unke|unki|inke|inki|mere|meri|unga|ungal|en|आपके|आपकी|अपने|अपनी|उनके|उनकी|इनके|इनकी|मेरे|मेरी|உங்க|உங்கள்|என்";
  const to = `(?:for|give|to) (?:(?:${whose}) )?(${ALL_KIN})|(${ALL_KIN}) (?:ko|ke liye|को|के लिए|ku|kku)|((?:${ALL_KIN}))(?<=(?:kku|க்கு))`;
  const hit = find(words, before ? `${to}|(?:${whose}) (${ALL_KIN}) (?:should|can|must|needs|has to|will|to|also|too|takes?|bhi|भी)` : to);
  const word = hit?.slice(1).find(Boolean);
  return word ? kinOf(word) : undefined;
}
/** "பிரியாவுக்கு" is பிரியா, and "அருணுக்கு" is அருண்: Tamil puts "to" on the end of the name. */
const unbent = (name: string) => (/[\u0B80-\u0BFF]{2,}க்கும?்?$/.test(name) ? name.replace(/வுக்கு(?:ம்)?$/, "").replace(/ுக்கு(?:ம்)?$/, "்").replace(/க்கு(?:ம்)?$/, "") : name);
/** The name as it may stand in the text, with that ending or without it. */
const spelt = (name: string) => (/[\u0B80-\u0BFF]$/.test(name) ? `${esc(name.replace(/்$/, ""))}[\u0BCD\u0BC1]?(?:வுக்கு|க்கு)?(?:ம்)?` : esc(name));
const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

export type Page = {
  /** The person this page is for, when the words name one. */
  page: Named | null;
  /** True when the words name somebody other than the reader did. */
  instead: boolean;
  /** "அப்பாவுக்கு மூச்சு வாங்குது, எழுபது வயசு": the age said of the relation this page is for. */
  kinAge: { n: number; at: Evidence } | null;
  /** Orders said for somebody else, by their place in the reader's list. */
  others: Map<ProposedMedicine, For>;
  /** "Mr Rao 60 needs": the words that name this page's own patient beside an order. */
  own: Evidence[];
  /** Where the second person's orders begin, when none after them is for the first. */
  split: Evidence | null;
};

const YOU_TWO =
  "both of (?:you|them|us)|you both (?:have|are|take|need|should|must|can|will|apply|use|come|get|got)|(?:for|give) both(?: of them)?(?= $)|both (?:my |the |your )?(?:kids|children|sons|daughters|boys|girls|brothers|sisters)|(?:him|her) only|(?:aap|hum|ham|in|un|आप|हम|इन|उन) (?:dono|दोनों)|(?:dono|दोनों) (?:ko|को|bachch[a-z]*|bacch[a-z]*|बच्चों|बच्चे|log|लोग)|(?:rendu|irandu) per|(?:rendu|irandu|2|ரெண்டு|இரண்டு) (?:perum|perukkum|பேர்|பேரும்|பேருக்கும்|பேருக்கு|kuzhandhai[a-z]*|குழந்தைகளுக்கும்|குழந்தைக்கும்|pasangalukkum)";
/** "Both eyes" and "both tablets" are one patient's. */
const TWO_THINGS = "(?:dono|दोनों) (?:ko|को) (?:khan[ae]|khaane|खाने|खाना|nashte|नाश्ते|subah|सुबह|raat|रात|roz|रोज|lena|leni|lijiye|लेना|लेनी|लीजिए|continue|band|बंद|ek saath|saath|milake|milakar|mila|ek hi|एक साथ|साथ|मिला)|(?:dono|दोनों) (?:ko|को)(?= [^|]*(?:tablet|goli|dawa|dawai|eye|aankh|गोली|दवा|आंख))";
const RELATIVE = new RegExp(`^\\s*(?:husband|wife|mother|father|brother|sister|son|daughter|mother[- ]in[- ]law|father[- ]in[- ]law|pati|patni|maa|papa|bhai|behen|पति|पत्नी|माँ|मां|पिता|भाई|बहन|கணவர்|மனைவி|அம்மா|அப்பா|அண்ணன்|தம்பி|அக்கா|தங்கை)\\s*:(.*)$`, "iu");
const FOR_ME = "enakku|enakkum|எனக்கு|எனக்கும்|mujhe|mujhko|mereko|मुझे|मुझको|i have|i also have|i am having|i've got|i too have";

const ASKS_FOR_IT = "(?:de|likh) (?:do|dijiye|dijiyega|dena|dein)|(?:dawa|dawai|goli|medicine|tablet) (?:do|chahiye|dijiye)|(?:दे|लिख) (?:दो|दीजिए|देना)|चाहिए|(?:give|write) me|kudunga|குடுங்க|கொடுங்க|வேணும்";
/**
 * Where the words say two people are being seen: "both of you have scabies", or the wife says what she has herself.
 * Nothing here says whose an order is, so the page asks. Two blind tests found one person's medicine on the other's slip.
 */
export function twoPeople(segments: Segment[]): Evidence | null {
  for (const seg of segments) {
    if (seg.source === "photo") continue;
    let from = 0;
    for (const x of seg.text.split(/(?<=[.?!।\n])(?=\s)|\n/)) {
      const start = seg.text.indexOf(x, from);
      from = start + x.length;
      const words = plain(x);
      const spoke = RELATIVE.exec(x)?.[1];
      const herself = spoke && !/[?？]\s*$/.test(spoke) && find(plain(spoke), FOR_ME) && (conceptsIn(spoke).some((c) => c.concept.kind === "symptom" || c.concept.kind === "condition") || !!find(plain(spoke), ASKS_FOR_IT));
      if (herself || (find(words, YOU_TWO) && !find(words, TWO_THINGS))) return { segmentId: seg.id, start: start + x.length - x.trimStart().length, end: start + x.trimEnd().length };
    }
  }
  return null;
}

/** Whose page it is, and which orders were said for somebody else. */
export function pageOf(c: { medicines: ProposedMedicine[]; nameOf: (m: ProposedMedicine) => Evidence | null; reader: { name: string | null; words: string; age: number | null; sex: "F" | "M" | null }; recorded: string; /** Where the reader says a new patient began. */ newAt: Evidence | null; src: Source; list: MedicineList }): Page {
  const title = c.reader.name ? new RegExp(`(${TITLE})\\.? ${esc(c.reader.name.split(/\s+/)[0])}`).exec(c.reader.words)?.[1] : undefined;
  const reader: Named | null = c.reader.name ? { name: c.reader.name, title, age: c.reader.age ?? undefined, sex: c.reader.sex ?? sexOf(title) } : null;
  const recorded: Named | null = c.recorded.trim() ? { name: c.recorded.trim(), weak: true } : null;
  const people = peopleIn(c.src.segments, c.list);
  for (const known of [reader, recorded]) if (known && !people.some((p) => same(p, known))) people.push(known);
  const orders = c.medicines.map((m) => ({ m, at: c.nameOf(m) })).filter((x): x is { m: ProposedMedicine; at: Evidence } => !!x.at && c.src.segments[c.src.at.get(x.at.segmentId)!].source !== "photo").sort((a, b) => c.src.order(a.at) - c.src.order(b.at)).map((x) => ({ ...x, for: addressedBy(x.at, c.src, people, c.list) }));
  // "Prabhu, you take amoxicillin. Also paracetamol if fever": the second is his as well, up to the end of the line.
  for (const [i, o] of orders.entries()) {
    const last = orders[i - 1];
    if (o.for || !last?.for?.who.name || last.at.segmentId !== o.at.segmentId || /\n/.test(c.src.segments[c.src.at.get(o.at.segmentId)!].text.slice(last.at.end, o.at.start))) continue;
    o.for = last.for;
  }
  // "Both of us are ill." "You take Cetzine." "And you take Azithral": two people, and no name for either.
  const bothIll = c.src.segments.some((s) => s.source !== "photo" && find(plain(s.text), "both of us|we both|we are both|both have come|hum dono|dono ko (?:dikhana|bukhar|sardi|khansi)|हम दोनों|दोनों को (?:दिखाना|बुखार|सर्दी|खांसी)|(?:engal|enga|namma|எங்க|எங்கள்|நம்ம) (?:rendu|2|இரண்டு) (?:perukkum|perum|பேருக்கும்|பேரும்)"));
  if (bothIll) for (const o of orders.slice(1)) {
    const text = c.src.segments[c.src.at.get(o.at.segmentId)!].text;
    const s = sentence(text, o.at.start, o.at.end);
    if (!o.for && find(plain(text.slice(s.start, o.at.start)), "(?<=^ )(?:and|aur|phir|then|also|और|फिर|apram|appuram|அப்புறம்) (?:you|aap|आप|neenga|நீங்க|நீங்கள்)")) o.for = { who: { kin: "other person" }, at: { segmentId: o.at.segmentId, start: s.start, end: o.at.end } };
  }
  const named = orders.filter((o) => o.for?.who.name);
  const kept = (o: (typeof orders)[number]) => o.m.about !== "other" && !(c.newAt && c.src.order(o.for?.at ?? o.at) >= c.src.order(c.newAt));
  const mine = orders.filter(kept);
  const known = (p: Named) => people.find((x) => same(x, p));
  const named1 = mine.flatMap((o) => (o.for?.who.name ? [o.for.who] : []));
  // "Her brother Dev" is never the patient, even when his order comes first.
  const first = named1.find((p) => !known(p)?.kin) ?? named1.find((p) => known(p)?.of !== "patient") ?? null;
  // The reader took the second person's name for the page, and called that person's own medicine somebody else's.
  // "I am Sunita, brought my son Aarav": the reader named the child, and the child is the patient.
  const brought = !!reader && !!known(reader)?.kin && c.src.segments.some((x) => x.source !== "photo" && find(plain(x.text), "brought|bringing|laya|laaya|layi|laayi|laye|laaye|lekar aay[a-z]*|leke aay[a-z]*|le aay[a-z]*|लाया|लाई|लाए|लायी|लेकर|kootti[a-z]*|கூட்டி[^ ]*|அழைச்சு[^ ]*"));
  const instead = !brought && !!reader && !!first && !same(first, reader) && (mine.some((o) => o.for && same(o.for.who, reader))
    // "I am Naveen, and my wife is Asha": the first order is his, and so is the page.
    ? !known(first)?.kin && !!known(reader)?.kin
    : orders.some((o) => !kept(o) && o.for && same(o.for.who, reader)));
  const page = (instead ? first : reader) ?? (recorded && (named.some((o) => same(o.for!.who, recorded)) || !named.length) ? recorded : null) ?? first;
  const others = new Map<ProposedMedicine, For>();
  const speech = c.src.segments.filter((x) => x.source !== "photo").map((x) => x.text);
  const self = !!page?.name && speech.some((x) => new RegExp(`(?:I am|I'm|[Mm]y name is|[Mm]era naam|मेरा नाम|मैं|நான்|என் பெயர்) ${esc(page.name!.split(/\s+/)[0])}`).test(x));
  for (const o of mine) {
    if (!o.for) continue;
    const who = o.for.who;
    if (who.name ? (page ? !same(who, page) : known(who)?.of === "patient" || named1.some((p) => !same(p, who))) : notTheirs(who.kin!, o.at)) others.set(o.m, o.for);
  }
  /** "Your husband should take amoxicillin." It is for the patient when a wife has been telling about him, and for somebody else when she is the patient. */
  function notTheirs(kin: string, at: Evidence): boolean {
    if (kin === "other person") return true;
    // The first of the two is this page's, and the second is not.
    if (SIZES.some(([k]) => k === kin)) return orders.some((o) => c.src.order(o.at) < c.src.order(at) && !!o.for?.who.kin && o.for.who.kin !== kin && SIZES.some(([k]) => k === o.for!.who.kin));
    const his = page && known(page);
    if (his?.kin === kin && his.of !== "patient") return false;
    const before = c.src.segments.slice(0, c.src.at.get(at.segmentId)! + 1).filter((x) => x.source !== "photo").flatMap((x) => (x.id === at.segmentId ? x.text.slice(0, sentence(x.text, at.start, at.end).start) : x.text).split(/(?<=[.?!।\n])(?=\s)|\n/));
    const told = before.some((x) => find(plain(x), KINS.find(([k]) => k === kin)![1]) && !mentionsIn(x, c.list).some((m) => m.sure) && !find(plain(x), `(?:her|his|uske|uski|unke|unki|उसके|उसकी|அவனோட|அவளோட) (?:${KINS.find(([k]) => k === kin)![1]})`));
    const ill = before.some((x) => find(plain(x.replace(/^\s*[\p{L} .]{2,20}:\s*/u, "")), "i have|i've|i am having|i feel|i get|both of us|we both|we are both|we have|mujhe|mujhko|hum dono|humein|मुझे|हम दोनों|हमें|enakku|engalukku|எனக்கு|எங்களுக்கு"));
    return self || ill || !told;
  }
  const start = mine.findIndex((o) => others.has(o.m));
  const away = start > 0 && mine.slice(start).every((o) => others.get(o.m)?.who.name) ? others.get(mine[start].m)! : null;
  const full = page ? known(page) : undefined;
  const own = mine.flatMap((o) => {
    if (!o.for || others.has(o.m)) return [];
    // "For the older one Zentel 400": the page is his, and the words have done their work.
    if (!o.for.who.name) {
      const lead = c.src.segments[c.src.at.get(o.at.segmentId)!].text.slice(o.for.at.start, o.at.start);
      return SIZES.some(([k]) => k === o.for!.who.kin) && lead.trim().split(/\s+/).length <= 5 ? [{ ...o.for.at, end: o.at.start }] : [];
    }
    const text = c.src.segments[c.src.at.get(o.for.at.segmentId)!].text;
    const before = /(?:\b(?:for|give|now|and)\s+)*$/i.exec(text.slice(0, o.for.at.start))![0].length;
    const after = /^(?:,?\s*\d+(?:\.\d+)?(?:\s*(?:kg|kgs|kilos?|years?|yrs?|y))?(?=[\s,.]))*(?:,?\s*(?:needs|you|ji|should|can|has to|must)\b)?/i.exec(text.slice(o.for.at.end))![0].length;
    return [{ segmentId: o.for.at.segmentId, start: o.for.at.start - before, end: o.for.at.end + after }];
  });
  const kin = page?.name ? undefined : mine.find((o) => o.for?.who.kin && !others.has(o.m))?.for?.who.kin;
  const words = KINS.find(([k]) => k === kin)?.[1];
  const kinAge = !words ? null : c.src.segments.filter((x) => x.source !== "photo").flatMap((x) => x.text.split(/(?<=[.?!।\n])(?=\s)|\n/).flatMap((line) => {
    const t = tokens(line);
    const i = find(plain(line), words) ? t.findIndex((w, k) => w.n !== undefined && w.n > 0 && w.n <= 110 && !!find(` ${t[k + 1]?.c ?? ""} `, "years?|yrs?|saal|sal|साल|வயசு|வயது") && !find(` ${t[k + 2]?.c ?? ""} `, "se|से|ago|pehle|before|back|since")) : -1;
    const from = x.text.indexOf(line);
    return i < 0 ? [] : [{ n: t[i].n!, at: { segmentId: x.id, start: from + t[i].start, end: from + t[i + 1].end } }];
  }))[0] ?? null;
  return { kinAge, own, page: !page ? null : { ...full, ...Object.fromEntries(Object.entries(page ?? {}).filter(([, v]) => v !== undefined)) }, instead, others, split: away && lineFrom(away.at, mine[start].at, mine[start - 1].at, c.src) };
}
/** From the start of the sentence that names the person. Typed with no full stop, both orders are one sentence, and then from the name itself. */
function lineFrom(at: Evidence, name: Evidence, before: Evidence, src: Source): Evidence {
  const text = src.segments[src.at.get(name.segmentId)!].text;
  const s = sentence(text, at.start, name.end);
  const first = s.start + /^\s*/.exec(text.slice(s.start))![0].length;
  return { segmentId: name.segmentId, start: before.segmentId === name.segmentId && before.start >= first ? at.start : Math.min(at.start, first), end: name.end };
}
