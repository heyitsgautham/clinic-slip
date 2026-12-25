// Reads amounts, timing, food, duration, strength, form, route, side and dates from the exact words.
// English, Roman Hindi, Devanagari, Roman Tamil, Tamil and prescription shorthand.
// Anything with two readings comes back without a value and with a question.

import type { Amount, Choice, Duration, Timing } from "./types";
import { blankStamps, find, fold, plain, tokens } from "./text";

export type Parsed<T> = {
  value: T | null;
  /** Set when the words have more than one reading or need a look. */
  question?: string;
  choices?: Choice[];
};

const none = <T>(): Parsed<T> => ({ value: null });

// ---------- Vocabulary ----------

const DAY = "day|daily|din|dinam|naal|naalaikku|naaliku|nalaikku|दिन|रोज|நாள்|நாளைக்கு|நாளுக்கு|தினம்";
const TIMES = "times|time|baar|bar|baari|dafa|dafe|martaba|बार|दफा|velai|vela|vaelai|வேளை|thadava|thadavai|தடவை|murai|முறை";
const WEEK = "week|weekly|hafte|hafta|haftey|hafton|हफ्ते|हफ्ता|हफ्तें|सप्ताह|vaaram|vaarathukku|varathukku|vaarathula|வாரம்|வாரத்துக்கு|வாரத்திற்கு|வாரத்தில்";
const HOUR = "hours|hour|hrs|hr|h|hourly|hrly|ghante|ghanta|ghanton|घंटे|घंटा|घण्टे|mani|மணி|மணிநேரத்துக்கு|மணிநேரம்";
const EVERY = "every|each|har|हर|q|per";
const WEEKDAYS = "sunday|monday|tuesday|wednesday|thursday|friday|saturday|itwar|itvar|ravivar|somwar|somvar|mangalwar|mangalvar|budhwar|budhvar|guruwar|guruvar|shukrawar|shukravar|shaniwar|shanivar|रविवार|इतवार|सोमवार|मंगलवार|बुधवार|गुरुवार|शुक्रवार|शनिवार|gnayiru|nyayiru|thingal|sevvai|budhan|viyazhan|velli|sani|ஞாயிறு|திங்கள்|செவ்வாய்|புதன்|வியாழன்|வெள்ளி|சனி";
const WEEKDAY_EN: Record<string, string> = {
  sunday: "sunday itwar itvar ravivar रविवार इतवार gnayiru nyayiru ஞாயிறு", monday: "monday somwar somvar सोमवार thingal திங்கள்", tuesday: "tuesday mangalwar mangalvar मंगलवार sevvai செவ்வாய்",
  wednesday: "wednesday budhwar budhvar बुधवार budhan புதன்", thursday: "thursday guruwar guruvar गुरुवार viyazhan வியாழன்", friday: "friday shukrawar shukravar शुक्रवार velli வெள்ளி", saturday: "saturday shaniwar shanivar शनिवार sani சனி",
};
const SLOTS = {
  morning: "subah|subha|subeh|savere|sawere|morning|mornings|breakfast|nashta|nashte|naashta|naashte|nasta|सुबह|सवेरे|नाश्ते|kaalai|kalai|kaalaiyil|kaalaila|kalaila|காலை|காலையில்|காலைல|qam",
  noon: "dopahar|dopeher|dupahar|dophar|afternoon|noon|lunch|दोपहर|दुपहर|madhiyam|mathiyam|madhyanam|mathyanam|மதியம்|மத்தியானம்|மதியானம்",
  evening: "shaam|sham|shyam|evening|evenings|शाम|saayangalam|sayangalam|saayandhiram|sayanthiram|maalai|மாலை|மாலையில்|சாயங்காலம்|சாயந்திரம்",
  night: "raat|raath|night|nights|bedtime|bed|dinner|hs|sone|sote|sleep|sleeping|रात|सोने|सोते|iravu|raathiri|rathiri|raatri|nightu|இரவு|இரவில்|ராத்திரி|தூங்கும்|qhs",
} as const;
type Slot = keyof typeof SLOTS;
const SLOT_ORDER: Slot[] = ["morning", "noon", "evening", "night"];

const UNITS: [Amount["unit"], string][] = [
  ["tablet", "tab|tabs|tablet|tablets|goli|goliyan|goliya|golian|golis|gholi|टैबलेट|टेबलेट|गोली|गोलियां|गोलिया|maathirai|mathirai|maathira|matthirai|மாத்திரை|மாத்திரைகள்|pill|pills"],
  ["capsule", "cap|caps|capsule|capsules|कैप्सूल|காப்ஸ்யூல்"],
  ["ml", "ml|mls|millilitre|millilitres|milliliter|milliliters|milli|एमएल|मिली|cc|எம்எல்|மில்லி"],
  ["spoon", "chammach|chamach|chamcha|chamche|chammache|चम्मच|spoon|spoons|spoonful|teaspoon|teaspoons|tsp|tablespoon|tablespoons|tbsp|karandi|கரண்டி|ஸ்பூன்"],
  ["drop", "drop|drops|boond|boondein|boonde|bund|बूंद|बूंदें|sottu|chottu|சொட்டு|gtt|gtts"],
  ["puff", "puff|puffs|पफ|பஃப்|rotacap|rotacaps|inhalation|inhalations|spray|sprays"],
  ["unit", "unit|units|iu|यूनिट|யூனிட்"],
  ["sachet", "sachet|sachets|packet|packets|pudiya|पैकेट|पुड़िया|பாக்கெட்"],
];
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
    case "spaced":
      return t.times / t.days;
  }
}

function pattern(whole: string): Timing | null {
  const text = blankStamps(whole);
  // 1-0-1, 1+0+1, ½-0-½, 20-0-10, 1-1-1-1. An "x" starts a length, as in "1-0-1 x 5 days".
  const m = /(?<![\d./-])((?:\d+(?:\.\d+)?|½|1\/2)(?:\s*[-–—+]\s*(?:1\/2|\d+(?:\.\d+)?|½)){2,3})(?![\d/-]|\s*mg)/u.exec(text);
  if (m) {
    const v = m[1].split(/\s*[-–—+]\s*/).map((p) => (p === "½" || p === "1/2" ? 0.5 : Number(p)));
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

function slotCounts(s: string, amount: number | null, units: boolean): { t: Timing; count: number } | null {
  const most = units || find(s, "units?|iu|यूनिट|யூனிட்|ml|drops?|boond|puffs?") ? 200 : MOST_AT_ONCE;
  const words = s.trim().split(" ").filter((w) => !/^\d/.test(w) || Number(w) <= most);
  const slotOf = (w: string) => SLOT_ORDER.find((k) => find(` ${w} `, SLOTS[k]));
  const isUnit = (w: string) => !!find(` ${w} `, UNIT_WORDS);
  const skip = (w: string) => isUnit(w) || !!find(` ${w} `, "ko|me|mein|at|in|the|every|each|before|after|and|aur|ek|को|में|और|-|se|pehle|ke|ki|baad|roz|roj|rozana|daily|रोज|रोजाना|din|दिन|thinamum|dhinamum|தினமும்");
  const blocked = (w: string | undefined) => !!w && !!find(` ${w} `, `${TIMES}|${DAY}|days|dino|${WEEK}|weeks|${HOUR}|mg|mcg|ml|month|months|mahine`);
  const at: { slot: Slot; before: number | null; after: number | null }[] = [];
  words.forEach((w, i) => {
    const slot = slotOf(w);
    if (!slot) return;
    let b: number | null = null;
    for (let j = i - 1; j >= 0 && j >= i - 3; j--) {
      if (/^\d/.test(words[j])) {
        if (!blocked(words[j + 1])) b = Number(words[j]);
        break;
      }
      if (!skip(words[j]) || slotOf(words[j])) break;
    }
    let a: number | null = null;
    for (let j = i + 1; j < words.length && j <= i + 3; j++) {
      if (/^\d/.test(words[j])) {
        if (!blocked(words[j + 1])) a = Number(words[j]);
        break;
      }
      if (!skip(words[j]) || slotOf(words[j])) break;
    }
    at.push({ slot, before: b, after: a });
  });
  if (!at.length) return null;
  const useBefore = at[0].before !== null;
  const out: Record<Slot, number> = { morning: 0, noon: 0, evening: 0, night: 0 };
  let last: number | null = amount;
  for (const x of at) {
    const said = useBefore ? x.before : x.after;
    if (said !== null) last = said;
    out[x.slot] = said ?? (useBefore ? last : amount) ?? 1;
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
  const next = new RegExp(`(?<= )(?:${body.split("|").map(fold).join("|")})(?= )`, "u");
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
const PER_WEEK = `weekly|${ONCE} (?:a |per |in a |every |har )?(?:${WEEKS})|1 (?:a )?week|(?:${EVERY}) (?:${WEEKS})|(?:${WEEKS}) (?:me |mein |में )?${ONCE}|qweek|qwk`;
const PER_MONTH = `monthly|(?:${EVERY}) (?:${MONTHS_LONG})|(?:${MONTHS_LONG}) ${ONCE}|${ONCE} (?:a |per |in a |every |har )?(?:${MONTHS_LONG})`;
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
  if (on.length > 1) return neat(on.length, 7, "week", on);
  if (find(s, PER_WEEK)) return neat(1, 7, "week", on);
  if (on.length === 1 && find(s, `(?:${EVERY}|on|only) (?:${WEEKDAYS})|(?:${WEEKDAYS}) (?:ko|को|only|andru|அன்று|கிழமை)`)) return neat(1, 7, "week", on);
  return null;
}
const weekdaysIn = (s: string): string[] => {
  const seen = s.trim().split(" ").flatMap((w) => Object.keys(WEEKDAY_EN).filter((d) => find(` ${w} `, WEEKDAY_EN[d].split(" ").join("|"))));
  return Object.keys(WEEKDAY_EN).slice(1).concat("sunday").filter((d) => seen.includes(d)).map((d) => d[0].toUpperCase() + d.slice(1));
};
/** Once a week and every other day keep their own kinds, so one order has one shape. */
function neat(times: number, days: number, per?: "week" | "month", on: string[] = []): Timing {
  if (times === 1 && days === 7) return on.length === 1 ? { kind: "weekly", day: on[0] } : { kind: "weekly" };
  if (times === 1 && days === 2) return { kind: "alternate" };
  if (times === days) return { kind: "times", perDay: 1 };
  return { kind: "spaced", times, days, ...(per ? { per } : {}), ...(on.length > 1 ? { on } : {}) };
}

const CHOICE_ONCE: Choice[] = [
  { label: "Once a day", value: "once a day" },
  { label: "Only once", value: "stat" },
];

/** `eye` is true for eye medicines, where OD means the right eye. */
export function parseTiming(text: string, opts: { eye?: boolean; amount?: number | null; insulin?: boolean } = {}): Parsed<Timing> {
  if (!text.trim()) return none();
  const s = plain(text);
  const amount = opts.amount ?? null;
  const got: { t: Timing; from: "pattern" | "slots" | "count" | "every" | "week" | "other" }[] = [];

  const p = pattern(text);
  if (p) got.push({ t: p, from: "pattern" });

  // "Teen se zyada nahi" and "not more than 3 times" set a limit, not a schedule.
  const limit = find(s, `(${N}) (?:(?:${TIMES}) )?(?:se|say|से) (?:zyada|jyada|jada|zyaada|adhik|ज्यादा|अधिक) (?:nahi|nahin|mat|na|नहीं|मत)|(?:not more than|no more than|maximum|max|at most|up to|upto|zyada se zyada|jyada se jyada|ज्यादा से ज्यादा|adhikapatcham|அதிகபட்சம்) (${N})(?! (?:mg|mcg|tablet|tablets|goli|days|din))`);
  const cap = Number(limit?.[1] ?? limit?.[2] ?? 0);
  if (cap >= 1 && cap <= 8 && Number.isInteger(cap) && !p) return { value: { kind: "asNeeded", maxPerDay: cap } };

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
      ...(find(s, "bd|bid|bds|twice|2 time") ? [2] : []),
      ...(find(s, "tds|tid|thrice") ? [3] : []),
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
  if (slots && !p) got.push({ t: slots.t, from: "slots" });

  if (find(s, "bbf|abf") && !slots && !p) got.push({ t: daily(1), from: "slots" });
  if (find(s, "stat|abhi|turant|immediately|right now|single dose|अभी|तुरंत|ippo|ippove|இப்போது|இப்போ|உடனே")) got.push({ t: { kind: "once" }, from: "other" });
  const needed = find(s, "sos|prn|as needed|as required|if needed|if required|when needed|when required|only if needed|(?:hone par|ho to|ho tab|ho toh|hua to|होने पर|हो तो|हुआ तो|irundhal|irundha|vandhal|இருந்தால்|வந்தால்|if there is .{2,12})|(?:zaroorat|zarurat|jarurat|jaroorat|zarurath) (?:ho|pade|padne|hone|par|lage)[a-z]*(?: .{0,6})?|जरूरत (?:हो|पडने|पडे|लगे|होने).{0,8}|thevai ?pattaal|theva ?patta|தேவைப்பட்டால்|தேவை பட்டால்");

  const distinct = got.filter((g, i) => got.findIndex((h) => JSON.stringify(h.t) === JSON.stringify(g.t)) === i);
  // A plain "daily" beside something more exact adds nothing.
  if (!distinct.length && !needed && find(s, "daily|roz|rozana|roj|everyday|every day|har din|हर दिन|रोज|रोजाना|thinamum|dhinamum|dinamum|தினமும்|nightly")) distinct.push({ t: { kind: "times", perDay: 1 }, from: "count" });

  if (needed) {
    const most = distinct.map((d) => perDay(d.t)).find((x) => x !== null && x >= 1);
    return { value: most ? { kind: "asNeeded", maxPerDay: Math.floor(most) } : { kind: "asNeeded" } };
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

const COUNT = ["", "Once", "Twice", "3 times", "4 times", "5 times", "6 times", "7 times", "8 times"];
const half = (n: number) => (n === 0.5 ? "½" : Number.isInteger(n) ? String(n) : String(n).replace(/\.5$/, "½"));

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
      if (t.per && t.days === size) return `${often} a ${t.per}${t.on?.length ? `, ${t.on.join(", ")}` : ""}`;
      return `${t.times === 1 ? "" : `${often} `}${t.times === 1 ? "Every" : "every"} ${t.days / size} ${t.per ?? "day"}s`;
    }
    case "once":
      return "Once only, now";
    case "asNeeded":
      return t.maxPerDay ? `Only if needed, up to ${t.maxPerDay} a day` : "Only if needed";
  }
}
/** Words that parse back to the same timing, for a tapped choice. */
export function timingWords(t: Timing): string {
  if (t.kind === "daily") return `${t.morning}-${t.noon}-${t.evening}-${t.night}`;
  if (t.kind === "asNeeded") return t.maxPerDay ? `sos ${t.maxPerDay} times a day` : "sos";
  if (t.kind === "once") return "stat";
  return timingText(t).toLowerCase();
}

// ---------- Amount ----------

/** `form` supplies the unit only when the words give a bare count, as in "ek subah". */
export function parseQuantity(text: string, form?: string | null): Parsed<Amount> {
  if (!text.trim()) return none();
  const s = plain(text);
  if (find(s, `${N} (?:-|to|se|or|ya) ${N} (?:${UNIT_WORDS})`) && !/\d\s*-\s*\d\s*-\s*\d/.test(text)) return { value: null, question: "Two amounts heard. Which one?" };
  // A dose pattern or a gap in hours is timing, not an amount.
  if (/\d\s*[-–+]\s*\d/.test(text) && !find(s, UNIT_WORDS)) return none();
  const apply = find(s, "lagana|lagao|lagaana|lagaye|lagayein|laga|apply|application|thin layer|लगाना|लगाएं|लगाए|लगाओ|thadavunga|போடவும்|தடவவும்");
  for (const [unit, words] of UNITS) {
    const m = find(s, `(${N}) ?(?:${words})`);
    if (!m) continue;
    const value = Number(m[1]);
    // "Dolo 650 tablet" is a strength and a form, not 650 tablets.
    if (value <= 0 || (value > 10 && (unit === "tablet" || unit === "capsule"))) return none();
    if (unit === "spoon") {
      const big = find(s, "tablespoon|tablespoons|tbsp");
      const size = big ? 15 : 5;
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
  const plural = a.value > 1 && a.unit !== "ml";
  return `${a.unit === "ml" ? a.value : half(a.value)} ${a.unit}${plural ? "s" : ""}`;
}

// ---------- Food ----------

export type Food = "before" | "after" | "with" | "empty";
export function parseFood(text: string): Parsed<Food> {
  const s = plain(text);
  const meal = "food|meal|meals|breakfast|lunch|dinner|khana|khane|khaane|khaana|nashta|nashte|naashta|naashte|nasta|खाना|खाने|भोजन|नाश्ते|saapadu|sapadu|saapaadu|saapittu|உணவு|உணவுக்கு|சாப்பாடு|சாப்பாட்டுக்கு";
  const hits = new Set<Food>();
  if (find(s, "khali pet|khaali pet|खाली पेट|empty stomach|verum vayi(?:r|tr|tt)(?:u|il|hil|ula)?|verum vayithula|வெறும் வயிற்றில்|வெறும் வயிறு|வெறும் வயித்துல|empty")) hits.add("empty");
  if (find(s, `ac|bbf|before (?:any |the |your )?(?:${meal})|(?:${meal}) (?:se|ke|से|के) (?:${N} |karib )?(?:ghante|ghanta|minute|minutes|min|घंटे|घंटा|मिनट) (?:pehle|pahle|पहले)|(?:${meal}) (?:se|ke|से|के|ku|kku)? ?(?:pehle|pahle|phle|pehele|पहले|munnadi|munnaadi|mun|munbu|முன்|முன்பு|முன்னாடி)|(?:saapidu|sapidu|saapida|sapida|saapidara|saapadara)[a-z]* (?:munnadi|munnaadi|mun|munbu)|சாப்பிடும் முன்|சாப்பிடுவதற்கு முன்|சாப்பிடறதுக்கு முன்னாடி|pre ?meal`)) hits.add("before");
  if (find(s, `pc|abf|after (?:any |the |your )?(?:${meal})|(?:${meal}) (?:ke|के) (?:${N} )?(?:ghante|ghanta|minute|minutes|min|घंटे|घंटा|मिनट) (?:baad|बाद)|(?:${meal}) (?:ke|के|ku|kku)? ?(?:baad|bad|baadh|बाद|piragu|piragu|apram|appuram|பிறகு|பின்|அப்புறம்)|(?:saapitta|sapitta|saapta|sapta|saapittu|sapittu|saaptu)[a-z]* (?:piragu|piragu|apram|appuram|apparam)|சாப்பிட்ட பிறகு|சாப்பிட்ட பின்|சாப்பிட்டு|சாப்பிட்ட அப்புறம்|post ?meal`)) hits.add("after");
  if (find(s, `with (?:${meal})|(?:${meal}) (?:ke|के) (?:saath|sath|साथ)|along with food|cc food|saapadu kooda|உணவுடன்|சாப்பாட்டுடன்`)) hits.add("with");
  if (hits.size === 1) return { value: [...hits][0] };
  if (hits.size > 1) {
    const all = [...hits];
    return { value: null, question: `${foodText(all[0])} or ${foodText(all[1]).toLowerCase()}?`, choices: all.map((f) => ({ label: foodText(f), value: foodText(f).toLowerCase() })) };
  }
  return none();
}
export const foodText = (f: Food) => ({ before: "Before food", after: "After food", with: "With food", empty: "Empty stomach" })[f];

// ---------- Duration ----------

const SPAN: [number, string][] = [
  [1, "day|days|d|din|dino|dinon|दिन|दिनों|naal|naatkal|naalukku|naal ku|நாள்|நாட்கள்|நாளைக்கு|நாட்களுக்கு"],
  [7, "week|weeks|wk|wks|w|hafte|hafta|haftey|hafton|हफ्ते|हफ्ता|हफ्तों|सप्ताह|vaaram|vaarangal|வாரம்|வாரங்கள்|வாரத்துக்கு"],
  [30, "month|months|mth|mths|mahine|mahina|maheene|maheena|mahino|महीने|महीना|महीनों|maasam|masam|madham|maatham|மாதம்|மாதங்கள்|மாசம்"],
  [365, "year|years|saal|साल|varusham|வருடம்"],
];
/** Days said as a length of treatment. "5 din baad" and "5 din se" are not lengths. */
export function parseDuration(text: string): Parsed<Duration> {
  if (!text.trim()) return none();
  const s = withoutRhythm(plain(text)).replace(/ an? (?=week|month|year)/g, " 1 ");
  const found: number[] = [];
  for (const [days, words] of SPAN) {
    const re = new RegExp(`(?<= )(${N}) (?:${words})(?= )(?! (?:baad|bad|later|ago|pehle|se|back|बाद|से|पहले|kazhichu|kalichu|piragu|apram|appuram|munnadi|aa|கழித்து|பிறகு|முன்|chhod|chod|chhodkar|vittu|chhor|old|ka |ki |me |mein |में |a week|per week|in a week))(?! (?:me |mein |में )?(?:${N}) (?:${TIMES}))`, "gu");
    for (let m = re.exec(s); m; m = re.exec(s)) {
      if (/(?<= )(?:after|in|every|har|har|alternate|since|for the last|last|past|pichhle|pichle|हर|review|r w|rw|follow up|followup|recheck|repeat after|(?:week|hafte|hafta|हफ्ते|vaarathula) (?:me|mein|में)|week) $/.test(s.slice(0, m.index))) continue;
      const v = Number(m[1]);
      if (v > 0 && v <= 365) found.push(Math.round(v * days));
    }
  }
  const distinct = [...new Set(found)];
  if (distinct.length === 1) return { value: { days: distinct[0] } };
  if (distinct.length > 1) return { value: null, question: `${distinct[0]} days or ${distinct[1]} days?`, choices: distinct.slice(0, 3).map((d) => ({ label: `${d} days`, value: `${d} days` })) };
  if (find(s, "ongoing|continue|continued|lifelong|life long|long term|chalu|chalti|chalne|chalta|jaari|jari|hamesha|always|regular|regularly|चालू|हमेशा|जारी|thodarndhu|தொடர்ந்து|cst")) return { value: { ongoing: true } };
  return none();
}
export const durationText = (d: Duration) => ("ongoing" in d ? "Ongoing" : `${d.days} ${d.days === 1 ? "day" : "days"}`);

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
  const liquid = new RegExp(`(?<= )(${N}) ?(${MASS})? ?(?:/|by|बाय|per|in|in each|mein|me|में) (?:each )?(${N}) ?(?:ml|mls|एमएल|millilitre|milliliter)(?= )`, "u").exec(s) ?? /(?<= )(\d{2,4}) ?(mg)? ?(?:\/|by) (5)(?= )/.exec(s);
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
  ["eye", "eye ?drops?|eyedrops?|aankh (?:ki|me|mein) (?:dawa|boond|drops?)|आंख की दवा|kan sottu|கண் சொட்டு|ophthalmic|eye ointment"],
  ["ear", "ear ?drops?|kaan (?:ki|me|mein) (?:dawa|boond|drops?)|कान की दवा|kaadhu sottu|காது சொட்டு|otic"],
  ["nasal", "nasal|nasal spray|nose drops?|nasal drops?|naak (?:ki|me|mein) (?:dawa|spray|drops?|boond)|नाक (?:की|में) (?:दवा|स्प्रे|ड्रॉप्स|बूंद)|மூக்கு சொட்டு"],
  ["respule", "respules?|nebuli[sz]ations?|nebuli[sz]er|nebule|neb"],
  ["inhaler", "inhaler|inhalers|rotacaps?|rotahaler|mdi|puffer|इनहेलर|இன்ஹேலர்"],
  ["injection", "inj|injection|injections|vial|ampoule|इंजेक्शन|suyi|sui|ஊசி|oosi"],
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
  const s = plain(text);
  if (find(s, "both|dono|donon|दोनों|rendu pakkam|bilateral|ou|b l|இரண்டு")) return "both";
  const left = find(s, `left|baayi|baayin|baayen|baaye|bayi|bayan|baayan|बाएं|बायां|बायीं|बाईं|idadhu|idathu|இடது${eye ? "|os" : ""}`);
  const right = find(s, `right|daayi|daayin|daayen|daaye|dayi|dayan|daahina|dahina|dahine|दाएं|दायां|दायीं|दाईं|valadhu|valathu|வலது${eye ? "|od" : ""}`);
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
  const s = plain(text.replace(/(\d+)(?:st|nd|rd|th)\b/gi, "$1")).replace(/ an? (?=week|month|year)/g, " 1 ");
  const out = (days: number) => ({ value: { days, date: addDays(today, days) } });
  for (let m = 0; m < 12; m++) {
    const hit = find(s, `(\\d{1,2}) (?:on |of )?(?:${MONTHS[m]})`) ?? find(s, `(?:${MONTHS[m]}) (\\d{1,2})`);
    if (!hit) continue;
    const day = Number(hit[1]);
    const year = Number(today.slice(0, 4));
    const at = (y: number) => `${y}-${String(m + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
    let date = at(year);
    if (Number.isNaN(Date.parse(date)) || new Date(`${date}T00:00:00Z`).getUTCDate() !== day) return { value: null, question: "Which date?" };
    if (date < today.slice(0, 10)) date = at(year + 1);
    return out(Math.round((Date.parse(date) - Date.parse(today.slice(0, 10))) / DAY_MS)).value.days >= 0 ? { value: { days: Math.round((Date.parse(date) - Date.parse(today.slice(0, 10))) / DAY_MS), date } } : none();
  }
  let last: { at: number; days: number } | null = null;
  for (const [days, words] of SPAN) {
    const re = new RegExp(`(?<= )(${N}) (?:${words})(?= )`, "gu");
    for (let m = re.exec(s); m; m = re.exec(s)) if (!last || m.index > last.at) last = { at: m.index, days: Math.round(Number(m[1]) * days) };
  }
  if (last && last.days <= 730) return out(last.days);
  if (find(s, "tomorrow|kal|कल|naalaikku|nalaikku|நாளை|நாளைக்கு")) return out(1);
  if (find(s, "parso|parson|परसों|day after tomorrow")) return out(2);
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
const MEALS = "meal|meals|lunch|dinner|breakfast|khaane|khaana|खाली|पेट|pet|stomach|empty|saapadu|sapadu|saapitta|sapitta|saapittu|unavu|உணவு|உணவுக்கு|சாப்பிட்ட|சாப்பாட்டுக்கு|சாப்பாடு|सोने|सोते|bedtime|bed|hours|ghante";
const LATER = "monthly|weekly|fortnightly|fortnight|alternate|other|chhod|chod|chhodkar|chodkar|छोड़|छोड़कर|छोडकर|छोड|vittu|விட்டு|eod|qod|dusre|doosre|teesre|दूसरे|तीसरे|month|months|mahine|mahina|महीने|maasam|maasathukku|மாதத்துக்கு|week|weeks|hafte|naalaikku|naal|nerathukku|neram|நேரத்துக்கு|முறை|தடவை|stat|abhi|turant|now|immediately|single|dose|prn|zaroorat|zarurat|jarurat|जरूरत|पडने|padne|pade|par|पर|hone|होने|third|fourth|rd|th|st|nd|hourly|hrly|qd|qid|qds|hs|qhs|bbf|abf|nightly|everyday|roj|rozaana";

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
    else if (nextWord === "ml" || has(UNIT_WORDS)) kind = "amount";
    else if (u && nextWord !== "h") kind = "strength";
    const withUnit = kind !== "bare";
    out.push({ n: x.n * (kind === "strength" ? (u?.times ?? 1) : 1), kind, start: x.start, end: withUnit ? t[i + 1].end : x.end, unit: withUnit ? nextWord : "" });
  });
  return out;
}
