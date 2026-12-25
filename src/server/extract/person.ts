// Who the patient is: age, weight, name and sex from the words that were said, and where another patient's header starts.
import { conceptsIn } from "@/domain/concepts";
import { find, plain } from "@/domain/text";

const N = "\\d+(?:\\.\\d+)?";
const MONTHS = "month|months|mth|mths|mo|mos|mahine|mahina|mahino|maheene|महीने|महीना|महीनों|maasam|maasa|madham|மாசம்|மாதம்|மாத";
const WEEKS = "week|weeks|wk|wks|hafte|hafta|हफ्ते|हफ्ता|vaaram|vaara|வாரம்|வார";
const DAYS = "day|days|din|दिन|naal|நாள்";
const YEARS = "year|years|yr|yrs|y|saal|sal|baras|साल|बरस|वर्ष|vayasu|varusham|vayathu|வயசு|வயது|வருஷம்";

/** Ages the shared number list doesn't spell this way. "Saath" is sixty only before "saal", because it also means "with". */
const SPELLED: Record<string, number> = { unnees: 19, ikkees: 21, baees: 22, teyees: 23, paintees: 35, untalis: 39, chalees: 40, iktalis: 41, bayalis: 42, tetalis: 43, chavalis: 44, chauvalis: 44, chhiyalis: 46, saintalis: 47, adtalis: 48, unchas: 49, ikyavan: 51, bavan: 52, tirpan: 53, chauvan: 54, pachpan: 55, chhappan: 56, sattavan: 57, atthavan: 58, unsath: 59, iksath: 61, basath: 62, tirsath: 63, chausath: 64, painsath: 65, chhiyasath: 66, sadsath: 67, adsath: 68, unhattar: 69, ikhattar: 71, bahattar: 72, tihattar: 73, chauhattar: 74, chhihattar: 76, athhattar: 78, unasi: 79, ikyasi: 81, bayasi: 82, pachasi: 85, padhinonnu: 11, pannendu: 12, pannandu: 12, padhimoonu: 13, padhinaalu: 14, padhinanju: 15, padhinaaru: 16, padhinezhu: 17, padhinettu: 18, pathombodhu: 19, iruvadhu: 20 };
const digits = (words: string) => plain(words.replace(/[a-z]+/gi, (w) => String(SPELLED[w.toLowerCase()] ?? w)).replace(/\bsaath(?=\s+(?:saal|sal|baras))/gi, "60"));

/** "Nau mahine", "3 and a half years", "15, 1 5", "1 saal 3 mahine", in years. Null when no believable age is there. */
export function ageIn(words: string): number | null {
  // "8m old" is months and "45 M" is a man.
  const s = digits(words.replace(/(\d)\s*m\s*(?=old|\/?o\b)/gi, "$1 months ")).replace(new RegExp(`(${N}) and 0\\.5 `, "g"), (_, n: string) => `${Number(n) + 0.5} `);
  const parts = [...s.matchAll(new RegExp(`(?<= )(${N}) (?:(${YEARS})|(${MONTHS})|(${WEEKS})|(${DAYS}))(?= )`, "gu"))];
  const dated = parts.map((m) => Number(m[1]) / (m[2] ? 1 : m[3] ? 12 : m[4] ? 52.18 : 365.25));
  const bare = new RegExp(`(?<= )(${N})(?= )`).exec(s);
  // "One five" on its own is how fifteen gets repeated.
  const spelled = /^ (\d) (\d) $/.exec(s);
  const age = dated.length ? dated.reduce((a, b) => a + b, 0) : spelled ? Number(spelled[1] + spelled[2]) : bare ? Number(bare[1]) : null;
  return age !== null && age > 0 && age <= 120 ? age : null;
}

/** "81 kilos", "30 pounds", "2800 grams", in kilograms. */
export function weightIn(words: string): number | null {
  const s = digits(words).replace(new RegExp(`(${N}) and 0\\.5 `, "g"), (_, n: string) => `${Number(n) + 0.5} `);
  const m = new RegExp(`(?<= )(${N})(?: (lb|lbs|pound|pounds|पाउंड)| (g|gm|gms|gram|grams|ग्राम))?(?= )`, "u").exec(s);
  if (!m) return null;
  const kg = Number(m[1]) * (m[2] ? 0.45359 : m[3] ? 0.001 : 1);
  return kg >= 0.4 && kg <= 300 ? Math.round(kg * 10) / 10 : null;
}

const MALE = "m|male|man|boy|gentleman|mr|master|he|his|him|he's|ladka|aadmi|beta|bete|papa|pitaji|pita|husband|pati|son|father|brother|bhai|dada|dadaji|nana|uncle|purush|पुरुष|लड़का|आदमी|बेटा|बेटे|पापा|पिताजी|पति|भाई|appa|appavukku|paiyan|payyan|thatha|aambalai|அப்பா|பையன்|ஆண்|தாத்தா";
const FEMALE = "f|female|woman|lady|girl|mrs|ms|miss|she|her|she's|ladki|aurat|mahila|beti|mummy|mata|mataji|maa|wife|patni|daughter|mother|sister|behen|bahen|dadi|nani|aunty|madam|महिला|लड़की|औरत|बेटी|मम्मी|माताजी|माँ|मां|पत्नी|बहन|amma|ammavukku|ponnu|paatti|அம்மா|பொண்ணு|பெண்|பாட்டி|pregnant|garbhvati|गर्भवती";
const HAS_WIFE = "inki wife|unki wife|iski wife|his wife|inki patni|unki patni|inki biwi|unki biwi|इनकी पत्नी|उनकी पत्नी";
const HAS_HUSBAND = "inke husband|unke husband|iske husband|her husband|inke pati|unke pati|इनके पति|उनके पति";
/** The sex the model gave, when a word for it was said: near the patient's name or age, or "inki wife" anywhere in the visit. */
export const sexSaid = (sex: "F" | "M" | "other" | null | undefined, said: string, visit = "") => (sex === "M" && find(plain(visit), HAS_WIFE)) || (sex === "F" && find(plain(visit), HAS_HUSBAND)) || (sex === "M" && find(plain(said), MALE)) || (sex === "F" && find(plain(said), FEMALE)) || (sex === "other" && find(plain(said), "other|transgender|trans|third gender|अन्य")) ? sex : null;

const HE = "he|he's|his|him|beta|bete|son|boy|ladka|mr|master|paiyan|payyan|बेटा|बेटे|लड़का|பையன்";
const SHE = "she|she's|her|beti|daughter|girl|ladki|mrs|ms|miss|ponnu|बेटी|लड़की|பொண்ணு";
/** "Mera beta Kabir" and "she's 62 kilos", from the words about the patient. The label in "Mother: he's three" is not about them. */
export function sexIn(said: string): "M" | "F" | null {
  const words = plain(said.replace(/(^|[.\n]\s*)\p{L}[\p{L} .]{0,20}:/gu, "$1"));
  const [he, she] = [!!find(words, HE), !!find(words, SHE)];
  return he === she ? null : he ? "M" : "F";
}

const NOT_A_NAME = /^(?:patient|pt|baby|beta|beti|bete|child|kid|papa|mummy|maa|mata ?ji|amma|appa|sir|madam|doctor|dr|nurse|sister|bhaiya|uncle|aunty|bachch\p{L}*|he|she|inko|unka|mr|mrs|ms)$/iu;
/** The name without its title, or null when it is a doctor's, a relation or no name. `before` is what stands in front of it. */
export function nameSaid(words: string, before: string): string | null {
  const name = words.trim().replace(/^(?:mr|mrs|ms|miss|master|baby|shri|smt|kumari)\.?\s+/i, "").replace(/\s+(?:ji|जी)$/i, "").replace(/[.,;:।]+$/, "");
  if (!name || /\d/.test(name) || name.split(/\s+/).length > 4 || NOT_A_NAME.test(name)) return null;
  if (/^(?:dr|doctor)\b/i.test(name) || /(?:\bdr\.?|\bdoctor|डॉक्टर|डॉ\.?)\s*$/iu.test(before)) return null;
  return name;
}

const NAMED = [
  /\bname\s*(?::|-|is)\s*((?:mrs?\.?\s+|ms\.?\s+)?\p{Lu}[\p{L}\p{M}]+(?:\s+\p{Lu}[\p{L}\p{M}]+)?)/iu,
  /(?:inka|iska|unka|uska|patient ka)\s+naam\s+([\p{L}]+(?:\s+\p{Lu}\p{L}+)?)\s+hai/iu,
  /(?:इनका|इसका|उनका|मरीज़ का)\s+नाम\s+([\p{L}\p{M}]+)\s+है/u,
];
const AGED = /((?:[\p{L}\p{M}\d.]+\s+){1,2}(?:saal|mahine|साल|महीने)\s+(?:ke|ki|ka|के|की|का))(?:\s+(?:hain|hai|हैं|है))/iu;
const KILOS = /(?<!\p{L})(?:kg|kgs|kilo|kilos|kilogram\p{L}*|lb|lbs|pounds?|किलो|கிலோ)(?!\p{L})/iu;
const ASKS_WEIGHT = /(?<!\p{L})(?:weight|wt|wazan|vajan|vazan|edai|वजन|वज़न|எடை)(?!\p{L})/iu;
/** Another day's weight, a birth weight, a target, a change in it, or something to lift. */
const OTHER_WEIGHT =
  /(?<!\p{L})(?:last|earlier|before|previously|was|were|tha|thi|pehle|pahle|birth|born|paida|janm|lose|loses|losing|lost|gain\p{L}*|goes up|go up|went up|rise|rises|up by|down by|increase\p{L}*|reduce\p{L}*|kam|badh\p{L}*|ghat\p{L}*|target|should|lift\p{L}*|carry|carrying|uth\p{L}*|more than|less than|over|above|below|था|थी|पहले|कम|बढ़\p{L}*|जन्म|पैदा|उठा\p{L}*|pirakkum|குறை\p{L}*|பிறக்கும்)(?!\p{L})/iu;
/** Whether the kilos at `at` are what the patient weighs today. "68 kg earlier" and "don't lift 10 kg" are not. */
export function isTodays(sentence: string, at: number): boolean {
  const clause = [...sentence.matchAll(/[^,;:]+/gu)].find((m) => m.index <= at && at < m.index + m[0].length);
  const words = clause?.[0] ?? sentence;
  // "Weight seventy kilo was sixty six last year": what comes after is another weight, and this one is today's.
  const end = at - (clause?.index ?? 0) + (/^\S+/.exec(sentence.slice(at))?.[0].length ?? 0);
  const before = /^ (?:(?:it|he|she) )?(?:was|tha|था) \d+(?:\.\d+)? (?!(?:years?|yrs?|months?|weeks?|days?|saal|mahine|hafte|din) )/.test(plain(words.slice(end)).slice(0, 24));
  return !OTHER_WEIGHT.test(before ? words.slice(0, end) : words);
}
/** The name, age, sex and weight that stand in plain sight, for when the model leaves the patient out. */
export function personIn(said: string[]): { name: string | null; age: number | null; sex: "M" | "F" | null; weight: number | null; from: string[] } {
  const out: ReturnType<typeof personIn> = { name: null, age: null, sex: null, weight: null, from: [] };
  for (const [i, s] of said.entries()) {
    // "Weight?" and then "das kilo". Without the question, "do kilo aam" would do too.
    if (out.weight === null && KILOS.test(s) && !RELATION_ONLY.test(s) && isTodays(s, s.search(KILOS)) && (ASKS_WEIGHT.test(s) || (i > 0 && ASKS_WEIGHT.test(said[i - 1])))) {
      const kg = /(?:\S+\s+){0,3}\S*\s*(?:kg|kgs|kilo|lb|pound|किलो|கிலோ)\p{L}*/iu.exec(s);
      out.weight = kg && weightIn(kg[0]);
      if (out.weight !== null) out.from.push(s);
    }
    const header = headerIn(s);
    const name = NAMED.map((re) => re.exec(s)).find((m) => m);
    const aged = !RELATION.test(s) ? AGED.exec(s) : null;
    if (!header && !name && !aged) continue;
    // "Ramesh 50 M", and never "Cough 50 M".
    const front = header && /^\s*(\p{Lu}\p{L}+(?:\s+\p{Lu}\p{L}+){0,2})[\s,]*$/u.exec(s.slice(0, header.at));
    out.name ??= name ? nameSaid(name[1], s.slice(0, name.index)) : front && !RELATION.test(front[1]) && !conceptsIn(front[1]).length ? nameSaid(front[1], "") : null;
    out.age ??= header?.age ?? (aged ? ageIn(aged[1].split(/\s+/).slice(-3).join(" ")) : null);
    out.sex ??= header?.sex ?? null;
    out.from.push(s);
  }
  const all = plain(said.join(" . "));
  out.sex ??= find(all, HAS_WIFE) ? "M" : find(all, HAS_HUSBAND) ? "F" : null;
  return out;
}

// ---------- Two patients in one paste ----------

export type Header = { age: number; sex: "M" | "F"; /** Where it starts. */ at: number };
const AGE_SEX = /(?<![\p{L}\d.])(\d{1,3})[\s-]*(y(?:rs?|ears?)?(?:[\s-]*old)?|saal)?\s*[-/,.]?\s*(male|female|m|f)(?![\p{L}/])/giu;
/** "My husband is 80 kilos" is not the patient, and "bete ka wazan" often is. */
const RELATION_ONLY = /\b(?:husband|wife|pati|patni|my (?:mother|father|brother|sister))\b/i;
const RELATION = /\b(?:husband|wife|father|mother|son|daughter|brother|sister|papa|mummy|pati|patni|beta|beti|bhai|behen|h\/o|f\/h|family)\b/i;

/** "Sunita 34 F" or "45/M" near the start of a line. A temperature is not a woman of 99. */
export function headerIn(sentence: string): Header | null {
  for (const m of sentence.matchAll(AGE_SEX)) {
    const before = sentence.slice(0, m.index);
    if (before.trim().split(/\s+/).filter(Boolean).length > 6 || RELATION.test(before)) continue;
    const [age, sex] = [Number(m[1]), m[3][0].toUpperCase() as "M" | "F"];
    if (age > 110 || (sex === "F" && !m[2] && (/\b(?:temp|temperature|fever|bukhar|t)\b\W*$/i.test(before) || (age >= 94 && age <= 108)))) continue;
    return { age, sex, at: m.index };
  }
  return null;
}
/** The number in "Patient 2:" or "Pt 3 -", and 0 for "Next:". */
export function labelIn(sentence: string): number | null {
  const m = /^\W*(?:(?:patient|pt|case|token)\s*(?:no\.?|number|#)?\s*(\d{1,3})\s*[:.)\-–—,]|(next)\s*[:\-–—])/i.exec(sentence);
  return m && (m[2] ? 0 : Number(m[1]));
}

/** "Next patient, Meena Joshi" and "Next patient." call somebody in. "Next patient ko bolo" is an aside. */
const CALLS_NEXT = /^\W*(?:[Nn]ext|[Aa]gl[aei]|अगला|अगली|अगले)\s+(?:patient|case|mareez|marij|मरीज़?|पेशेंट)\s*(?:$|[,:.\-–—]|(?=\p{Lu}))/u;

const HEAD = new RegExp(`^\\s*(?:and\\s+)?(?:for\\s+)?(?:the\\s+|my\\s+)?(him|her|husband|wife|father|mother|son|daughter|brother|sister|grandfather|grandmother|grandson|granddaughter|uncle|aunty?|papa|mummy|child|baby)(?![\\p{L}'’])(?!\\s+(?:also|too|has|is|was|should|can|will|says|ko|ke|ka|ki|takes|had))\\s*[,:]?\\s*`, "iu");
const MAN = /^(?:him|husband|father|son|brother|grandfather|grandson|uncle|papa)$/i;
const WOMAN = /^(?:her|wife|mother|daughter|sister|grandmother|granddaughter|aunty?|mummy)$/i;
export type Pair = { first: number; second: number; person: { name: string | null; age: number | null; sex: "M" | "F" | null } };
/**
 * "For him, Sunil 49, Stamlo 5... For her, Latha 45, ..." and "Father Olmin 20 daily. Daughter Zyrtec 5 ml": two people
 * dictated one after the other. `startsWithMedicine` tells whether a medicine's name stands at a place in sentence `i`.
 */
export function pairIn(said: string[], startsWithMedicine: (i: number, at: number) => boolean): Pair | null {
  let first: (Pair["person"] & { i: number; who: string }) | null = null;
  for (const [i, s] of said.entries()) {
    const head = HEAD.exec(s);
    if (!head) continue;
    const named = /^(\p{Lu}\p{L}+(?:\s+\p{Lu}\p{L}+)?)\s*,?\s*(\d{1,3})(?!\s*(?:mg|ml|mcg|\d))/u.exec(s.slice(head[0].length));
    const isPerson = !!named && !startsWithMedicine(i, head[0].length);
    if (!isPerson && !startsWithMedicine(i, head[0].length)) continue;
    const who = head[1].toLowerCase();
    if (!first) first = { i, who, name: isPerson ? named![1] : null, age: isPerson ? Number(named![2]) : null, sex: MAN.test(who) ? "M" : WOMAN.test(who) ? "F" : null };
    else if (who !== first.who) return { first: first.i, second: i, person: { name: first.name, age: first.age, sex: first.sex } };
  }
  return null;
}

/** The first sentence that heads another patient: a second "Patient 2:", "Next:", or a new age and sex at the start of a line. */
export function nextHeader(said: { text: string; opensLine: boolean }[]): number | null {
  let mine: Header | null = null;
  let label: number | null = null;
  for (const [i, s] of said.entries()) {
    if (i > 0 && CALLS_NEXT.test(s.text)) return i;
    const number = labelIn(s.text);
    if (number !== null) {
      if (i > 0 && (number === 0 || (label !== null ? number !== label : number > 1))) return i;
      label ??= number;
    }
    const header = s.opensLine ? headerIn(s.text) : null;
    if (!header) continue;
    if (mine && (mine.age !== header.age || mine.sex !== header.sex)) return i;
    mine ??= header;
  }
  return null;
}
