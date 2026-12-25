// Reads amounts, timing, food, duration, strength, form, route, side and dates from the exact words.
// English, Roman Hindi, Devanagari, Roman Tamil, Tamil and prescription shorthand.
// Anything with two readings comes back without a value and with a question.

import type { Amount, Choice, Duration, Timing } from "./types";
import { blankStamps, find, fold, foldPattern, plain, tokens } from "./text";

export type Parsed<T> = {
  value: T | null;
  /** Set when the words have more than one reading or need a look. */
  question?: string;
  choices?: Choice[];
};

const none = <T>(): Parsed<T> => ({ value: null });

// ---------- Vocabulary ----------

const DAY = "day|daily|din|dinam|naal|naalaikku|naaliku|nalaikku|दिन|रोज|நாள்|நாளைக்கு|நாளுக்கு|தினம்";
export const TIMES = "times|time|baar|bar|baari|dafa|dafe|martaba|बार|दफा|velai|vela|vaelai|வேளை|thadava|thadavai|தடவை|murai|முறை";
const WEEK = "week|weekly|hafte|hafta|haftey|hafton|हफ्ते|हफ्ता|हफ्तें|सप्ताह|vaaram|vaarathukku|varathukku|vaarathula|வாரம்|வாரத்துக்கு|வாரத்திற்கு|வாரத்தில்";
const HOUR = "hours|hour|hrs|hr|h|hourly|hrly|ghante|ghanta|ghanton|घंटे|घंटा|घण्टे|mani|மணி|மணிநேரத்துக்கு|மணிநேரம்";
const EVERY = "every|each|har|हर|q|per";
export const WEEKDAYS = "sunday|monday|tuesday|wednesday|thursday|friday|saturday|itwar|itvar|ravivar|somwar|somvar|mangalwar|mangalvar|budhwar|budhvar|guruwar|guruvar|shukrawar|shukravar|shaniwar|shanivar|रविवार|इतवार|सोमवार|मंगलवार|बुधवार|गुरुवार|शुक्रवार|शनिवार|gnayiru|nyayiru|thingal|sevvai|budhan|viyazhan|velli|sani|ஞாயிறு|திங்கள்|செவ்வாய்|புதன்|வியாழன்|வெள்ளி|சனி";
const WEEKDAY_EN: Record<string, string> = {
  sunday: "sunday itwar itvar ravivar रविवार इतवार gnayiru nyayiru ஞாயிறு", monday: "monday somwar somvar सोमवार thingal திங்கள்", tuesday: "tuesday mangalwar mangalvar मंगलवार sevvai செவ்வாய்",
  wednesday: "wednesday budhwar budhvar बुधवार budhan புதன்", thursday: "thursday guruwar guruvar गुरुवार viyazhan வியாழன்", friday: "friday shukrawar shukravar शुक्रवार velli வெள்ளி", saturday: "saturday shaniwar shanivar शनिवार sani சனி",
};
export const SLOTS = {
  morning: "subah|subha|subeh|savere|sawere|morning|mornings|breakfast|nashta|nashte|naashta|naashte|nasta|सुबह|सवेरे|नाश्ते|kaalai|kalai|kaalaiyil|kaalaila|kalaila|kaalaiyilum|kaalaiyum|காலை|காலையும்|காலையிலும்|காலையில்|காலையில|காலையிலே|காலைல|காலேல|qam",
  noon: "dopahar|dopeher|dupahar|dophar|afternoon|noon|lunch|दोपहर|दुपहर|madhiyam|mathiyam|madhyanam|mathyanam|மதியம்|மதியமும்|மதியத்திலும்|மத்தியானம்|மதியானம்|மதியத்துக்கு",
  evening: "shaam|sham|shyam|evening|evenings|शाम|saayangalam|sayangalam|saayandhiram|sayanthiram|maalai|மாலை|மாலையும்|மாலையிலும்|மாலையில்|மாலையில|சாயங்காலம்|சாயந்திரம்|சாயந்தரம்",
  night: "raat|raath|night|nights|nightly|bedtime|bed|dinner|hs|sone|sote|sleep|sleeping|रात|रात्रि|ratri|सोने|सोते|iravu|raathiri|rathiri|raatri|nightu|iravilum|raathiriyum|இரவு|இரவும்|இரவிலும்|ராத்திரியும்|இரவில்|ராத்திரி|ராத்திரில|ராத்திரியில|இரவுல|இரவுக்கு|நைட்டு|தூங்கும்|thoonga|thoongum|thoongurathukku|thoongarathukku|thoongarthukku|padukkum|padukka|தூங்க|தூங்கறதுக்கு|தூங்குவதற்கு|படுக்கும்|படுக்க|படுக்கறதுக்கு|qhs",
} as const;
type Slot = keyof typeof SLOTS;
const SLOT_ORDER: Slot[] = ["morning", "noon", "evening", "night"];

/** What an "only if" is usually about. */
export const ILL = "dard|bukhar|bukhaar|pain|fever|temperature|ulti|vomiting|vomit|nausea|khujli|itching|khansi|khaansi|cough|saans|breathless|breathlessness|wheezing|jalan|burning|acidity|gas|chakkar|dizziness|headache|migraine|sar dard|sir dard|loose motion|loose motions|दर्द|बुखार|फीवर|उल्टी|खुजली|खांसी|जलन|चक्कर|सिरदर्द|पेन|vali|kaichal|kaaichal|vaanthi|arippu|irumal|வலி|காய்ச்சல்|வாந்தி|அரிப்பு|இருமல்|தலைவலி";
const MOTION = "motion|motions|stool|stools|dast|मोशन|दस्त";
/** Said outright: take it only when needed. */
export const AS_NEEDED = `sos|prn|as needed|as required|if needed|if required|when needed|when required|only if needed|(?:zaroorat|zarurat|jarurat|jaroorat|zarurath) (?:ho|pade|padne|hone|par|lage)[a-z]*(?: .{0,6})?|जरूरत (?:हो|पडने|पडे|लगे|होने).{0,8}|thevai ?pattaal|theva ?patta|தேவைப்பட்டால்|தேவை பட்டால்`;
/** "If there is pain", "bukhar ho to". Without a count this is as needed. With one, the count stands and this is only the reason. */
const WHENEVER = `(?:hone par|ho to|ho tab|ho toh|hua to|hone pe|होने पर|हो तो|हुआ तो|irundhal|irundha|iruntha|irundhaa|vandhal|vandha|இருந்தால்|இருந்தா|வந்தால்|வந்தா|if there is .{2,12})|(?:if|when|whenever|agar|अगर) (?:there's |you have |you get |he has |she has |he gets |she gets |has |having |koi )?(?:a )?(?:${ILL})|(?:jab|जब) (?:bhi |भी )?(?:${ILL}) (?:ho|hota|hoga|lage|aaye|हो|लगे|आए)|(?:${ILL}) (?:aane|lagne|आने|लगने) (?:par|pe|पर)|(?:${ILL}) (?:lage|aaye|लगे|आए) (?:to|toh|tab|tabhi|तो|तभी|तब)|(?:after|every|each|har|हर|आफ्टर) (?:every |each |एवरी )?(?:loose )?(?:${MOTION})(?: ke baad| के बाद)?`;
/** Rehydration drinks are sipped, so "din bhar thoda thoda" is an answer and not a riddle. */
const SIPS = "din bhar|dinbhar|दिन भर|throughout the day|through the day|all day|thoda thoda|thodi thodi|थोड़ा थोड़ा|थोडा थोडा|little by little|small sips|sips|sip|sipping|every few minutes|frequently|peete rahiye|peete raho|pite rahiye|pite raho|keep drinking|keep sipping|पीते रहिए|पीते रहो|naal muzhukka|konjam konjama|konjam konjamaaga|நாள் முழுக்க|நாள் முழுவதும்|கொஞ்சம் கொஞ்சமா|கொஞ்சம் கொஞ்சமாக";

const SPOONS = "(?:chhota|chhoti|chhote|chota|chote|choti|bada|badi|bade|tea|table|छोटा|छोटे|बड़ा|बडा|बड़े|बडे) (?:chammach|chamach|chammache|chamche|chamcha|spoons?|चम्मच)|tsf|tsfs|tspf|tsps|tspn|teaspoonful|teaspoonfuls|teaspoonsful|tbsf|tbs|tbsps|chammachi|chamachi|spoonfuls|chammach|chamach|chamcha|chamche|chammache|चम्मच|spoon|spoons|spoonful|teaspoon|teaspoons|tsp|tablespoon|tablespoons|tbsp|karandi|கரண்டி|ஸ்பூன்";
const UNITS: [Amount["unit"], string][] = [
  ["tablet", "tab|tabs|tablet|tablets|goli|goliyan|goliya|golian|golis|gholi|टैबलेट|टेबलेट|गोली|गोलियां|गोलिया|maathirai|mathirai|maathira|matthirai|மாத்திரை|மாத்திரைகள்|pill|pills"],
  ["capsule", "cap|caps|capsule|capsules|कैप्सूल|காப்ஸ்யூல்"],
  ["ml", "ml|mls|millilitre|millilitres|milliliter|milliliters|milli|एमएल|मिली|cc|எம்எல்|மில்லி"],
  ["spoon", SPOONS],
  ["drop", "drop|drops|boond|boondein|boonde|bund|बूंद|बूंदें|sottu|chottu|சொட்டு|gtt|gtts"],
  ["puff", "puff|puffs|पफ|பஃப்|rotacap|rotacaps|inhalation|inhalations|spray|sprays"],
  ["respule", "respule|respules|nebule|nebules|रेस्प्यूल|ரெஸ்பியூல்"],
  ["unit", "unit|units|iu|u|यूनिट|யூனிட்"],
  ["sachet", "sachet|sachets|packet|packets|pudiya|पैकेट|पुड़िया|பாக்கெட்"],
];
const RESPULE = UNITS.find(([u]) => u === "respule")![1];
const UNIT_WORDS = UNITS.map(([, w]) => w).join("|");
const COUNTED_WORDS = UNITS.filter(([u]) => u === "tablet" || u === "capsule" || u === "puff").map(([, w]) => w).join("|");
const N = "\\d+(?:\\.\\d+)?";

const SPAN_WORDS = "day|days|d|din|dino|dinon|दिन|दिनों|naal|naatkal|நாள்|நாட்கள்|week|weeks|hafte|hafta|month|months|mahine";

// ---------- Timing ----------

const daily = (morning = 0, noon = 0, evening = 0, night = 0): Timing => ({ kind: "daily", morning, noon, evening, night });

/** How many times a day. Null when the timing has no daily rate. */
export function perDay(t: Timing | null): number | null {
  if (!t) return null;
  switch (t.kind) {
    case "daily":
      return SLOT_ORDER.filter((s) => t[s] > 0).length;
    case "times":
      return t.perDay;
    case "every":
      return 24 / t.hours;
    case "weekly":
      return 1 / 7;
    case "alternate":
      return 0.5;
    case "asNeeded":
      return t.maxPerDay ?? null;
    case "once":
      return 1;
    case "sips":
      return null;
    case "spaced":
      return t.times / t.days;
  }
}

function pattern(whole: string): Timing | null {
  const text = blankStamps(whole);
  // 1-0-1, 1+0+1, ½-0-½, 20-0-10, 1-1-1-1. An "x" starts a length, as in "1-0-1 x 5 days".
  // A slot may be "1½", which is how the page itself writes one and a half. The first slot takes no space, because "Amlong 5 ½-0-0" is half a tablet.
  const m = /(?<![\d./-])((?:[1-9][½¼¾]|1\/2|\d+(?:\.\d+)?|[½¼¾])(?:\s*[-–—+]\s*(?:[1-9](?: ?[½¼¾]| 1\/2)|1\/2|\d+(?:\.\d+)?|[½¼¾])){2,3})(?![\d/½¼¾-]|\s*mg)/u.exec(text);
  if (m) {
    const v = m[1].split(/\s*[-–—+]\s*/).map((p) => { const part = /1\/2$|[½¼¾]$/.exec(p)?.[0] ?? ""; return Number(p.slice(0, p.length - part.length) || 0) + (({ "½": 0.5, "1/2": 0.5, "¼": 0.25, "¾": 0.75 } as Record<string, number>)[part] ?? 0); });
    // "1-0-1-5 days": the last number is the length, not a fourth dose.
    if (find(` ${plain(text.slice(m.index + m[0].length)).trim().split(" ")[0]} `, SPAN_WORDS)) v.pop();
    if (v.length >= 3 && v.some((x) => x > 0) && v.every((x) => x <= 200)) return v.length === 4 ? daily(v[0], v[1], v[2], v[3]) : daily(v[0], v[1], 0, v[2]);
  }
  // "one zero one", "1 0 1", "ek zero ek"
  const s = plain(text).replace(/ (?:oh|o) /g, " 0 ").replace(/ (?:oh|o) /g, " 0 ");
  const w = /(?<= )([0-3](?:\.5)?) ([0-3](?:\.5)?) ([0-3](?:\.5)?)(?= )/.exec(s);
  if (w && w.slice(1, 4).includes("0") && w.slice(1, 4).some((x) => x !== "0")) return daily(Number(w[1]), Number(w[2]), 0, Number(w[3]));
  return null;
}

/** More than this many tablets at one time is a strength that strayed in, not a count. Insulin is counted in units. */
const MOST_AT_ONCE = 4;

function slotCounts(s: string, amount: number | null, units: boolean): { t: Timing; count: number; or?: Timing; unsaid?: boolean } | null {
  const most = units || find(s, "units?|iu|यूनिट|யூனிட்|ml|drops?|boond|puffs?") ? 200 : MOST_AT_ONCE;
  const words = s.trim().split(" ").filter((w) => !/^\d/.test(w) || Number(w) <= most);
  const slotOf = (w: string) => SLOT_ORDER.find((k) => find(` ${w} `, SLOTS[k]));
  const isUnit = (w: string) => !!find(` ${w} `, UNIT_WORDS);
  const skip = (w: string) => isUnit(w) || !!find(` ${w} `, "ko|me|mein|at|in|the|every|each|before|after|and|aur|ek|को|में|और|-|se|pehle|ke|ki|baad|roz|roj|rozana|daily|रोज|रोजाना|din|दिन|thinamum|dhinamum|தினமும்");
  const blocked = (w: string | undefined) => !!w && !!find(` ${w} `, `${TIMES}|${DAY}|days|dino|${WEEK}|weeks|${HOUR}|mg|mcg|ml|month|months|mahine|${SPOONS}`);
  const at: { slot: Slot; before: number | null; after: number | null }[] = [];
  words.forEach((w, i) => {
    const slot = slotOf(w);
    if (!slot) return;
    // "20 units in the morning and 10 at night": the 20 is five words back, and the 10 belongs to the night.
    const link = (x: string) => !!find(` ${x} `, "and|aur|और|மற்றும்");
    let b: number | null = null;
    for (let j = i - 1; j >= 0 && j >= i - 5; j--) {
      if (/^\d/.test(words[j])) {
        if (!blocked(words[j + 1])) b = Number(words[j]);
        break;
      }
      if (!skip(words[j]) || slotOf(words[j]) || link(words[j])) break;
    }
    let a: number | null = null;
    for (let j = i + 1; j < words.length && j <= i + 3; j++) {
      if (/^\d/.test(words[j])) {
        if (!blocked(words[j + 1])) a = Number(words[j]);
        break;
      }
      if (!skip(words[j]) || slotOf(words[j]) || link(words[j])) break;
    }
    at.push({ slot, before: b, after: a });
  });
  if (!at.length) return null;
  // Every count stands on the same side of its time of day. The side that explains more of them wins.
  const [before, after] = [at.filter((x) => x.before !== null).length, at.filter((x) => x.after !== null).length];
  const useBefore = before === after ? at[0].before !== null : before > after;
  const out: Record<Slot, number> = { morning: 0, noon: 0, evening: 0, night: 0 };
  let last: number | null = amount;
  for (const x of at) {
    const said = useBefore ? x.before : x.after;
    if (said !== null) last = said;
    out[x.slot] = said ?? (useBefore ? last : amount) ?? 1;
  }
  // "Subah 10U raat" with no number for the night: insulin is never one unit by default.
  if (units && amount === null && at.length > 1 && at.some((x) => x.before !== null || x.after !== null) && at.some((x) => (useBefore ? x.before : x.after) === null)) return { t: { kind: "daily", ...out }, count: at.length, unsaid: true };
  // "Subah 10 raat" with 20 said just before it: the 10 may be the morning's or the night's, and guessing could swap two doses of insulin.
  const lone = at.length === 2 && at[0].after !== null && at[0].after === at[1].before && at[0].before === null && at[1].after === null && amount !== null && amount !== at[0].after;
  if (lone) {
    const either = (x: number, y: number): Timing => ({ kind: "daily", ...{ morning: 0, noon: 0, evening: 0, night: 0 }, [at[0].slot]: x, [at[1].slot]: y });
    return { t: either(amount!, at[0].after!), or: either(at[0].after!, amount!), count: 2 };
  }
  return { t: { kind: "daily", ...out }, count: new Set(at.map((x) => x.slot)).size };
}

const TIMES_COUNT = new RegExp(`(?<= )(${N}) (?:${TIMES.split("|").map(fold).join("|")})(?= )`, "gu");

const WEEKS = "weeks?|wks?|hafte|hafta|haftey|hafton|हफ्ते|हफ्ता|हफ्तों|सप्ताह|vaaram|vaarathukku|varathukku|vaarangalukku|vaarathula|வாரம்|வாரத்துக்கு|வாரத்திற்கு|வாரத்தில்|வாரங்களுக்கு";
const MONTHS_LONG = "months?|mahine|mahina|maheene|maheena|mahino|महीने|महीना|महीनों|maasam|masam|maasathukku|masathukku|maadhathukku|madhathukku|maasathula|maathathukku|மாதம்|மாதத்துக்கு|மாதத்திற்கு|மாதத்தில்|மாசத்துக்கு|மாசம்|மாதங்களுக்கு";
const DAYS_LONG = "days?|din|dino|dinon|दिन|दिनों|naal|naalaikku|naalaiku|naalukku|naatkalukku|நாள்|நாளைக்கு|நாளுக்கு|நாட்களுக்கு|நாளில்";
/** "in", "every" and the like, before or between the two halves. */
const IN = "me|mein|mai|में|la|in|per|a|an|every|har|har ek|हर|ku|kku|ke|के";
const ORDINALS: [number, string][] = [[2, "dusre|doosre|दूसरे|second|2nd|other"], [3, "teesre|tisre|तीसरे|third|3rd|moonaavadhu"], [4, "chauthe|चौथे|fourth|4th"], [5, "paanchve|पांचवें|fifth|5th"], [7, "saatve|सातवें|seventh|7th"], [15, "pandrahve|पंद्रहवें|15th"]];
const made = new Map<string, RegExp>();
const re = (body: string) => {
  const old = made.get(body);
  if (old) return old;
  const next = new RegExp(`(?<= )(?:${foldPattern(body)})(?= )`, "u");
  made.set(body, next);
  return next;
};
const SPACED: { re: RegExp; days: number; per: "week" | "month" }[] = [
  // "3 times a week", "3 days a week", "twice weekly"
  // It needs "times", "days" or "a", because "do hafte" alone is two weeks.
  { re: re(`(${N}) (?:${TIMES}|${DAYS_LONG}) (?:(?:${IN}|1) )*(?:${WEEKS}|weekly)|(${N}) (?:a|per) week`), days: 7, per: "week" },
  // "hafte mein teen baar", "vaarathukku moonu murai", "hafte mein teen din"
  { re: re(`(?:${WEEKS}) (?:(?:${IN}|sirf|only|bas) )*(${N}) (?:${TIMES}|${DAYS_LONG})`), days: 7, per: "week" },
  { re: re(`(${N}) (?:(?:${TIMES}) )(?:(?:${IN}|1) )*(?:${MONTHS_LONG}|monthly)`), days: 30, per: "month" },
  { re: re(`(?:${MONTHS_LONG}) (?:(?:${IN}|sirf|only|bas) )*(${N}) (?:${TIMES})`), days: 30, per: "month" },
];

const ONCE = `1 (?:${TIMES})`;
/** "har 6 mahine", "do hafte mein ek baar", "once in 3 days", "every 15 days", "3 naalaikku 1 murai". */
const GAPS = ([[1, DAYS_LONG, undefined], [7, WEEKS, "week"], [30, MONTHS_LONG, "month"]] as const).map(([size, words, per]) => ({
  size, per,
  res: [
    re(`(?:${EVERY}|${ONCE} (?:in|every|per|each|har)(?: every)?) (${N}) (?:${words})`),
    re(`(${N}) (?:${words}) (?:(?:${IN}|sirf|only|bas|baad) )*${ONCE}`),
    re(`${ONCE} (?:har|हर|every) (${N}) (?:${words})`),
  ],
}));
const PER_WEEK = `weekly|(?:${WEEKS}) (?:me|mein|में) 1(?= $)|${ONCE} (?:a |per |in a |every |har )?(?:${WEEKS})|1 (?:a|per) week|(?:${EVERY}) (?:${WEEKS})|(?:${WEEKS}) (?:me |mein |में )?${ONCE}|qweek|qwk`;
const PER_MONTH = `monthly|(?:${MONTHS_LONG}) (?:me|mein|में) 1(?= $)|(?:${EVERY}) (?:${MONTHS_LONG})|(?:${MONTHS_LONG}) ${ONCE}|${ONCE} (?:a |per |in a |every |har )?(?:${MONTHS_LONG})`;
const spelled = (s: string) => s.replace(/ twice /g, " 2 times ").replace(/ thrice /g, " 3 times ").replace(/ once /g, " 1 times ");
/** Takes out how often, so that "3 times a week" is never read as a one-week course. */
function withoutRhythm(plainText: string): string {
  let s = spelled(plainText);
  for (const r of [...GAPS.flatMap((g) => g.res), ...SPACED.map((p) => p.re), re(PER_WEEK.replace("1 (?:a )?week|", "")), re(PER_MONTH)]) s = s.replace(r, "|");
  return s;
}

/** Reads orders slower than daily. "unclear" when the words give a rhythm nobody orders. */
function spacing(plainText: string): Timing | "unclear" | null {
  const s = spelled(plainText);
  for (const { size, per, res } of GAPS) {
    const m = res.map((r) => r.exec(s)).find(Boolean);
    if (!m) continue;
    const n = Number(m[1]);
    // "ek din mein ek baar" is once a day.
    if (size === 1 && n === 1) continue;
    // "7.5 hafte mein ek baar" is a strength of 7.5 and then once a week.
    if (!Number.isInteger(n) || n < 1 || n > (size === 1 ? 90 : 12)) return spacing(s.replace(m[0], m[0].replace(` ${m[1]} `, " ").replace(new RegExp(`^${m[1]} `), "")));
    return neat(1, n * size, per);
  }
  for (const p of SPACED) {
    const m = p.re.exec(s);
    if (!m) continue;
    const n = Number(m[1] ?? m[2]);
    if (!Number.isInteger(n) || n < 1 || n > (p.per === "week" ? 7 : 15)) return "unclear";
    const on = p.per === "week" ? weekdaysIn(s) : [];
    if (on.length > 1 && on.length !== n) return "unclear";
    return neat(n, p.days, p.per, on);
  }
  // "five days, three times in it" is not an order anyone gives, so ask.
  const odd = re(`([2-9]|[12]\\d|3[01]) (?:${DAYS_LONG}) (?:me|mein|में|in|la) ([2-9]) (?:${TIMES})`).exec(s);
  if (odd) return "unclear";
  for (const [n, words] of ORDINALS) if (n > 2 && re(`(?:${EVERY}) (?:${words}) (?:${DAYS_LONG})`).test(s)) return neat(1, n);
  if (find(s, `fortnightly|(?:${EVERY}|${ONCE} a|${ONCE} in a) fortnight`)) return neat(1, 14, "week");
  if (find(s, PER_MONTH)) return neat(1, 30, "month");
  const on = weekdaysIn(s);
  if (on.length > 1) return on.length === 7 ? { kind: "times", perDay: 1 } : neat(on.length, 7, "week", on);
  if (find(s, PER_WEEK)) return neat(1, 7, "week", on);
  if (on.length === 1 && find(s, `(?:${EVERY}|on|only) (?:${WEEKDAYS})|(?:${WEEKDAYS}) (?:ko|को|only|andru|அன்று|கிழமை)`)) return neat(1, 7, "week", on);
  return null;
}
/** "Mon", "Sat" and "Sun" are only days beside another day, because "sat" is also a word. */
const SHORT_DAY: Record<string, string> = { sun: "sunday", mon: "monday", tue: "tuesday", tues: "tuesday", wed: "wednesday", thu: "thursday", thur: "thursday", thurs: "thursday", fri: "friday", sat: "saturday" };
const EXCEPT = "except|excluding|but not|other than|chhod|chhodkar|chhodke|chod|chodkar|chhor|ke alawa|alawa|sivay|sivaay|छोड़|छोडकर|छोड़कर|छोड|अलावा|सिवाय|thavira|thavirthu|தவிர|தவிர்த்து|vittu|விட்டு";
const weekdaysIn = (s: string): string[] => {
  // "Sat" beside other days is Saturday, though alone it is also the Hindi seven.
  const words = s.trim().split(" ").map((w, i, all) => (w === "7" && all.some((x) => SHORT_DAY[x]) && !find(` ${all[i + 1] ?? ""} `, `${DAY}|days|baje|${UNIT_WORDS}`) ? "sat" : w));
  const short = words.filter((w) => SHORT_DAY[w]).length > 1;
  const at = words.map((w) => (short && SHORT_DAY[w] ? SHORT_DAY[w] : Object.keys(WEEKDAY_EN).find((d) => find(` ${w} `, WEEKDAY_EN[d].split(" ").join("|")))));
  const week = Object.keys(WEEKDAY_EN);
  const seen: string[] = [];
  at.forEach((day, i) => {
    if (!day) return;
    seen.push(day);
    // "Monday to Friday", "Monday se Saturday", "Mon-Fri": every day between them too.
    const next = at.findIndex((d, j) => d && j > i);
    const between = next < 0 ? "" : ` ${words.slice(i + 1, next).join(" ")} `;
    if (next > 0 && find(between, "to|till|until|through|thru|se|tak|say|-|से|तक|mudhal|muthal|varai|முதல்|வரை") && !find(between, "and|aur|और|,"))
      for (let d = (week.indexOf(day) + 1) % 7; week[d] !== at[next]; d = (d + 1) % 7) seen.push(week[d]);
  });
  // "Daily except Sunday" is the other six.
  if (seen.length && seen.length < 7 && find(s, EXCEPT)) seen.splice(0, seen.length, ...week.filter((d) => !seen.includes(d)));
  return Object.keys(WEEKDAY_EN).slice(1).concat("sunday").filter((d) => seen.includes(d)).map((d) => d[0].toUpperCase() + d.slice(1));
};
/** Once a week and every other day keep their own kinds, so one order has one shape. */
function neat(times: number, days: number, per?: "week" | "month", on: string[] = []): Timing {
  if (times === 1 && days === 7) return on.length === 1 ? { kind: "weekly", day: on[0] } : { kind: "weekly" };
  if (times === 1 && days === 2) return { kind: "alternate" };
  if (times === days) return { kind: "times", perDay: 1 };
  return { kind: "spaced", times, days, ...(per ? { per } : {}), ...(on.length > 1 ? { on } : {}) };
}

/** One dose and no more. "Only once, in the morning" may be every morning, so it is not here. */
export const SINGLE = "single dose|single shot|one time dose|1 time dose|(?:only|just|sirf|bas|सिर्फ|बस) 1 (?:dose|khuraak|khurak|खुराक|डोज)|1 (?:hi|ही) (?:dose|khuraak|khurak|खुराक|डोज)|1 (?:dose|khuraak|khurak) (?:only|hi)|सिंगल डोज|(?:ore|orey) (?:1 |oru )?dose|ஒரே (?:1 |ஒரு )?டோஸ்|சிங்கிள் டோஸ்";
const CHOICE_ONCE: Choice[] = [
  { label: "Once a day", value: "once a day" },
  { label: "Only once", value: "stat" },
];

const MANY = `(?:${TIMES}|doses?|dafa|khuraak|खुराक|thadavaikku|thadavaiku|தடவைக்கு|முறைக்கு|${UNIT_WORDS}|maathiraikku|மாத்திரைக்கு)`;
const A_DAY = `(?: (?:in|per|a|an|every|each|har|har ek|me|mein|में|1))* (?:${DAY}|${WEEK}|24 (?:${HOUR}))(?: (?:me|mein|में))?`;
const ONE_GO = "at a time|at once|at one time|at 1 time|per dose|together|ek baar me|ek baar mein|1 baar me|1 baar mein|1 time";
/** The most in a day, as a number of times or of tablets, puffs or ml. */
export const LIMIT = `(?:(?:${DAY}|${WEEK}) (?:me |mein |में )?)?(${N}) (?:${MANY} )?(?:se|say|से) (?:zyada|jyada|jada|zyaada|adhik|ज्यादा|अधिक) (?:nahi|nahin|mat|na|नहीं|मत)|(?:not more than|no more than|never more than|not to exceed|do not exceed|don't exceed|maximum|max|at most|up to|upto|(?:zyada|jyada|ज्यादा) (?:se|से) (?:zyada|jyada|ज्यादा)|adhikapatcham|அதிகபட்சம்) (?:of )?(${N})(?! (?:mg|mcg|days|din|दिन|நாள்))(?! (?:${MANY} )?(?:${ONE_GO}))(?: ${MANY})?(?:${A_DAY})?|(?:1 (?=naal|நாள))?(?:${DAY}|${WEEK}) (?:me |mein |में )?(${N}) (?:${MANY} )?(?:tak|तक|varai|varaikkum|வரை|வரைக்கும்)|(${N}) (?:${MANY})?(?:${A_DAY}) (?:max|maximum|at most|at the most)|(${N}) (?:${MANY} )?(?:mela|mele|மேல|மேல்) (?:vendam|venda|koodadhu|kudadhu|வேண்டாம்|கூடாது)`;
/** How many tablets, puffs or ml a limit allows in a day. Null when it is a number of times, or a bare number. */
export function limitAmount(words: string): Amount | null {
  const s = plain(words);
  const n = find(s, LIMIT)?.slice(1).find(Boolean);
  if (!n || !find(s, `${n.replace(".", "\\.")} (?:${UNIT_WORDS})`)) return null;
  const q = parseQuantity(s).value;
  return q && (q.spoons ?? q.value) === Number(n) ? q : null;
}
/** True for "not more than 4 a day", which could be 4 tablets or 4 times. */
export function bareLimit(words: string): number | null {
  const hit = find(plain(words), LIMIT);
  return hit && !find(` ${hit[0]} `, `(?:${N}) ${MANY}`) ? Number(hit.slice(1).find(Boolean)) : null;
}
/** "At night, wash in the morning" is one application, and "half an hour before tea" is no half tablet. */
export const NOT_A_DOSE = /(?<!\p{L})(?:(?:wash|rinse|bathe|clean|remove)(?: it| this)?(?: off)? (?:in |on )?(?:the )?(?:next )?morning|(?:subah|सुबह)(?: ko| को)? (?:nah|dho|नहा|धो)[\p{L}\p{M}]*|(?:half|0\.5|½) (?:an |a )?hour|(?:0\.5|½) (?:ghant[ae]|घंट[ाे])|aadh[ae] ghant[ae]|आध[ाे] घंट[ाे]|அரை மணி(?: நேரம்)?)(?![\p{L}\p{M}])/giu;
const BOTH_TIMES = "time|times|waqt|vakt|samay|baar|टाइम|वक्त|समय|बार";
/** `eye` is true for eye medicines, where OD means the right eye. */
export function parseTiming(said: string, opts: { eye?: boolean; amount?: number | null; insulin?: boolean; sips?: boolean } = {}): Parsed<Timing> {
  if (!said.trim()) return none();
  const text = said.replace(NOT_A_DOSE, (x) => " ".repeat(x.length));
  if (!text.trim()) return none();
  const whole = plain(text);
  if (opts.sips && find(whole, SIPS)) return { value: { kind: "sips" } };
  const amount = opts.amount ?? null;
  const got: { t: Timing; from: "pattern" | "slots" | "count" | "every" | "week" | "other" }[] = [];

  const p = pattern(text);
  if (p) got.push({ t: p, from: "pattern" });

  // "Teen se zyada nahi" and "not more than 3 times" set a limit, not a schedule. "Max 2 per week" is a limit on the week.
  const limit = find(whole, LIMIT);
  const most = Number(limit?.slice(1).find(Boolean) ?? 0);
  const s = limit ? `${whole.slice(0, limit.index)} | ${whole.slice(limit.index + limit[0].length).trim()} ` : whole;
  const daily1 = !!limit && !p && !find(` ${limit[0]} `, WEEK);
  // "Not more than 4 capsules" with 2 each time is twice a day, and never 4 times.
  const amountCap = daily1 ? limitAmount(limit[0]) : null;
  const counted = !!limit && !!find(` ${limit[0]} `, `${N} (?:${UNIT_WORDS})`);
  const cap = daily1 && !counted && most >= 1 && most <= 8 && Number.isInteger(most) ? most : null;

  // Slower than daily comes first, because "2 times a week" must never read as twice a day.
  const slow = spacing(s);
  if (slow === "unclear") return { value: null, question: "How many times, in how many days?" };
  if (slow) got.push({ t: slow, from: "week" });
  const week = !!slow;

  if (find(s, `alternate days?|alternate day|every other day|every 2 days?|eod|qod|1 (?:${DAY}) (?:chhod|chod|chhor|chor|छोड|छोडकर|vittu|விட்டு)(?: ?(?:kar|ke|के|कर))?|har (?:dusre|doosre) din|हर दूसरे दिन|(?:chhod|chod) (?:kar|ke) 1 din`))
    got.push({ t: { kind: "alternate" }, from: "other" });

  if (find(s, `(${N}) (?:-|to|se|or|ya) (${N}) (?:${HOUR})`)) return { value: null, question: "A range of hours heard. Which one?" };

  const every = find(s, `(?:${EVERY}) (${N}) (?:${HOUR})|(${N}) (?:hourly|hrly)|(${N}) (?:ghante|ghanton|घंटे) (?:me|mein|pe|par|ke|में|पर|के)|(${N}) (?:mani|மணி) (?:nerathukku|nerathirku|neram|நேரத்துக்கு|நேரத்திற்கு)`);
  const hours = every ? Number(every[1] ?? every[2] ?? every[3] ?? every[4]) : null;
  if (hours && hours <= 72) got.push({ t: { kind: "every", hours }, from: "every" });

  if (!week && !hours) {
    const counts = [
      ...(find(s, `bd|bid|bds|twice|2 time|(?:dono|donon|दोनों) (?:${BOTH_TIMES})`) ? [2] : []),
      ...(find(s, `tds|tid|thrice|(?:teeno|teenon|तीनों) (?:${BOTH_TIMES})`) ? [3] : []),
      ...(find(s, "qid|qds") ? [4] : []),
      ...[...s.matchAll(TIMES_COUNT)].map((m) => Number(m[1])),
    ].filter((n, i, all) => all.indexOf(n) === i);
    if (counts.length > 1 && counts.every((n) => n >= 1 && n <= 8 && Number.isInteger(n))) {
      const two = counts.slice(0, 2).map((n): Timing => ({ kind: "times", perDay: n }));
      return { value: null, question: `${timingText(two[0])} or ${timingText(two[1]).toLowerCase()}?`, choices: two.map((t) => ({ label: timingText(t), value: timingWords(t) })) };
    }
    const count = counts[0] || (find(s, "once|qd") ? 1 : 0);
    const od = find(s, "od") && !opts.eye;
    const dayWord = find(s, `${DAY}|daily|roz|rozana|roj|everyday|every day|रोज|रोजाना|thinamum|dhinamum|dinamum|தினமும்`);
    if (count > 1 && Number.isInteger(count) && count <= 8) got.push({ t: { kind: "times", perDay: count }, from: "count" });
    else if (count === 1 && !dayWord && !od) {
      if (find(s, "only|sirf|just|bas|सिर्फ|mattum")) got.push({ t: { kind: "once" }, from: "other" });
      else if (!find(s, Object.values(SLOTS).join("|")) && !got.length) return { value: null, question: "Once a day, or only once?", choices: CHOICE_ONCE };
    } else if (od || count === 1) got.push({ t: { kind: "times", perDay: 1 }, from: "count" });
    else if (count > 8 || (count && !Number.isInteger(count))) return { value: null, question: "How many times a day?" };
  }

  // Meals are slots only when the words name the meal.
  const slots = slotCounts(s, amount, !!opts.insulin);
  if (slots?.unsaid && !p) return { value: null, question: "How many units each time?" };
  if (slots?.or && !p) return { value: null, question: `${timingText(slots.t)} or ${timingText(slots.or)}?`, choices: [slots.t, slots.or].map((t) => ({ label: timingText(t), value: timingWords(t) })) };
  if (slots && !p) got.push({ t: slots.t, from: "slots" });

  if (find(s, "bbf|abf") && !slots && !p) got.push({ t: daily(1), from: "slots" });
  // "One a day" and "3 a day". "Not more than 3 a day" is a limit, and was read above.
  const aDay = !cap && !amountCap && !got.length && find(s, "([1-6]) (?:a|per|in a) day");
  if (aDay) got.push({ t: { kind: "times", perDay: Number(aDay[1]) }, from: "count" });
  // "Abhi 50 le rahi hain" is what they take now, and "kal se" is when to begin. Neither says how often.
  // "Single dose daily" is one each day.
  const everyDay = find(s, `(?:${DAY}|every day|everyday|daily|rozana) (?:me |mein |में )?(?:${SINGLE})|(?:${SINGLE}) (?:(?:a|per|every|har) )?(?:${DAY}|everyday|daily|rozana)`);
  const already = find(s, "(?:abhi|ippo|अभी|இப்போ|currently|now) (?:[^ ]+ ){0,4}?(?:le rah[aei]|leti|lete|leta|chal rah[aei]|kha rah[aei]|khate|khati|tak|se|taking|on|edukkaren|edukkaraanga|ले रह[ाेी]|लेती|लेते|चल रह[ाी]|எடுக்கறேன்|எடுக்கறாங்க)") || find(s, "(?:kal|parso|कल|tomorrow|naalaila|naalaikku) (?:[^ ]+ )?(?:se|से|irundhu|onwards)|from (?:tomorrow|next)");
  if (!already && !everyDay && find(s, "stat|abhi|turant|immediately|right now|single dose|अभी|तुरंत|ippo|ippove|இப்போது|இப்போ|உடனே")) got.push({ t: { kind: "once" }, from: "other" });
  // "Ecosprin 325 chew now". Beside a schedule, "now" is only when to begin.
  else if (!got.length && find(s, "now") && !find(s, "from now|not now|till now|until now|by now")) got.push({ t: { kind: "once" }, from: "other" });
  const sos = find(s, AS_NEEDED);
  // "Single dose at night" is one dose, tonight. Read as "at night", a worm tablet went on every night.
  if (find(s, SINGLE) && !sos && !week && !hours && !everyDay) {
    const at = !slots && find(s, "tonight|aaj raat|aaj raat ko|आज रात|innaikku raathiri|இன்னைக்கு ராத்திரி") ? ("night" as const) : slots && slots.count === 1 && slots.t.kind === "daily" ? SLOT_ORDER.find((k) => (slots.t as Extract<Timing, { kind: "daily" }>)[k] > 0) : undefined;
    if (!slots || at) return { value: { kind: "once", ...(at ? { at } : {}) } };
  }

  const distinct = got.filter((g, i) => got.findIndex((h) => JSON.stringify(h.t) === JSON.stringify(g.t)) === i);
  const needed = sos ?? (distinct.length ? null : find(s, WHENEVER));
  // A plain "daily" beside something more exact adds nothing.
  if (!distinct.length && !needed && !cap && !amountCap && find(s, "daily|roz|rozana|roj|everyday|every day|har din|हर दिन|रोज|रोजाना|thinamum|dhinamum|dinamum|தினமும்|nightly")) distinct.push({ t: { kind: "times", perDay: 1 }, from: "count" });

  if (needed || ((cap || amountCap) && !distinct.length)) {
    const top = cap ?? distinct.map((d) => perDay(d.t)).find((x) => x !== null && x >= 1);
    // "At night SOS" is not "up to one a day". Only a count that was said is a limit.
    return { value: { kind: "asNeeded", ...(top && (cap || distinct.some((d) => d.from === "count" || d.from === "pattern")) ? { maxPerDay: Math.floor(top) } : {}), ...(amountCap ? { most: amountCap } : {}) } };
  }
  if (!distinct.length) {
    if (opts.eye && find(s, "od")) return { value: null, question: "OD: right eye, or once a day?", choices: [{ label: "Right eye", value: "right eye" }, { label: "Once a day", value: "once a day" }] };
    return none();
  }
  if (distinct.length === 1) return { value: distinct[0].t };

  // Two readings of one instruction agree when they give the same number of doses.
  const exact = distinct.find((d) => d.from === "pattern") ?? distinct.find((d) => d.from === "week") ?? distinct.find((d) => d.from === "slots") ?? distinct[0];
  const rate = perDay(exact.t);
  const clash = distinct.filter((d) => d !== exact && perDay(d.t) !== rate && !(exact.from === "week" && d.from === "slots") && !(exact.t.kind === "alternate" && d.from === "slots"));
  const main = exact.t.kind !== "alternate" ? distinct.find((d) => d.t.kind === "alternate" && exact.from === "slots") : undefined;
  if (main) return { value: main.t };
  if (!clash.length) return { value: exact.t };
  return { value: null, question: `${timingText(exact.t)} or ${timingText(clash[0].t).toLowerCase()}?`, choices: [exact, clash[0]].map((d) => ({ label: timingText(d.t), value: timingWords(d.t) })) };
}

const WEEK_ORDER = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
/** "Monday to Friday" for days in a row, and the names one by one otherwise. */
export function daysText(on: string[]): string {
  const at = on.map((d) => WEEK_ORDER.indexOf(d)).sort((a, b) => a - b);
  const row = at.length > 2 && at.every((d, i) => !i || d === at[i - 1] + 1);
  return row ? `${WEEK_ORDER[at[0]]} to ${WEEK_ORDER[at[at.length - 1]]}` : at.map((d) => WEEK_ORDER[d]).join(", ");
}
const COUNT = ["", "Once", "Twice", "3 times", "4 times", "5 times", "6 times", "7 times", "8 times"];
const PARTS: Record<number, string> = { 0.25: "¼", 0.5: "½", 0.75: "¾" };
/** "1½" for a tablet. Any other part of one stays a decimal: 4.2 once printed as 44.2. */
export const half = (n: number) => (PARTS[n % 1] ? `${Math.floor(n) || ""}${PARTS[n % 1]}` : String(n));

/** Short English for the chemist. */
export function timingText(t: Timing): string {
  switch (t.kind) {
    case "daily":
      if (t.evening > 0) return t.noon || t.night ? `${half(t.morning)}-${half(t.noon)}-${half(t.evening)}-${half(t.night)}` : `${t.morning ? `Morning ${half(t.morning)}, evening ${half(t.evening)}` : `Evening ${half(t.evening)}`}`;
      return `${half(t.morning)}-${half(t.noon)}-${half(t.night)}`;
    case "times":
      return `${COUNT[t.perDay] ?? `${t.perDay} times`} a day`;
    case "every":
      return `Every ${t.hours} hours`;
    case "weekly":
      return t.day ? `Once a week, ${t.day}` : "Once a week";
    case "alternate":
      return "Every other day";
    case "spaced": {
      const often = COUNT[t.times] ?? `${t.times} times`;
      const size = t.per === "week" ? 7 : t.per === "month" ? 30 : 1;
      if (t.per && t.days === size) return `${often} a ${t.per}${t.on?.length ? `, ${daysText(t.on)}` : ""}`;
      return `${t.times === 1 ? "" : `${often} `}${t.times === 1 ? "Every" : "every"} ${t.days / size} ${t.per ?? "day"}s`;
    }
    case "once":
      return t.at ? `Once only, ${t.at === "night" ? "at night" : `in the ${t.at === "noon" ? "afternoon" : t.at}`}` : "Once only, now";
    case "sips":
      return "Small sips through the day";
    case "asNeeded":
      return ["Only if needed", ...(t.maxPerDay ? [`up to ${(COUNT[t.maxPerDay] ?? `${t.maxPerDay} times`).toLowerCase()} a day`] : []), ...(t.most ? [`at most ${amountText(t.most)} a day`] : [])].join(", ");
  }
}
/** Words that parse back to the same timing, for a tapped choice. */
export function timingWords(t: Timing): string {
  if (t.kind === "daily") return `${t.morning}-${t.noon}-${t.evening}-${t.night}`;
  if (t.kind === "asNeeded") return ["sos", ...(t.maxPerDay ? [`${t.maxPerDay} times a day`] : []), ...(t.most ? [`at most ${t.most.spoons ? `${t.most.spoons} ${t.most.spoon === "table" ? "tablespoons" : "teaspoons"}` : `${t.most.value} ${t.most.unit}`} a day`] : [])].join(" ");
  if (t.kind === "once") return t.at ? `single dose ${t.at === "noon" ? "afternoon" : t.at}` : "stat";
  return timingText(t).toLowerCase();
}

// ---------- Amount ----------

/** "10 tablets only" is how many to buy, and nobody takes them at one time. */
export const TO_BUY = `(?:total )?${N} (?:tab|tabs|tablets?|caps?|capsules?|strips?|goli|goliyan|vials?|bottles?|patte|doses?|injections?) (?:only|total|hi|bas|in all)|(?:only|sirf|total) (?:[5-9]|[1-9]\\d) (?:tab|tabs|tablets?|caps?|capsules?|strips?|goli|goliyan)|${N} (?:strips?|vials?|bottles?|patte)`;
const TEASPOON = "teaspoon|teaspoons|teaspoonful|teaspoonfuls|teaspoonsful|tea spoon|tea spoons|tsp|tsps|tspn|tsf|tsfs|tspf|(?:chhota|chhoti|chhote|chota|chote|choti|chai ka|chai ke|chai wala|chai wale) (?:chammach|chamach|chammache|chamche|chamcha)|(?:छोटा|छोटे|चाय का|चाय के) चम्मच|tea karandi|chinna karandi|டீஸ்பூன்|டீ ஸ்பூன்";
const TABLESPOON = "tablespoon|tablespoons|table spoon|table spoons|tablespoonful|tbsp|tbsps|tbs|tbsf|(?:bada|badi|bade) (?:chammach|chamach|chammache|chamche|chamcha)|(?:बड़ा|बडा|बड़े|बडे) चम्मच|டேபிள்ஸ்பூன்|மேசைக்கரண்டி";
/** `form` supplies the unit only when the words give a bare count, as in "ek subah". */
export function parseQuantity(said: string, form?: string | null): Parsed<Amount> {
  const text = said.replace(NOT_A_DOSE, " ");
  if (!text.trim()) return none();
  const s = plain(text);
  // "1-2 tabs" has no single value, so the words print as they were said.
  if (find(s, TO_BUY) || (find(s, `${N} (?:-|to|se|or|ya) ${N} (?:${UNIT_WORDS})`) && !/\d\s*-\s*\d\s*-\s*\d/.test(text))) return none();
  // A dose pattern or a gap in hours is timing, not an amount.
  if (/\d\s*[-–+]\s*\d/.test(text) && !find(s, UNIT_WORDS)) return none();
  const apply = find(s, "lagana|lagao|lagaana|lagaye|lagayein|laga|apply|application|thin layer|लगाना|लगाएं|लगाए|लगाओ|thadavunga|போடவும்|தடவவும்");
  for (const [unit, words] of UNITS) {
    const m = find(s, unit === "respule" ? `(${N}) (?:an? )?(?:${words})` : `(${N}) ?(?:${words})`);
    if (!m || (unit === "respule" && /\d\.\d/.test(said))) continue;
    const value = Number(m[1]);
    // "Dolo 650 tablet" is a strength and a form, not 650 tablets.
    if (value <= 0 || (value > 10 && (unit === "tablet" || unit === "capsule"))) return none();
    if (unit === "spoon") {
      const big = find(s, `${TABLESPOON}`);
      const tea = find(s, TEASPOON);
      // A teaspoon is 5 ml and a tablespoon is 15. Both print beside the spoon, so nobody has to know that.
      if (big || tea) return { value: { value: Math.round(value * (big ? 15 : 5) * 100) / 100, unit: "ml", spoons: value, spoon: big ? "table" : "tea" } };
      const size = 5;
      return {
        value: { value, unit },
        question: `${half(value)} ${value === 1 ? "spoon" : "spoons"}. How many ml?`,
        choices: [...new Set([value * size, value * 5, value * 10])].slice(0, 3).map((ml) => ({ label: `${ml} ml`, value: `${ml} ml` })),
      };
    }
    return { value: { value, unit } };
  }
  if (apply) return { value: { value: 1, unit: "application" } };
  const bare = new RegExp(`(?<= )(${N})(?= )`).exec(s);
  const unit = form ? unitForForm(form) : null;
  // "1 xyz" of a syrup is not 1 ml. Only a number with nothing strange beside it takes the unit of its form.
  if (bare && unit === "ml" && unknownTimingWords(text).length) return { value: null, question: `Heard "${text.trim()}". How many ml?` };
  if (bare && Number(bare[1]) > 0 && Number(bare[1]) <= (unit === "ml" ? 50 : MOST_AT_ONCE) && unit && !find(s, `${bare[1]} (?:mg|mcg|${TIMES}|${DAY}|days|${WEEK}|${HOUR})`)) return { value: { value: Number(bare[1]), unit } };
  return none();
}

export function unitForForm(form: string): Amount["unit"] | null {
  const f = form.replace("~", "");
  if (f === "tablet" || f === "capsule") return f;
  if (f === "syrup") return "ml";
  if (f === "drops" || f === "eye" || f === "ear") return "drop";
  if (f === "inhaler" || f === "nasal") return "puff";
  if (f === "sachet") return "sachet";
  if (f === "cream" || f === "ointment" || f === "gel" || f === "skin") return "application";
  return null;
}
export function amountText(a: Amount): string {
  if (a.spoons) return `${half(a.spoons)} ${a.spoon === "table" ? "tablespoon" : "teaspoon"}${a.spoons > 1 ? "s" : ""} (${a.value} ml)`;
  const plural = a.value > 1 && a.unit !== "ml";
  return `${a.unit === "ml" ? a.value : half(a.value)} ${a.unit}${plural ? "s" : ""}`;
}

// ---------- Food ----------

export type Food = "before" | "after" | "with" | "empty";
const FOOD_NO = "nahi|nahin|na|mat|no|not|never|don't|dont|avoid|नहीं|नही|मत|न|vendam|venda|koodadhu|kudadhu|வேண்டாம்|கூடாது";
const TAKE = "take|taking|have|eat|lena|leni|le|lo|lijiye|khana|khani|bilkul|kabhi|hi|bhi|it|this|them|on|an|the|a|be|to|do|लेना|लेनी|खाना|खानी|बिल्कुल|कभी|saapida|saapada|edukka|சாப்பிட|எடுக்க";
export function parseFood(text: string): Parsed<Food> {
  // "Do not take on empty stomach" and "khane ke saath mat lena" turn the words round, so each clause is read on its own.
  const clauses = text.split(/[,;.।\n]|\b(?:but|lekin|par|instead|balki)\b/i).filter((x) => x.trim());
  if (clauses.length > 1 && find(plain(text), FOOD_NO)) {
    const read = clauses.map((c) => parseFood(c)).filter((r) => r.value || r.question);
    // "Khali pet nahi, khane ke baad": what is asked for beats what is refused.
    const wanted = clauses.filter((c) => !find(plain(c), FOOD_NO)).map((c) => parseFood(c)).find((r) => r.value);
    return wanted ?? read[0] ?? none();
  }
  const s = plain(text);
  const meal = "food|meal|meals|breakfast|lunch|dinner|khana|khane|khaane|khaana|nashta|nashte|naashta|naashte|nasta|खाना|खाने|भोजन|नाश्ते|saapadu|sapadu|saapaadu|saapittu|உணவு|உணவுக்கு|சாப்பாடு|சாப்பாட்டுக்கு|saapaattukku|saapaattuku|sapaattukku|saapattukku|sapattukku|saapaatuku|tiffin|tiffinukku|டிபன்|டிபனுக்கு|டிஃபன்|டிஃபனுக்கு";
  const hits = new Set<Food>();
  if (find(s, "khali pet|khaali pet|pet khali|pet khaali|खाली पेट|empty stomach|verum vayi(?:r|tr|tt)(?:u|il|hil|ula)?|verum vayithula|வெறும் வயிற்றில்|வெறும் வயிறு|வெறும் வயித்துல|empty")) hits.add("empty");
  if (find(s, `ac|bbf|before (?:any |the |your )?(?:${meal})|(?:${meal}) (?:se|ke|से|के) (?:${N} |karib )?(?:ghante|ghanta|minute|minutes|min|घंटे|घंटा|मिनट) (?:pehle|pahle|पहले)|(?:${meal}) (?:se|ke|से|के|ku|kku)? ?(?:pehle|pahle|phle|pehele|पहले|munnadi|munnaadi|mun|munbu|முன்|முன்பு|முன்னாடி)|(?:saapidu|sapidu|saapida|sapida|saapidara|saapadara)[a-z]* (?:munnadi|munnaadi|mun|munbu)|சாப்பிடும் முன்|சாப்பிடுவதற்கு முன்|சாப்பிடறதுக்கு முன்னாடி|pre ?meal`)) hits.add("before");
  if (find(s, `pc|abf|after (?:any |the |your )?(?:${meal})|(?:${meal}) (?:ke|के) (?:${N} )?(?:ghante|ghanta|minute|minutes|min|घंटे|घंटा|मिनट) (?:baad|बाद)|(?:${meal}) (?:ke|के|ku|kku)? ?(?:baad|bad|baadh|बाद|piragu|piragu|apram|appuram|பிறகு|பின்|அப்புறம்)|(?:saapitta|sapitta|saapta|sapta|saapittu|sapittu|saaptu)[a-z]* (?:piragu|piragu|apram|appuram|apparam)|சாப்பிட்ட பிறகு|சாப்பிட்ட பின்|சாப்பிட்டு|சாப்பிட்ட அப்புறம்|post ?meal`)) hits.add("after");
  if (find(s, `with (?:${meal})|(?:${meal}) (?:ke|के) (?:saath|sath|साथ)|along with food|cc food|saapadu kooda|உணவுடன்|சாப்பாட்டுடன்`)) hits.add("with");
  // Hindi and Tamil put the "no" after what it refuses, and English puts it before.
  const refused = [...hits].filter((f) => find(s, `(?:not|no|never|don't|dont|avoid) (?:(?:${TAKE}) )*(?:${FOOD_PLACE[f]})|(?:${FOOD_PLACE[f]})(?: (?:${TAKE}|ke|se|me|mein|के|से|में))* (?:nahi|nahin|na|mat|नहीं|नही|मत|न|vendam|venda|koodadhu|kudadhu|வேண்டாம்|கூடாது)`));
  for (const f of refused) hits.delete(f);
  // Not on an empty stomach and not before food both leave after food. "Not with food" leaves two answers, so the words stay as said.
  if (!hits.size) return refused.some((f) => f === "empty" || f === "before") && !refused.includes("after") ? { value: "after" } : none();
  if (hits.size === 1) return { value: [...hits][0] };
  if (hits.size > 1) {
    const all = [...hits];
    return { value: null, question: `${foodText(all[0])} or ${foodText(all[1]).toLowerCase()}?`, choices: all.map((f) => ({ label: foodText(f), value: foodText(f).toLowerCase() })) };
  }
  return none();
}
const FOOD_PLACE: Record<Food, string> = {
  empty: "khali pet|khaali pet|pet khali|pet khaali|खाली पेट|empty stomach|verum vayithula|வெறும் வயிற்றில்|வெறும் வயித்துல",
  before: "before (?:any |the |your )?(?:food|meals?|breakfast|lunch|dinner)|(?:khane|khaane|nashte|naashte|खाने|नाश्ते) (?:se|ke|से|के) (?:pehle|pahle|पहले)|saapadu munnadi|சாப்பிடும் முன்",
  after: "after (?:any |the |your )?(?:food|meals?|breakfast|lunch|dinner)|(?:khane|khaane|nashte|naashte|खाने|नाश्ते) (?:ke|के) (?:baad|बाद)",
  with: "with (?:food|meals?|breakfast)|(?:khane|khaane|nashte|naashte|खाने|नाश्ते) (?:ke|के) (?:saath|sath|साथ)",
};
const MEAL_TIMES: [Slot, string, string][] = [
  ["morning", "breakfast", "breakfast|nashta|nashte|naashta|naashte|nasta|naste|bbf|abf|नाश्ता|नाश्ते|kaalai (?:saapadu|saapaadu|tiffin|saapaattukku)|காலை (?:உணவு|உணவுக்கு|சாப்பாடு|சாப்பாட்டுக்கு|டிபன்|டிபனுக்கு)"],
  ["noon", "lunch", "lunch|(?:dopahar|dopeher|dupahar) (?:ke|ka|ki) (?:khane|khaane|khana|khaana)|दोपहर (?:के|का|की) (?:खाने|खाना|भोजन)|(?:madhiyam|madhiya|mathiya) (?:saapadu|saapaadu|saapaattukku)|மதிய (?:உணவு|உணவுக்கு|சாப்பாடு|சாப்பாட்டுக்கு)"],
  ["night", "dinner", "dinner|supper|(?:raat|raath) (?:ke|ka|ki) (?:khane|khaane|khana|khaana)|रात (?:के|का|की) (?:खाने|खाना|भोजन)|(?:iravu|raathiri|night) (?:saapadu|saapaadu|saapaattukku)|இரவு (?:உணவு|உணவுக்கு|சாப்பாடு|சாப்பாட்டுக்கு)"],
];
/** The meals the words name. "After lunch" is not any food: it keeps iron and calcium apart. */
export const mealsIn = (words: string): { slot: Slot; name: string }[] => { const s = plain(words); return MEAL_TIMES.filter(([, , w]) => find(s, w)).map(([slot, name]) => ({ slot, name })); };
export const foodText = (f: Food) => ({ before: "Before food", after: "After food", with: "With food", empty: "Empty stomach" })[f];

// ---------- Duration ----------

const SPAN: [number, string][] = [
  [1, "day|days|nights|d|din|dino|dinon|दिन|दिनों|naal|naatkal|naalukku|naal ku|நாள்|நாட்கள்|நாளைக்கு|நாட்களுக்கு"],
  [7, "week|weeks|wk|wks|w|hafte|hafta|haftey|hafton|हफ्ते|हफ्ता|हफ्तों|सप्ताह|vaaram|vaarangal|வாரம்|வாரங்கள்|வாரத்துக்கு"],
  [30, "month|months|mth|mths|mahine|mahina|maheene|maheena|mahino|महीने|महीना|महीनों|maasam|masam|madham|maatham|மாதம்|மாதங்கள்|மாசம்"],
  [365, "year|years|saal|साल|varusham|வருடம்"],
];
/** Days said as a length of treatment. "5 din baad" and "5 din se" are not lengths. */
export function parseDuration(text: string): Parsed<Duration> {
  if (!text.trim()) return none();
  // "x 1/12" is one month, "2/52" two weeks and "5/7" five days.
  const short = /(?:^|[\sx×])(\d{1,2})\s*\/\s*(7|52|12)(?![\d/])/i.exec(text);
  if (short && /^\s*(?:x|×|for)?\s*\d{1,2}\s*\/\s*\d{1,2}\s*$/i.test(text)) return { value: { days: Number(short[1]) * { 7: 1, 52: 7, 12: 30 }[short[2] as "7" | "52" | "12"] } };
  const s = withoutRhythm(plain(text)).replace(/ an? (?=week|month|year)/g, " 1 ").replace(/(?<= \d+) (?:more|aur|और|extra)(?= )/g, "").replace(/ (?:aur|और|another) (?=\d+ )/g, " ");
  // "10 to 14 days", "3-5 days", "paanch se saat din". The longer one is what gets bought.
  for (const [size, words] of SPAN) {
    const m = new RegExp(`(?<= )(${N}) (?:-|–|to|se|or|ya|से|या) (${N}) (?:${words})(?= )(?! (?:baad|later|ago|pehle|back|बाद|पहले))`, "u").exec(s);
    if (m && Number(m[1]) < Number(m[2]) && Number(m[2]) * size <= 365 && !/ (?:every|har|हर|alternate) $/.test(s.slice(0, m.index))) return { value: { days: Math.round(Number(m[2]) * size), from: Math.round(Number(m[1]) * size) } };
  }
  const found: number[] = [];
  for (const [days, words] of SPAN) {
    const re = new RegExp(`(?<= )(${N}) (?:${words})(?= )(?! (?:baad|bad|later|ago|pehle|se|back|बाद|से|पहले|kazhichu|kalichu|piragu|apram|appuram|munnadi|aa|கழித்து|பிறகு|முன்|chhod|chod|chhodkar|vittu|chhor|old|(?:ka|ki) (?!likh|de |dawa|dawai|goli|medicine)\\S|me |mein |में |a week|per week|in a week))(?! (?:me |mein |में )?(?:${N}) (?:${TIMES}))`, "gu");
    for (let m = re.exec(s); m; m = re.exec(s)) {
      if (/(?<= )(?:after|in|every|har|har|alternate|since|for the last|last|past|pichhle|pichle|हर|review|r w|rw|follow up|followup|recheck|repeat after|(?:week|hafte|hafta|हफ्ते|vaarathula) (?:me|mein|में)|week) $/.test(s.slice(0, m.index))) continue;
      const v = Number(m[1]);
      if (v > 0 && v <= 365) found.push(Math.round(v * days));
    }
  }
  // "Aaj aur kal" is two days of it, unless it says when to come.
  if (!found.length && find(s, "(?:aaj|today|आज|innaikku|இன்னைக்கு) (?:aur |and |और |, )?(?:kal|tomorrow|कल|naalaikku|நாளைக்கு)(?! (?:aana|aaiye|aao|dikhana|come|आना|आइए|vaanga|வாங்க))")) found.push(2);
  // "1-0-0 x3" gives its length as a bare number.
  const bare = /^\s*[x×]\s*(\d{1,2})\s*$/i.exec(text);
  if (bare) found.push(Number(bare[1]));
  const distinct = [...new Set(found)];
  if (distinct.length === 1) return { value: { days: distinct[0] } };
  if (distinct.length > 1) return { value: null, question: `${distinct[0]} days or ${distinct[1]} days?`, choices: distinct.slice(0, 3).map((d) => ({ label: `${d} days`, value: `${d} days` })) };
  if (find(s, "ongoing|continue|continued|lifelong|life long|long term|chalu|chalti|chalne|chalta|jaari|jari|hamesha|always|regular|regularly|चालू|हमेशा|जारी|thodarndhu|தொடர்ந்து|cst")) return { value: { ongoing: true } };
  return none();
}
export const durationText = (d: Duration) => ("ongoing" in d ? "Ongoing" : `${d.from ? `${d.from} to ` : ""}${d.days} ${d.days === 1 ? "day" : "days"}`);

// ---------- Strength ----------

export type StrengthUnit = "" | "mg" | "mcg" | "iu" | "%" | "meq";
/** Each amount is in `unit`, with grams already turned into mg. `per` is ml for a liquid. */
export type SaidStrength = { amounts: number[]; unit: StrengthUnit; per: number | null };
const MASS = "mg|mgs|milligram|milligrams|miligram|मिलीग्राम|एमजी|மில்லிகிராம்|எம்ஜி|mcg|ug|µg|μg|microgram|micrograms|माइक्रोग्राम|gm|gms|g|gram|grams|ग्राम|iu|units|unit|यूनिट|k|%|percent|pct|meq";

export function strengthUnit(word: string): { unit: StrengthUnit; times: number } | null {
  if (find(` ${word} `, "mg|mgs|milligram|milligrams|miligram|मिलीग्राम|एमजी|மில்லிகிராம்|எம்ஜி")) return { unit: "mg", times: 1 };
  if (find(` ${word} `, "mcg|ug|µg|μg|microgram|micrograms|माइक्रोग्राम")) return { unit: "mcg", times: 1 };
  if (find(` ${word} `, "gm|gms|g|gram|grams|ग्राम")) return { unit: "mg", times: 1000 };
  if (find(` ${word} `, "iu|units|unit|यूनिट")) return { unit: "iu", times: 1 };
  if (find(` ${word} `, "%|percent|pct")) return { unit: "%", times: 1 };
  if (word === "k") return { unit: "", times: 1000 };
  if (word === "meq") return { unit: "meq", times: 1 };
  return null;
}

export function parseStrength(text: string): SaidStrength | null {
  if (!text.trim()) return null;
  const s = plain(text);
  // "250 mg per 5 ml", "120/5", "250 in 5 ml"
  const liquid = new RegExp(`(?<= )(${N}) ?(${MASS})? ?(?:/|by|बाय|per|in|in each|mein|me|में) (?:each )?(${N}) ?(?:ml|mls|एमएल|millilitre|milliliter)(?= )`, "u").exec(s) ?? /(?<= )(\d{2,4}(?:\.\d+)?) ?(mg)? ?(?:\/|by|per) (5)(?= )(?! (?:days?|weeks?|months?|kg|kilos?|hours?|minutes?) )/.exec(s);
  if (liquid) {
    const u = strengthUnit(liquid[2] ?? "mg");
    return { amounts: [Number(liquid[1]) * (u?.times ?? 1)], unit: u?.unit ?? "mg", per: Number(liquid[3]) };
  }
  const amounts: number[] = [];
  let unit: StrengthUnit = "";
  const words = s.trim().split(" ");
  for (let i = 0; i < words.length; i++) {
    if (!/^\d/.test(words[i])) continue;
    const u = strengthUnit(words[i + 1] ?? "");
    if (!u && find(` ${words[i + 1] ?? ""} `, `ml|${TIMES}|days|${DAY}|${WEEK}|${HOUR}|tablet|tablets|goli|months|mahine`)) continue;
    amounts.push(Number(words[i]) * (u?.times ?? 1));
    if (u?.unit) unit = u.unit;
  }
  return amounts.length ? { amounts, unit, per: null } : null;
}

// ---------- Form, route, side ----------

const FORMS: [string, string][] = [
  ["local", "suppository|suppositories|pessary|pessaries|enema|vaginal (?:tab|tabs|tablets?|cap|caps|capsules?)"],
  ["eye", "e / d|ed drops|eye ?drops?|eyedrops?|aankh (?:ki|me|mein) (?:dawa|boond|drops?)|आंख की दवा|kan sottu|கண் சொட்டு|ophthalmic|eye ointment"],
  ["ear", "ear ?drops?|kaan (?:ki|me|mein) (?:dawa|boond|drops?)|कान की दवा|kaadhu sottu|காது சொட்டு|otic"],
  ["nasal", "nasal|nasal spray|nose drops?|nasal drops?|naak (?:ki|me|mein) (?:dawa|spray|drops?|boond)|नाक (?:की|में) (?:दवा|स्प्रे|ड्रॉप्स|बूंद)|மூக்கு சொட்டு"],
  ["respule", "respules?|nebuli[sz]ations?|nebuli[sz]er|nebule|neb"],
  ["inhaler", "inhaler|inhalers|rotacaps?|rotahaler|mdi|puffer|इनहेलर|இன்ஹேலர்"],
  ["injection", "inj|injection|injections|इंजेक्शन|suyi|sui|ஊசி|oosi"],
  ["cream", "cream|creams|क्रीम|கிரீம்"],
  ["ointment", "ointment|oint|malham|मलहम|களிம்பு"],
  ["gel", "gel|जेल"],
  ["skin", "lotion|shampoo|dusting powder|patch|soap"],
  ["drops", "drops?|oral drops|ड्रॉप्स|boond|சொட்டு"],
  ["syrup", "syp|syr|syrup|syrups|suspension|susp|sirap|सिरप|liquid|tonic|சிரப்|dry syrup"],
  ["sachet", "sachets?|powder|granules|पाउडर"],
  ["capsule", "cap|caps|capsules?|कैप्सूल|காப்ஸ்யூல்"],
  ["tablet", "tab|tabs|tablets?|goli|goliyan|golis|गोली|गोलियां|टैबलेट|maathirai|mathirai|மாத்திரை|pills?"],
];
export const FORM_WORDS = FORMS.map(([, w]) => w).join("|");
export function parseForm(text: string): string | null {
  const s = plain(text);
  return FORMS.find(([, w]) => find(s, w))?.[0] ?? null;
}
export const formText = (f: string) =>
  ({ eye: "eye drops", ear: "ear drops", nasal: "for the nose", respule: "respule", skin: "for the skin", mouth: "for the mouth", local: "suppository or pessary", "tablet~": "tablet, slow release", "capsule~": "capsule, slow release" })[f] ?? f;

export function parseRoute(text: string): string | null {
  const s = plain(text);
  if (find(s, "by mouth|oral|orally|po|per oral|muh se|munh se|मुंह से|vaai vazhiya")) return "By mouth";
  if (find(s, "aankh|eye|eyes|आंख|kan|kannu|கண்")) return "Eye";
  if (find(s, "kaan|ear|ears|कान|kaadhu|காது")) return "Ear";
  if (find(s, "naak|nose|nasal|nostril|नाक|mookku|மூக்கு")) return "Nose";
  if (find(s, "jeebh ke neeche|zubaan ke neeche|sublingual|under the tongue|s l|जीभ के नीचे")) return "Under the tongue";
  if (find(s, "im|intramuscular")) return "Into the muscle";
  if (find(s, "iv|intravenous")) return "Into the vein";
  if (find(s, "sc|subcutaneous|chamdi ke neeche")) return "Under the skin";
  if (find(s, "inhale|inhaled|inhalation|saans se|puff")) return "Breathed in";
  if (find(s, "lagana|lagao|laga|apply|skin|topical|local|external|लगाना|chamdi|तवचा|thadavunga")) return "On the skin";
  return null;
}

export function parseSide(text: string, eye = false): "left" | "right" | "both" | null {
  // "Aap dono lagana" is two people, and not two sides.
  const s = plain(text).replace(/ (?:aap|hum|tum|un|in|pati patni|आप|हम) (?:dono|donon|दोनों)(?= )| both of (?:you|them)(?= )/g, " ");
  if (find(s, `both|dono|donon|दोनों|rendu pakkam|bilateral|ou|b l|இரண்டு${eye ? "|be|b e|each eye" : ""}`)) return "both";
  const left = find(s, `left|baayi|baayin|baayen|baaye|bayi|bayan|baayan|बाएं|बायां|बायीं|बाईं|idadhu|idathu|இடது${eye ? "|os|le|l e" : ""}`);
  const right = find(s, `right|daayi|daayin|daayen|daaye|dayi|dayan|daahina|dahina|dahine|दाएं|दायां|दायीं|दाईं|valadhu|valathu|வலது${eye ? "|od|re|r e" : ""}`);
  if (left && right) return null;
  return left ? "left" : right ? "right" : null;
}

// ---------- Review date ----------

const MONTHS = ["january|jan", "february|feb", "march|mar", "april|apr", "may", "june|jun", "july|jul", "august|aug", "september|sept|sep", "october|oct", "november|nov", "december|dec"];
const DAY_MS = 86400000;
export const addDays = (iso: string, days: number) => new Date(Date.parse(`${iso.slice(0, 10)}T00:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10);

/** "7 days", "ek mahine baad", "7th May", "kal", "next Monday". The last value after a correction wins. */
export function parseReview(text: string, today: string): Parsed<{ days: number; date: string }> {
  const cut = /^[\s\S]*(?:\bsorry\b|\bnahi\b|\bno,|\bactually\b|नहीं|\bi mean\b)/iu.exec(text);
  const tail = cut ? text.slice(cut[0].length) : "";
  if (tail) {
    const later = parseReview(tail, today);
    if (later.value) return later;
  }
  // "RV 3/12" is three months, "3/52" three weeks and "3/7" three days. A date such as 3/12/2026 is not.
  const short = /(?<![\d/])(\d{1,2})\s*\/\s*(7|52|12)(?![\d/])/.exec(text);
  // "Review on 28/12" is a date. Twenty-eight months is nobody's review, and once printed a day in 2029.
  if (short && Number(short[1]) <= { 7: 14, 52: 12, 12: 12 }[short[2] as "7" | "52" | "12"] && !/\bon\s*$/i.test(text.slice(0, short.index))) {
    const days = Number(short[1]) * { 7: 1, 52: 7, 12: 30 }[short[2] as "7" | "52" | "12"];
    return { value: { days, date: addDays(today, days) } };
  }
  const s = plain(text.replace(/(\d+)(?:st|nd|rd|th)\b/gi, "$1")).replace(/ an? (?=week|month|year)/g, " 1 ");
  const out = (days: number) => ({ value: { days, date: addDays(today, days) } });
  for (let m = 0; m < 12; m++) {
    const hit = find(s, `(\\d{1,2}) (?:on |of )?(?:${MONTHS[m]})`) ?? find(s, `(?:${MONTHS[m]}) (\\d{1,2})`);
    if (!hit) continue;
    const day = Number(hit[1]);
    const stated = find(s, "20\\d\\d")?.[0];
    const year = Number(stated ?? today.slice(0, 4));
    const at = (y: number) => `${y}-${String(m + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
    let date = at(year);
    if (Number.isNaN(Date.parse(date)) || new Date(`${date}T00:00:00Z`).getUTCDate() !== day) return { value: null, question: "Which date?" };
    if (date < today.slice(0, 10) && !stated) date = at(year + 1);
    return out(Math.round((Date.parse(date) - Date.parse(today.slice(0, 10))) / DAY_MS)).value.days >= 0 ? { value: { days: Math.round((Date.parse(date) - Date.parse(today.slice(0, 10))) / DAY_MS), date } } : none();
  }
  const spans: { at: number; end: number; days: number }[] = [];
  for (const [days, words] of [...SPAN, [1 / 24, "hours?|hrs?|ghante|ghanta|घंटे|घंटा|mani neram"] as [number, string]]) {
    const re = new RegExp(`(?<= )(${N}) (?:${words})(?= )`, "gu");
    for (let m = re.exec(s); m; m = re.exec(s)) if (days >= 1 || Number(m[1]) % 24 === 0) spans.push({ at: m.index, end: m.index + m[0].length, days: Math.round(Number(m[1]) * days) });
  }
  spans.sort((a, b) => a.at - b.at);
  let last = spans.at(-1);
  // "1 week and 2 days" is nine days, and once lost the week.
  for (let i = spans.length - 2; last && i >= 0 && spans[i].days > last.days && /^ (?:(?:and|aur|और) )?$/.test(s.slice(spans[i].end, last.at)); i--) last = { ...spans[i], end: last.end, days: spans[i].days + last.days };
  if (last && last.days <= 730) return out(last.days);
  if (find(s, "parso|parson|परसों|day after tomorrow|naalai marunaal|நாளை மறுநாள்")) return out(2);
  if (find(s, "tomorrow|kal|कल|naalaikku|nalaikku|நாளை|நாளைக்கு")) return out(1);
  // "Hafte baad" with no number is one week.
  if (find(s, "(?:hafte|hafta|week|saptah|हफ्ते|हफ्ता|सप्ताह|vaaram|வாரம்) (?:ke |के )?(?:baad|bad|later|बाद|kazhichu|kalichu|kazhithu|கழிச்சு|கழித்து)")) return out(7);
  if (find(s, "(?:mahine|mahina|month|महीने|महीना|maasam|masam|மாசம்|மாதம்) (?:ke |के )?(?:baad|bad|later|बाद|kazhichu|kalichu|kazhithu|கழிச்சு|கழித்து)")) return out(30);
  if (find(s, "next week|agle hafte|अगले हफ्ते|adutha vaaram|அடுத்த வாரம்")) return out(7);
  if (find(s, "next month|agle mahine|अगले महीने|adutha maasam|அடுத்த மாதம்")) return out(30);
  const wd = find(s, WEEKDAYS)?.[0];
  if (wd) {
    const target = Object.keys(WEEKDAY_EN).findIndex((d) => find(` ${wd} `, WEEKDAY_EN[d].split(" ").join("|")));
    const now = new Date(`${today.slice(0, 10)}T00:00:00Z`).getUTCDay();
    const names = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];
    const want = names.indexOf(Object.keys(WEEKDAY_EN)[target]);
    return out(((want - now + 6) % 7) + 1);
  }
  return none();
}

// ---------- Small word lists other modules share ----------

export const NEGATION = "nahi|nahin|nai|nahee|na|mat|no|not|never|without|don't|dont|doesn't|didn't|denies|denied|नहीं|नही|ना|मत|न|illa|illai|ille|kidaiyathu|vendam|venda|இல்லை|இல்ல|வேண்டாம்|கிடையாது|bina|बिना|absent|negative|nil";
/** "Stop" and "don't take", in every way the pad has met. Said with a condition, a date or a restart, it is not a stop for today. */
export const STOPPING = "leave (?:it|this|that|off|out)|stop|stopped|discontinue|withhold|hold|band|bandh|bund|rok|roko|rokna|rok do|chhod|chhodo|hata|hatao|बंद|रोक|छोड़|छोड|हटा|niruthu|niruthunga|niruththu|niruthidunga|நிறுத்து|நிறுத்துங்க|நிறுத்தவும்|நிறுத்திடுங்க|(?:mat|na|nahi) (?:lo|lena|leni|lijiye|lijiyega|khana|khaiye|khao|dena|do)|(?:मत|न|नहीं) (?:लो|लेना|लेनी|लीजिए|लीजिएगा|खाना|देना)|(?:don't|dont|do not|not|no) (?:take|give|have|use)|skip|omit|pause|(?:edukka|saapida|poda) (?:vendam|koodadhu)|(?:எடுக்க|சாப்பிட|போட) (?:வேண்டாம்|கூடாது)";
/** An injection or a vaccine that was given in the clinic. Nobody has to be told when to take it. */
export const GIVEN = "given|has been given|was given|de diya|de di|laga diya|laga di|lag gaya|lag gayi|lagaya|lagayi|दे दिया|दे दी|लगा दिया|लगा दी|लग गया|potachu|pottachu|போட்டாச்சு|கொடுத்தாச்சு";
export const STOP_WORDS = "stop|stopped|discontinue|band|bandh|बंद|niruthu|niruthunga|niruththu|நிறுத்து|நிறுத்தவும்|நிறுத்துங்க|hata|hatao|हटा|chhod do|chhodo|cancel|withhold|hold";
export const START_WORDS = "start|shuru|शुरू|begin|add|likh|likho|likhna|लिख|prescribe|prescribing|dena|dijiye|dedo|देना|दीजिए|दे|aarambi|kudunga|கொடுங்க|continue|chalu|चालू|rakhiye|rakho|increase|badha|badhao|बढा|decrease|kam karo|ghata|change";
export const ALLERGY_WORDS = "allergy|allergic|allergies|elergy|alergy|alerji|एलर्जी|एलर्जिक|அலர்ஜி|ஒவ்வாமை|ovvamai|rash|rashes|hives|anaphylaxis|reaction|daane|chakatte|soojan ho gayi|reaction hua|sooj gaya|sooj gayi|sooj gaye|sooj jaata|sooj jaati|sooj jata|sooj jati|suj gaya|swelled up|swells up|lips swell|face swelled|सूज गया|सूज गई|सूज जाता";
const FILLERS = "roz|roj|days|day|pe|pr|hour|अ|आ|ko|ka|ki|ke|kar|karke|karo|kariye|me|mein|mai|mai|main|at|in|on|of|the|a|an|to|and|aur|or|ya|ek|tak|only|just|bas|sirf|se|hi|bhi|le|lo|lena|leni|lene|lein|len|lijiye|lijiyega|do|dena|deni|dijiye|den|take|taken|give|given|kha|khaiye|khao|khani|hai|hain|h|ho|hoga|phir|then|also|same|time|times|waqt|samay|wali|wala|please|ji|sir|haan|no|nahi|gap|interval|start|continue|chalu|rakhiye|rakho|rozana|subject|each|every|day|total|maximum|max|most|up|upto|than|more|zyada|jyada|if|needed|required|when|need|sleep|sleeping|sone|sote|jab|tab|toh|को|का|की|के|कर|करके|में|मे|से|और|या|एक|तक|सिर्फ|बस|ही|भी|लेना|लेनी|लेने|लें|लो|लीजिए|लीजिएगा|लेते|दो|देना|दें|दीजिए|खाना|खानी|खाने|है|हैं|फिर|वाली|वाला|जब|तब|तो|समय|वक्त|मत|नहीं|रोज|உடன்|மட்டும்|போடு|போடுங்க|போடவும்|சாப்பிடுங்க|சாப்பிடவும்|எடுங்க|ஒரு|கு|க்கு|la|le|ku|kku|podu|podunga|saapidunga|edunga|vaanga|oru|mattum|x|for|into|with|water|paani|पानी";
/** Words in a timing that nobody here understands. A half-read timing must never look finished. */
export function unknownTimingWords(words: string): string[] {
  return tokens(words)
    .filter((t) => t.n === undefined && /[\p{L}]/u.test(t.c) && !find(` ${t.c} `, `${WHEN_WORDS}|${UNIT_WORDS}|${FORM_WORDS}|${FILLERS}|${EVERY}|${MEALS}|${LATER}`))
    .map((t) => words.slice(t.start, t.end));
}
const MEALS = "tiffin|tiffinukku|saapaattukku|saapaattuku|sapaattukku|saapattukku|டிபன்|டிபனுக்கு|verum|vayithula|vayitril|வெறும்|வயிற்றில்|வயித்துல|minute|minutes|half|meal|meals|lunch|dinner|breakfast|khaane|khaana|खाली|पेट|pet|stomach|empty|saapadu|sapadu|saapitta|sapitta|saapittu|unavu|உணவு|உணவுக்கு|சாப்பிட்ட|சாப்பாட்டுக்கு|சாப்பாடு|सोने|सोते|bedtime|bed|hours|ghante";
const LATER = "as|dono|donon|teeno|teenon|हो|पहले|बाद|liye|लिए|munnadi|munnaadi|mun|munbu|piragu|apram|appuram|முன்|முன்பு|முன்னாடி|பிறகு|பின்|அப்புறம்|monthly|weekly|fortnightly|fortnight|alternate|other|chhod|chod|chhodkar|chodkar|छोड़|छोड़कर|छोडकर|छोड|vittu|விட்டு|eod|qod|dusre|doosre|teesre|दूसरे|तीसरे|month|months|mahine|mahina|महीने|maasam|maasathukku|மாதத்துக்கு|week|weeks|hafte|naalaikku|naal|nerathukku|neram|நேரத்துக்கு|முறை|தடவை|stat|abhi|turant|now|immediately|single|dose|prn|zaroorat|zarurat|jarurat|जरूरत|पडने|padne|pade|par|पर|hone|होने|third|fourth|rd|th|st|nd|hourly|hrly|qd|qid|qds|hs|qhs|bbf|abf|nightly|everyday|roj|rozaana";

/** Words that say when or how long, so they are never a misheard strength. */
export const WHEN_WORDS = `${Object.values(SLOTS).join("|")}|${WEEKDAYS}|${DAY}|${TIMES}|${WEEK}|${HOUR}|od|bd|bid|tds|tid|qid|sos|stat|ac|pc|once|twice|thrice|daily|before|after|with|food|khana|khane|khali|baad|pehle|for|x`;
export { DAY as DAY_WORDS, TIMES as TIMES_WORDS, UNIT_WORDS, HOUR as HOUR_WORDS, WEEK as WEEK_WORDS, N as NUMBER };

/** Numbers in the text with what they measure, for comparing listeners and finding orphans. */
export type SaidNumber = { n: number; kind: "strength" | "days" | "times" | "hours" | "amount" | "age" | "bare"; start: number; end: number; unit: string };
export function numbersIn(text: string): SaidNumber[] {
  const t = tokens(text);
  const out: SaidNumber[] = [];
  t.forEach((x, i) => {
    if (x.n === undefined) return;
    const nextWord = t[i + 1]?.c ?? "";
    const w = ` ${nextWord} `;
    const u = strengthUnit(nextWord);
    const has = (words: string) => !!nextWord && !!find(w, words);
    let kind: SaidNumber["kind"] = "bare";
    if (has("saal|years|year|yrs|yr|साल|vayasu|வயது|kg|kilo|किलो|baje|am|pm|o'clock|बजे|rs|rupees")) kind = "age";
    else if (has(TIMES)) kind = "times";
    else if (has("hourly|hours|hour|hrs|ghante|ghanta|घंटे|mani")) kind = "hours";
    // "650 din mein teen baar" is 650 and then "in a day", not 650 days.
    else if (SPAN.some(([, words]) => has(words)) && x.n <= 365 && !(t[i + 2] && find(` ${t[i + 2].c} `, "me|mein|mai|में|la|il"))) kind = "days";
    // "Dolo 650 tablet" is a strength and a form. Nobody orders 650 tablets at a time.
    else if (x.n > 10 && has(COUNTED_WORDS)) kind = "bare";
    // "Uprise D3 60000 IU" is how strong the capsule is, and nobody injects 200 units of insulin at a time.
    else if (u?.unit === "iu" && x.n >= 200) kind = "strength";
    // "Budecort 0.5 respule" is how strong. "One respule" and "half a respule" are how many, and "one" once printed as 1 mg.
    else if (has(RESPULE) && /\d\.\d/.test(text.slice(x.start, x.end))) kind = "bare";
    else if (nextWord === "a" && find(` ${t[i + 2]?.c ?? ""} `, RESPULE)) kind = "amount";
    else if (nextWord === "ml" || has(UNIT_WORDS)) kind = "amount";
    else if (u && nextWord !== "h") kind = "strength";
    const withUnit = kind !== "bare";
    const unitAt = t[kind === "amount" && nextWord === "a" ? i + 2 : i + 1];
    out.push({ n: x.n * (kind === "strength" ? (u?.times ?? 1) : 1), kind, start: x.start, end: withUnit ? unitAt.end : x.end, unit: withUnit ? unitAt.c : "" });
  });
  return out;
}
