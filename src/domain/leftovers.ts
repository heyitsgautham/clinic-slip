// Every word said about a medicine is read again here, whatever the model quoted.
// A later value that differs, a value taken back, or a part nobody used turns into a question or goes to the tray.
// Nothing here ever fills a field in black.

import type { Amount, Choice, Duration, Evidence, Field, Segment, Timing, TrayItem } from "./types";
import { ask, DROP, FIELDS, joined, pin, places, sameRate, withoutStrength, yesNo } from "./line";
import { couldBeMedicine, fits, matchMedicine, strengthsByEar, strengthText, type MedicineList, type Strength } from "./medicines";
import { mentionsIn, type Mention } from "./orphans";
import { saysKeepGoing } from "./compare";
import { NOT_A_DOSE,
  amountText, durationText, foodText, ILL, LIMIT, TO_BUY, numbersIn, parseDuration, parseFood, parseQuantity, parseSide, parseStrength, parseTiming, START_WORDS, timingText, timingWords, unitForForm, unknownTimingWords, type Food, type SaidStrength,
} from "./parse";
import { find, isIndic, key, locate, plain, tokens, type Token } from "./text";
import { COUNTED, isOrder, type Working } from "./rules";
import { addSaid, hasStrings } from "./whole";

/** What this file needs to know of a line while the pad is being built. */
export type Line = Working & { apart?: Evidence[]; said: SaidStrength | null; body: Evidence[]; from?: "previous"; carried: Set<string>; unread: Set<string>; /** A stop with a condition or a date, which prints only as it was said. */ held?: boolean; /** Exact words the reader had no field for. */ instructions?: string[] };

type Name = "strength" | "amount" | "timing" | "food" | "duration";
const VALUES: Name[] = ["strength", "amount", "timing", "food", "duration"];
/** One value read from a stretch of words. */
type Found = { field: Name; label: string; edit: string; start: number; end: number; refused: boolean; same: boolean; part: boolean; /** The same count of doses, said as another kind of time. */ respelled?: boolean; loose?: boolean };

// ---------- Words that take something back ----------

const NO_AFTER = "nahi|nahin|nai|mat|no|galat|wrong|ki jagah|ke badle|ke bajay|(?:hata|badal|badha|bada|ghata) (?:ke|kar)|hatake|hatakar|नहीं|नही|मत|की जगह|के बदले|(?:हटा|बदल|बढ़ा|घटा) (?:के|कर)|हटाकर|बदलकर|vendam|venda|illa|illai|badhila|வேண்டாம்|இல்ல|இல்லை|பதிலா|எடுத்துட்டு";
const NO_BEFORE = "not|instead of|rather than|in place of";
const CHANGE = "sorry|actually|instead|rather|i mean|correction|galti|make it|change it to|change to|make that|सॉरी|गलती|maathi|maaththi|மாத்தி|மாத்துங்க|மன்னிக்கவும்";
/** Weaker words for "do this". On their own they only count when nothing else is said. */
const DO_THIS = "kar do|kar dete|kar dena|kar de|kar dijiye|kar lo|kardo|karo|kijiye|do|dena|deni|dijiye|lena|leni|lo|lijiye|give|take|कर दो|कर देते|कर दीजिए|कर दें|करो|दो|देना|दीजिए|दें|लेना|लो|लीजिए|kudunga|podunga|edunga|கொடுங்க|போடுங்க|எடுங்க";
/** "Metformin nahi dena", "rehne do", "vendam", straight after the name or on their own. */
const TAKE_BACK_VERBS = "dena|deni|de|do|lena|leni|le|lo|lijiye|dijiye|karna|chahiye|likhna|likho|khana|khani|hai|देना|देनी|दो|लेना|लेनी|लो|करना|चाहिए|लिखना|खाना|hoga";
const TAKE_BACK_THAT = "(?:scratch|cancel|forget|leave|drop|skip) (?:that|it|this)|let's not|lets not|let us not";
const TAKE_BACK = `${TAKE_BACK_THAT}|(?:don't|dont|do not|never) (?:take|give|start|use|need|want)|(?:nahi|nahin|mat|na|नहीं|मत|no|not) (?:${TAKE_BACK_VERBS})|(?:rehne|rahne|रहने) (?:do|de|dijiye|दो|दीजिए|दें)|(?:hata|chhod|chod|हटा|छोड़) (?:do|de|dijiye|dena|दो|दीजिए|देना)|(?:band|bandh|बंद|cancel) (?:kar|kare|karo|karein|karna|kijiye|kariye|kar do|कर|करो|करें|करना|कीजिए|करिए)|cancel|leave it|skip it|drop it|not needed|not required|vendam|venda|வேண்டாம்|niruthunga|niruthidunga|நிறுத்துங்க|நிறுத்திடுங்க|stop|discontinue|rok (?:do|de|dijiye)|रोक (?:दो|दें|दीजिए)`;
const TAKE_BACK_BEFORE = "(?:let's|lets|let us|will|should) not (?:take|give|start|use)|(?:don't|dont|do not|never) (?:take|give|start|want|need|use)(?: (?:the|this|that|any))?|no need (?:of|for|to take)(?: (?:the|this|that))?|(?:cancel|stop|skip|drop|discontinue|hold|avoid|remove)(?: (?:the|this|that|your|taking))*|(?:band|bandh) (?:karo|kar do|kijiye|karein)";
/** "Woh band karo", "yeh wali ab nahi leni", "stop it": a stop for whatever was named last, whatever else is said. */
const STOP_THAT = `(?:yeh|ye|yah|isko|ise|iski|usko|use|woh|wo|wahi|यह|ये|इसे|इसको|वो|वह|उसे|उसको|adhu|adha|idhu|அது|அதை|இது) (?:(?:wali|wala|dawa|dawai|goli|cream|syrup|tablet|वाली|दवा|दवाई|गोली|ab|abhi|toh|bhi|अब|अभी) )*(?:${TAKE_BACK})|(?:stop|cancel|drop|skip|scratch|forget) (?:it|that|this)`;
const POINTING = "yeh|ye|yah|yahi|isko|ise|iski|isse|usko|use|wo|woh|wahi|that|this|it|is|one|adhu|athu|idhu|ithu|adha|idha|அது|இது|அதை|இதை|यह|ये|इसे|इसको|वो|वह|उसे|उसको|achha|accha|ok|okay|theek|thik|hai|well|so|toh|bhi|ab|abhi|now|then|please|doctor|let|me|we|us|will|ll|aap|hum|main|अच्छा|ठीक|है|तो|भी|अब|अभी|हम|आप|for|him|her|haan|yes|oh|ah|hmm|the|right";

// ---------- Words that say this is no order ----------

const PAST = "tha|thi|था|थी|थे|(?:lete|leti|khate|khati|dete|rahe|liye|diye|chalte|karte|hote) the|earlier|previously|before this|used to|was|were|had|last time|last visit|last month|last year|pichhli|pichli|pichle|पिछली|पिछले|eduthaanga|eduthanga|eduthen|edutharu|saaptaanga|saapten|kuduthaanga|எடுத்தாங்க|எடுத்தேன்|எடுத்தார்|சாப்பிட்டாங்க|சாப்பிட்டேன்|கொடுத்தாங்க";
/** "Pehle" alone means earlier. After "khane se" it means before food. */
const FIRST = "pehle|pahle|phle|पहले|munnadi|munnaadi|munbu|முன்னாடி|முன்பு";
const FOOD_BEFORE = "(?:se|sabse|सबसे|ghanta|ghante|ghanton|minute|minutes|min|hour|hours|घंटे|घंटा|मिनट|ke|से|के|ku|kku|pet|saapadu|sapadu|saapidum|sapidum|saapida|saapidurathukku|sone|சாப்பாட்டுக்கு|சாப்பிடும்|சாப்பிடுவதற்கு|உணவுக்கு|க்கு|கு)(?= $)";
function isPast(words: string): boolean {
  if (find(words, PAST)) return true;
  const hit = find(words, FIRST);
  return !!hit && !find(words.slice(0, hit.index), FOOD_BEFORE);
}
const TAKING = "leta|leti|lete|le raha|le rahi|le rahe|khata|khati|khate|kha raha|kha rahi|chal raha|chal rahi|chal rahe|chalta|chalti|chalu hai|taking|takes|is on|am on|are on|currently|been|already|se le|li hai|liya|लेता|लेती|लेते|ले रहा|ले रही|ले रहे|खाता|खाती|खाते|चल रही|चल रहा|चलती|edukkaren|edukkuren|edukuren|edukkaraanga|saapduren|saapidaren|saapidren|saapidaraanga|எடுக்கறேன்|எடுக்கிறேன்|எடுக்கறாங்க|சாப்பிடறேன்|சாப்பிடுறேன்|சாப்பிடறாங்க";
/** True when the words say somebody already takes it: "Telma 40 leta hoon", "is on Ecosprin", "do saal se", "strip". */
export const tellsOfTaking = (words: string): boolean =>
  isPast(words) || !!find(words, `${TAKING}|${SINCE}|(?<=^ )(?:(?:he|she|patient|already|still|abhi|ab) )*(?:is |are )?on (?!(?:mon|tues|wednes|thurs|fri|satur|sun)day)|(?:he|she|patient|mother|father|mummy|papa) (?:is )?on|at home|ghar (?:pe|par)|strip|parchi|old medicines?|purani dawa|regular medicines?|usual medicines?|chal rahi|chalti|on regular|dono chal`);
/** "Chalu rakhiye", "continue the same": the doctor says to go on. */
export const saysGoOn = (text: string): boolean => !!find(plain(text), KEEP);
/** Words of the patient or the family, which leave it open whether a medicine is ordered or taken. */
export const theirOwnWords = (words: string): boolean => !!find(words, "main|mai|maine|mujhe|mera|meri|mere|humko|hamare|unko|inko|i|i'm|my|मैं|मुझे|मेरी|मेरा|naan|enakku|நான்|எனக்கு");
/** "Give Dolo", "start Telma", "add Pan": told to somebody, straight before the name. "I give him Dolo" is not one. */
export const toldToGive = (before: string): boolean => {
  const last = plain(before).trim().split(" ").slice(-6).join(" ");
  const hit = find(` ${last} `, "(?:give|start|add|prescribe|begin|giving|starting|adding)(?: (?:him|her|them|the patient|patient|with|on|a|the|tab|tabs|tablet|cap|capsule|syp|syrup|inj|injection|t|c|only|just|also))*(?= $)");
  if (!hit) return false;
  const lead = ` ${last} `.slice(0, hit.index).trim().split(" ");
  return !find(` ${lead.slice(-1)} `, "not|don't|dont|never|didn't|did|to|if|should|can") && !find(` ${lead.slice(-2).join(" ")} `, "i|we|they|she|he|you|main|maine|used|mother|father|who");
};
export const asksSomething = (text: string): boolean => { const p = plain(text); return /[?？]\s*$/.test(text) || !!find(p, `(?:${ASKING})(?= $)`) || !!find(p.trim().split(" ").slice(0, 3).join(" ").replace(/^|$/g, " "), ASKING); };
const ASKING = "kya|kyun|kyon|kitna|kitne|kitni|kab|kaunsi|kaunsa|kaun|which|what|how|why|should i|can i|do i|क्या|क्यों|कितना|कितने|कितनी|कब|कौनसी|कौन|enna|evlo|eppo|எவ்வளவு|என்ன|எப்போ|எப்ப";
/** "Dolo teen baar, samjhe?" is still an order. */
const TAIL = "samjhe|samjhi|samajh gaye|theek hai|theek|thik hai|ok|okay|right|na|understood|got it|clear|समझे|ठीक है|ठीक|purinjudha|புரிஞ்சுதா|sariya|சரியா";
const COMING_BACK = "aana|aaiye|aao|dikhana|dikhaiye|dikhao|batana|bataiye|call|phone|hospital|come|visit|review|vaanga|आना|आइए|दिखाना|दिखाइए|बताना|வாங்க|test|cbc|x - ray|xray|jaanch|जांच";

const CONDITION = `(?:${ILL}) (?:mein|me|में|pe|par|पर)|(?:after|आफ्टर) (?:every|each|एवरी) (?:loose )?(?:motion|stool|मोशन)|(?:har|हर) (?:dast|motion|loose motion|दस्त) (?:ke|के) (?:baad|बाद)|(?:if|whenever|only if|only when) (?:[^ ]+ ){0,4}(?:pain|fever|needed|required|vomiting|temperature|headache|cough|itching|burning|acidity|swelling|breathless|breathlessness|cramps|wheeze|wheezing|vomits|vomit|again|hurts|unbearable|severe|[0-9.]+)(?: again)?|as needed|when needed|when required|sos|prn|(?:jab|जब) (?:bhi |भी )?(?:[^ ]+ ){1,3}(?:ho|hoga|lage|aaye|हो|लगे|आए)|(?:[^ ]+ ){1,2}(?:ho|hone|aaye|aane|lage|lagne|हो|होने|आए|आने|लगे) (?:to|toh|tab|tabhi|par|pe|तो|तब|तभी|पर)|(?:zaroorat|zarurat|jarurat|ज़रूरत|जरूरत) (?:ho|pade|padne|हो|पड़े|पड़ने)(?: (?:to|toh|par|तो|पर))?|(?:[^ ]+ ){1,2}(?:irundha|iruntha|vandha|irundhaa|இருந்தா|இருந்தால்|வந்தா|வந்தால்)`;

/** The reason after an "as needed", as in "for fever" and "dard ke liye". */
const REASON = `for (?:the |a |any |your )?(?:${ILL})|(?:${ILL}) (?:ke liye|के लिए|ke waste)`;
const NEED = "sos|prn|as needed|as required|if needed|when needed|when required|zaroorat|zarurat|jarurat|ज़रूरत|जरूरत";
const SINCE = "(?:\\d+ )?(?:saal|sal|year|years|mahine|months|month|din|days|hafte|weeks|साल|महीने|दिन|varusham|maasam|naal|வருஷம்|மாசம்|நாள்)(?: ho gaye)? (?:se|से|now|aa|ah|ஆ)|for (?:the last |the past |about )(?:many|several|\\d+) (?:years|months)|for (?:many|several|\\d+) years|since";
const UP_OR_DOWN = "badha|badhao|badhana|badhani|increase|double|kam|ghata|ghatao|reduce|decrease|lower|aadhi|0.5|half|बढ़ा|बढ़ाओ|कम|घटा|adhigam|kuraikka|அதிகம்|குறைக்க";
const KEEP = "chalu|continue|chalne do|chalne dijiye|chalti rahegi|chalani|chalni|chalegi|chalao|wahi|same|rakho|rakhiye|rakhna|jaari|carry on|lete rahiye|lete raho|lete rahein|चालू|चलने दो|चलने दीजिए|वही|रखिए|जारी|लेते रहिए|thodarndhu|தொடர்ந்து|thodarunga|தொடருங்க|தொடருங்கள்|தொடரவும்|adhe|அதே|keep taking|keep on";
/** Only somebody writing the order talks like this. */
const WRITING = "likh raha|likh rahi|likh deta|likh deti|likh dete|likho|likhiye|i'll prescribe|i will prescribe|prescribe|prescribing|i'll give|i'll start|i'm giving|start her on|start him on|start you on|लिख रहा|लिख रही|लिख देता|लिख देती|लिखो|ezhudharen|எழுதறேன்";
const DOING = `${START_WORDS}|lo|lena|leni|lijiye|lijiyega|dena|deni|dijiye|dijiyega|take|give|giving|prescribing|khana|khaiye|लो|लेना|लेनी|लीजिए|लीजिएगा|दीजिए|खाइए|piyo|pijiye|drink|पीजिए|पियो|podunga|saapidunga|edunga|eduthukonga|kudinga|குடிங்க|போடுங்க|சாப்பிடுங்க|எடுங்க|எடுத்துக்கோங்க`;

const NOT_LENGTH_AFTER = "baad|bad|later|after|ago|pehle|pahle|se|since|back|old|purana|purani|mein|me|के बाद|बाद|से|पहले|में|kazhichu|kalichu|munnadi|aa|aachu|கழிச்சு|கழித்து|முன்னாடி|ஆ|ஆச்சு";
const NOT_LENGTH_BEFORE = "after|in|within|every|har|alternate|since|last|past|pichhle|pichle|review|r w|next|for the last|हर|पिछले";

const EVERY_DAY = new Set(["roz", "roj", "rozana", "rojana", "daily", "every day", "रोज", "रोजाना", "thinamum", "dhinamum", "தினமும்"]);

// ---------- Reading a stretch of words ----------

type Word = Token & { i: number };
/** The next words may only answer it. A whole visit with no full stop that began with "what is your problem" is no question. */
const asks = (s: Sentence | null) => !!s?.question && (s.words.length <= 25 || /[?？]\s*$/.test(s.text));
const isWord = (t: Token) => /[\p{L}\p{N}½¼¾]/u.test(t.c);

const SLOTS = ["morning", "noon", "evening", "night"] as const;
const THEN = "phir|then|फिर|apram|appuram|அப்புறம்|followed|afterwards|uske baad|उसके बाद";
const isEye = (b: Line) => b.form === "eye" || b.line.form.value === "eye";
const isInsulin = (b: Line) => b.match.ingredients.some((i) => i.includes("INSULIN"));
const sameAmount = (a: Amount | null, b: Amount | null) => !!a && !!b && a.value === b.value && (a.unit === b.unit || (COUNTED.has(a.unit) && COUNTED.has(b.unit)));
/** "Subah" inside "subah aur shaam". */
const isPart = (a: Timing, b: Timing | null) => !!b && a.kind === "daily" && b.kind === "daily" && SLOTS.every((s) => a[s] === 0 || b[s] > 0);

/** Every dose, time, food, length and strength in the words, read against one line. `text` is the whole segment. */
/** Blanks out limits and the number of tablets to buy, keeping every position. */
function mask(text: string, from: number, to: number): string {
  const words = tokens(text).filter((t) => t.start >= from && t.end <= to && isWord(t));
  let out = text;
  for (const [x, y] of places(words, `${LIMIT}|${TO_BUY}`)) out = out.slice(0, words[x].start) + " ".repeat(words[y].end - words[x].start) + out.slice(words[y].end);
  return out;
}
function readValues(said: string, from: number, to: number, b: Line): Found[] {
  const text = said.replace(NOT_A_DOSE, (x) => " ".repeat(x.length));
  // "Not more than 2 per week" and "10 tablets only" are not a schedule or an amount.
  const masked = mask(text, from, to);
  const words = tokens(masked).filter((t) => t.start >= from && t.end <= to && (isWord(t) || /^[,;]$/.test(t.c)));
  const spoken = words.filter(isWord);
  // Cut at commas and at words that say no. The value beside the "no" is the one refused.
  const cuts: { start: number; end: number; no?: "before" | "after" }[] = [];
  for (const t of words) if (!isWord(t)) cuts.push({ start: t.start, end: t.end });
  for (const [x, y] of places(spoken, NO_BEFORE)) cuts.push({ start: spoken[x].start, end: spoken[y].end, no: "after" });
  for (const [x, y] of places(spoken, NO_AFTER)) if (!cuts.some((c) => c.no && c.start < spoken[y].end && spoken[x].start < c.end)) cuts.push({ start: spoken[x].start, end: spoken[y].end, no: "before" });
  cuts.sort((a, c) => a.start - c.start);
  const out: Found[] = [];
  let start = from;
  const pieces: { start: number; end: number; prev?: (typeof cuts)[number]; next?: (typeof cuts)[number] }[] = [];
  cuts.forEach((c, i) => {
    pieces.push({ start, end: c.start, prev: cuts[i - 1], next: c });
    start = c.end;
  });
  pieces.push({ start, end: to, prev: cuts.at(-1) });
  for (const [i, p] of pieces.entries()) {
    const found = readPiece(masked, p.start, p.end, b);
    // "500, nahi, 1000": the comma changes nothing.
    const next = p.next && !p.next.no && pieces[i + 1] && !text.slice(pieces[i + 1].start, pieces[i + 1].end).trim() ? pieces[i + 1].next : p.next;
    if (next?.no === "before" && found.length) {
      const near = found.reduce((a, c) => (c.end > a.end ? c : a));
      // "Ek goli, din mein teen se zyada nahi" doesn't refuse the tablet.
      if (tokens(text.slice(near.end, next.start)).filter(isWord).length <= 1) near.refused = true;
    }
    if (p.prev?.no === "after" && found.length) found.reduce((a, c) => (c.start < a.start ? c : a)).refused = true;
    out.push(...found);
  }
  return out;
}

function readPiece(text: string, from: number, to: number, b: Line): Found[] {
  const { line } = b;
  // "Raat ko do" at the end means give it at night, not two at night.
  const piece = text.slice(from, to).replace(/(?<=\S\s+)(?:do|दो)(?=[\s.!।]*$)/iu, (w) => " ".repeat(w.length));
  if (!piece.trim()) return [];
  const out: Found[] = [];
  const add = (field: Name, label: string, edit: string, at: { start: number; end: number }, same: boolean, part = false, loose = false, respelled = false) => out.push({ field, label, edit, start: from + at.start, end: from + at.end, refused: false, same, part, loose, respelled });
  const t = tokens(piece);

  for (const n of numbersIn(piece)) {
    const slice = piece.slice(n.start, n.end);
    const i = t.findIndex((x) => x.start === n.start);
    if (n.kind === "days") {
      // Read with the words around it, because "5 din baad" and "5 din se" are no length of treatment.
      const near = tokens(text).filter(isWord);
      const at = near.findIndex((x) => x.start === from + n.start);
      const value = parseDuration(slice).value;
      if (value && !find(joined(near.slice(at + 2, at + 4)), NOT_LENGTH_AFTER) && !find(joined(near.slice(Math.max(0, at - 2), at)), NOT_LENGTH_BEFORE)) add("duration", durationText(value), durationText(value), n, !!line.duration.value && durationText(line.duration.value) === durationText(value));
      continue;
    }
    // "20-0-10 units" is a rhythm, and "250 mg per 5 ml" is a strength.
    if (/(?:\d\s*[-–]|\bper|\bin|\bby|\/)\s*$/i.test(piece.slice(0, n.start))) continue;
    // "2000 units" is a dose of insulin and the strength of anything else.
    if (n.kind === "amount" && !isInsulin(b) && /^(?:iu|i\.u\.|units?)$/i.test(n.unit) && n.n > 100) n.kind = "strength";
    if (n.kind === "amount" || (n.n === 0.5 && n.kind === "bare")) {
      const value: Amount | null = n.kind === "amount" ? parseQuantity(slice, b.form).value : { value: 0.5, unit: unitForForm(b.form ?? "") ?? "tablet" };
      if (value && !(value.unit === "ml" && n.n > 50)) add("amount", amountText(value), amountText(value), n, sameAmount(value, line.amount.value) || (line.timing.value?.kind === "daily" && COUNTED.has(value.unit) && [line.timing.value.morning, line.timing.value.noon, line.timing.value.evening, line.timing.value.night].every((x) => x === 0 || x === value.value)));
      continue;
    }
    if (n.kind !== "strength" && n.kind !== "bare") continue;
    // "Ek nahi, aadhi goli": the count on its own.
    if (n.kind === "bare" && line.amount.value?.value === n.n && t.filter(isWord).length === 1) {
      add("amount", line.amount.text, line.amount.text, n, true);
      continue;
    }
    // "120 by 5" for a syrup.
    const by = /^\s*(?:by\b|\/)\s*\S+/i.exec(piece.slice(t[i].end));
    const pair = by && parseStrength(piece.slice(n.start, t[i].end + by[0].length));
    if (pair && pair.per !== null && strengthsFor(b, pair).length) {
      const s = strengthsFor(b, pair)[0];
      add("strength", strengthText(s), strengthText(s), { start: n.start, end: t[i].end + by![0].length }, strengthText(s) === line.strength.text || (!!b.strength && fits(b.strength, pair) === "yes"));
      continue;
    }
    const per = n.kind === "strength" ? /^\s*(?:\/|per\b|in\b|by\b)\s*(?:\d+(?:\.\d+)?\s*)?ml\b/i.exec(piece.slice(n.end))?.[0].length ?? 0 : 0;
    const said = parseStrength(n.kind === "strength" ? piece.slice(n.start, n.end + per) : piece.slice(n.start, t[i].end));
    // "150 by 90" is a blood pressure, and "2-0-2" is a rhythm.
    if (!said || /^\s*(?:\/|-|–|by\b|over\b|se\b|to\b|%)/i.test(piece.slice(t[i].end)) || /(?:\/|\d\s*[-–]|\bby|\bover)\s*$/i.test(piece.slice(0, n.start))) continue;
    if (n.n < 5 && n.kind === "bare" && !/\d/.test(piece.slice(n.start, t[i].end))) continue;
    const real = strengthsFor(b, said);
    const same = (!!b.strength && fits(b.strength, said) !== "no") || (!!b.said && b.said.amounts.includes(said.amounts[0])) || real.some((s) => strengthText(s) === line.strength.text);
    // "HbA1c" holds no dose.
    if (/\p{L}$/u.test(piece.slice(0, n.start)) || /^\p{L}/u.test(piece.slice(t[i].end))) continue;
    if (!real.length && !same && n.kind === "bare" && unknownTimingWords(piece).length) continue;
    if (!real.length && !same && n.kind === "bare") add("strength", slice.trim(), slice.trim(), { start: n.start, end: t[i].end }, false, false, true);
    else add("strength", real.length ? strengthText(real[0]) : slice.trim(), real.length ? strengthText(real[0]) : slice.trim(), { start: n.start, end: n.end + per }, same);
  }

  const lead = out.filter((x) => x.field === "strength").reduce((e, x) => Math.max(e, x.end - from), 0);
  const count = line.amount.value && COUNTED.has(line.amount.value.unit) ? line.amount.value.value : null;
  // "One week" is a length, never once a week.
  const lengths = out.filter((x) => x.field === "duration").map((x) => ({ start: x.start - from, end: x.end - from }));
  const spoken = [...piece].length === piece.length ? piece.replace(/[^]/g, (ch, i: number) => (lengths.some((x) => i >= x.start && i < x.end) ? " " : ch)) : piece;
  const time = pin<Timing>(spoken.slice(lead), (s) => parseTiming(withoutStrength(s, b.said), { eye: isEye(b), insulin: isInsulin(b), amount: count }).value, (a, c) => sameRate(a, c));
  // "Abhi" and "zaroorat ho to" are common in talk, so they only count beside a word of correction.
  const vague = !!time && ["once", "asNeeded"].includes(time.value.kind);
  // "Roz" or "daily" beside a full rhythm adds nothing.
  const rhythm = time ? joined(tokens(spoken.slice(lead + time.start, lead + time.end)).filter(isWord)).trim() : "";
  const only = !!line.timing.value && ["daily", "times", "every"].includes(line.timing.value.kind) && EVERY_DAY.has(rhythm);
  if (time && !only) add("timing", timingText(time.value), timingWords(time.value), { start: lead + time.start, end: lead + time.end }, sameRate(time.value, line.timing.value), isPart(time.value, line.timing.value), vague || line.timing.value?.kind === "asNeeded", time.value.kind !== line.timing.value?.kind);
  const ongoing = pin<Duration>(piece, (s) => { const d = parseDuration(s).value; return d && "ongoing" in d ? d : null; }, () => true);
  if (ongoing) add("duration", durationText(ongoing.value), durationText(ongoing.value), ongoing, !!line.duration.value && "ongoing" in line.duration.value);
  const food = pin<Food>(piece, (s) => parseFood(s).value, (a, c) => a === c);
  const close = (a: Food | null, c: Food | null) => a === c || (!!a && !!c && ["before", "empty"].includes(a) && ["before", "empty"].includes(c));
  if (food) add("food", foodText(food.value), foodText(food.value).toLowerCase(), food, close(food.value, line.food.value));
  return out;
}

function strengthsFor(b: Line, said: SaidStrength): Strength[] {
  const pool = b.match.products.filter((p) => !b.form || p.form.replace("~", "") === b.form.replace("~", ""));
  const all = (pool.length ? pool : b.match.products).flatMap((p) => p.strengths.filter((s) => fits(s, said) === "yes"));
  return all.filter((s, i) => all.findIndex((x) => strengthText(x) === strengthText(s)) === i);
}

// ---------- The whole visit, sentence by sentence ----------

type Sentence = { seg: Segment; order: number; start: number; end: number; words: Word[]; text: string; question: boolean; past: boolean; taking: boolean; mentions: (Mention & { lines: Line[] })[] };

export type Leftover = { lines: Line[]; segments: Segment[]; blocked: (e: Evidence) => boolean; list: MedicineList; tray: TrayItem[]; /** Set when nothing on the last slip names this medicine. */ known: (name: string) => boolean };

export function readLeftovers(c: Leftover): void {
  const at = new Map(c.segments.map((s, i) => [s.id, i]));
  const order = (e: Evidence) => at.get(e.segmentId)! * 1e6;
  const talk = split(c);
  const said = new Map<Line, Sentence[]>();
  let last: { lines: Line[]; ago: number } | null = null;
  let before: Sentence | null = null;
  const orders = c.lines.filter((b) => isOrder(b.line) && b.from !== "previous");

  for (const s of talk) {
    if (s.mentions.length) {
      // "Nahi rehne do, Augmentin 625": the "no" is for what was named before.
      const lead = s.words.filter((w) => w.end <= s.mentions[0].start);
      const stop = /^[,;]$/.test(lead.at(-1)?.c ?? "") ? places(lead.filter(isWord), TAKE_BACK)[0] : undefined;
      if (stop && last && last.ago < 3 && !asks(before) && !s.mentions[0].lines.includes(last.lines[0]) && !saysKeepGoing(joined(lead))) takeBack(last.lines[0], s, { start: lead[0].start, end: lead.at(-1)!.start });
      s.mentions.forEach((m, k) => {
        for (const b of m.lines) {
          said.set(b, [...(said.get(b) ?? []), s]);
          named(b, s, k);
        }
      });
      const own = s.mentions.filter((m) => m.lines.length);
      last = own.length && own.at(-1) === s.mentions.at(-1) ? { lines: [...own].reverse().flatMap((m) => m.lines), ago: 0 } : null;
    } else if (!s.question) unnamed(s);
    // "Tablet Cetzine. 10. At night. For 5 days." is still about Cetzine.
    if (last && !s.mentions.length && !last.lines.some((b) => VALUES.some((f) => b.line[f].evidence.some((e) => e.segmentId === s.seg.id && s.start <= e.start && e.end <= s.end)))) last.ago++;
    before = s;
  }
  for (const b of orders) if (!b.held) gaps(b, said.get(b) ?? []);
  for (const b of c.lines) if (b.from !== "previous" && !b.held) action(b, said.get(b) ?? []);

  /** Where a field was read, so only what came later can correct it. */
  function readAt(b: Line, f: Name): number {
    if (b.from === "previous") return 0;
    const e = b.carried.has(f) || !b.line[f].evidence.length ? b.line.name.evidence : b.line[f].evidence;
    return e.length ? Math.max(...e.map((x) => order(x) + (b.carried.has(f) || !b.line[f].evidence.length ? x.start : x.end))) : 0;
  }

  /** The words after a name, up to the next medicine. */
  function clause(s: Sentence, k: number): { start: number; end: number } {
    const start = s.mentions[k].end;
    const next = s.mentions[k + 1];
    if (!next) return { start, end: s.end };
    // "Telma 40 subah, raat ko Atorva": what stands before the next name after a comma belongs to it.
    const between = s.words.filter((w) => w.start >= start && w.end <= next.start);
    const cut = between.filter((w) => /^[,;]$/.test(w.c) || find(` ${w.c} `, "aur|and|phir|then|और|फिर|மற்றும்|apram|appuram")).at(-1);
    return { start, end: cut && between.some((w) => isWord(w) && w.start < cut.start) ? cut.start : next.start };
  }

  /** The medicine is named again. */
  function named(b: Line, s: Sentence, k: number) {
    if (s.seg.source === "photo" || (s.question && !s.past)) return;
    // "If your gums bleed, stop Ecosprin" is already on its line. "Don't take Ecosprin", said later, is new.
    // "500 morning, 750 night" is two lines, and the other one's words correct nothing here.
    if ((b.held || b.group) && b.line.evidence.some((e) => e.segmentId === s.seg.id && e.start < s.end && s.start < e.end)) return;
    const { start, end } = clause(s, k);
    // "Skip it if the pulse is low" stands beside the dose already, and takes nothing back.
    const apart = (x: { start: number; end: number }) => !!b.apart?.some((e) => e.segmentId === s.seg.id && x.start < e.end && e.start < x.end);
    const found = readValues(s.seg.text, start, end, b).filter((x) => !apart(x));
    const inside = s.words.filter((w) => isWord(w) && w.start >= start && w.end <= end && !apart(w));
    const cue = found.some((x) => x.refused) || !!find(joined(inside), `${CHANGE}|${NO_AFTER}|${NO_BEFORE}`);
    // "Stop Glycomet if vomiting" stands beside the order and does not end it.
    if (isOrder(b.line) && !b.apart && hasStrings(s.text, s.seg.text.slice(s.mentions[k].start, s.mentions[k].end), c.list)) {
      const at = { segmentId: s.seg.id, start: s.start, end: s.end };
      if (b.line.condition.evidence.some((e) => e.segmentId === at.segmentId && at.start <= e.start && e.end <= at.end)) b.line.condition = { value: null, text: "", state: "blank", evidence: [] };
      return addSaid(b, s.text.trim().replace(/[.।]$/, ""), [at]);
    }
    const stop = places(inside, STOP_THAT)[0];
    if (stop && !saysKeepGoing(joined(inside.slice(Math.max(0, stop[0] - 3))))) return takeBack(b, s, { start: inside[stop[0]].start, end: inside[stop[1]].end });
    if (s.past || (s.taking && !cue)) return;
    const hit = compare(b, s, found, cue, start);
    if (!hit && b.from === "previous" && b.line.strength.state === "ok" && !found.some((x) => x.field === "strength")) {
      // "Same medicines, Telma AT": copied from the last slip as 40, though something else was said for it today.
      const heard = strengthsByEar(s.seg.text.slice(start, end), b.match.products);
      const at = [{ segmentId: s.seg.id, start: s.mentions[k].start, end: heard ? start + heard.end : end }];
      const was = b.line.strength.text;
      const options = heard ? [...heard.strengths.map(strengthText), was].filter((v, i, all) => all.indexOf(v) === i) : [was];
      if (heard || find(joined(inside), UP_OR_DOWN)) {
        b.line.strength = { ...ask(b.line.strength, heard ? `${options.slice(0, 2).join(" or ")}?` : `It was ${was}. What is it now?`, options.map((v) => ({ label: v, value: v }))), evidence: [...b.line.strength.evidence, ...at] };
        return say(b, s, at);
      }
    }
    if (!hit && !found.some((x) => x.refused) && takenBackStraight(s, k, inside)) takeBack(b, s, { start: s.mentions[k].start, end: inside[Math.min(2, inside.length - 1)]?.end ?? end });
  }

  /** No name, so it can only be about the medicine spoken of last. */
  function unnamed(s: Sentence) {
    if (s.seg.source === "photo" || s.past) return;
    if (orders.some((b) => b.apart?.some((e) => e.segmentId === s.seg.id && e.start < s.end && s.start < e.end))) return;
    const spoken = s.words.filter(isWord);
    const strong = !!find(joined(spoken), `${NO_AFTER}|${NO_BEFORE}|${CHANGE}|${TAKE_BACK}`);
    if (!strong && !find(joined(spoken), DO_THIS)) return;
    const answer = asks(before) && before!.seg.source !== "photo";
    // "500 nahi, 1000" names the old value, and only one line shows it.
    const showing = orders.filter((b) => readValues(s.seg.text, s.start, s.end, b).some((x) => x.refused && x.same));
    const near = last && last.ago < 3 && !answer ? last.lines.filter((b) => isOrder(b.line)) : [];
    const stop = places(spoken, STOP_THAT)[0];
    if (stop && last && last.ago < 3 && !answer && !saysKeepGoing(s.text) && !readValues(s.seg.text, s.start, s.end, last.lines[0]).length) return takeBack(last.lines[0], s, { start: spoken[stop[0]].start, end: spoken[stop[1]].end });
    const lines = showing.length === 1 ? showing : near;
    for (const b of lines) {
      const found = readValues(s.seg.text, s.start, s.end, b).filter((x) => !x.loose || strong);
      if (rest(s, found, showing.length === 1).length > (find(joined(spoken), TAKE_BACK_THAT) ? 3 : 0)) continue;
      // With two medicines in one breath, a strength belongs to the one that comes in it.
      if (found.length && lines.length > 1 && found.every((x) => x.field === "strength" && x.loose)) continue;
      if (compare(b, s, found, true, s.start)) return;
      if (!found.length && find(joined(spoken), TAKE_BACK) && !saysKeepGoing(s.text)) return takeBack(b, s, { start: spoken[0].start, end: spoken.at(-1)!.end });
      return;
    }
  }
  /** Words that neither the values nor the correction explain. */
  function rest(s: Sentence, found: Found[], showing: boolean): string[] {
    const spoken = s.words.filter((w) => isWord(w) && !found.some((x) => w.start < x.end && x.start < w.end));
    const covered = places(spoken, `${NO_AFTER}|${NO_BEFORE}|${CHANGE}|${DO_THIS}|${TAKE_BACK}|${TAKE_BACK_BEFORE}|${POINTING}`);
    const over = spoken.filter((_, i) => !covered.some(([x, y]) => i >= x && i <= y));
    const strange = over.filter((w) => w.n === undefined && unknownTimingWords(s.seg.text.slice(w.start, w.end)).length > 0).map((w) => w.c);
    return showing ? strange.slice(1) : [...strange, ...over.filter((w, i) => w.n !== undefined && !(i === over.length - 1 && w === spoken.at(-1) && find(` ${w.c} `, "2"))).map((w) => w.c)];
  }

  function takenBackStraight(s: Sentence, k: number, inside: Word[]): boolean {
    const m = s.mentions[k];
    const lead = s.words.filter((w) => isWord(w) && w.end <= m.start && w.start >= (s.mentions[k - 1]?.end ?? s.start));
    const ahead = joined(lead.slice(-5));
    if (find(ahead, `(?:${TAKE_BACK_BEFORE})(?= $)`) && !find(ahead, "(?:don't|dont|do not|never|mat|na) (?:stop|cancel|skip)")) return true;
    // "Mixtard thirty seventy nahi dena": the numbers are part of the name.
    const name = plain(s.mentions[k].lines[0]?.line.name.text ?? "");
    const small = inside.findIndex((w) => !(w.n !== undefined && name.includes(` ${w.c} `)) && !find(` ${w.c} `, "ko|ka|ki|wali|wala|abhi|ab|toh|to|bhi|aaj|se|today|turant|please|now|goli|tablet|tab|को|अभी|अब|तो|भी|आज|से|inimel|ini|இனி"));
    const tail = inside.slice(small < 0 ? 0 : small);
    if (!tail.length || saysKeepGoing(joined(tail.slice(0, 5)))) return false;
    // "Theek hai, Brufen band."
    if (tail.length === 1 && find(joined(tail), "nahi|nahin|no|नहीं|vendam|வேண்டாம்|cancel|stop|band|bandh|बंद")) return true;
    const hit = places(tail, TAKE_BACK)[0];
    return !!hit && hit[0] === 0;
  }

  /** Puts a later value beside the one on the pad. True when there was something to ask. */
  function compare(b: Line, s: Sentence, found: Found[], cue: boolean, from: number): boolean {
    let hit = false;
    const spans: Evidence[] = [];
    for (const f of VALUES) {
      const field = b.line[f] as Field<unknown>;
      // "Not after lunch, make it before food", when the reader never filed the food: the later word is the one to ask about.
      const late = f === "food" && cue && field.state !== "doctor" && !field.text && !field.question ? found.find((x) => x.field === f && !x.refused) : undefined;
      if (late && found.some((x) => x.refused)) {
        const at = [{ segmentId: s.seg.id, start: late.start, end: late.end }];
        (b.line[f] as Field<unknown>) = ask<unknown>({ value: valueOf(late), text: late.label, state: "check", evidence: at }, `${late.label}?`, [{ label: late.label, value: late.edit }]);
        hit = true;
        spans.push(...at);
        continue;
      }
      if (field.state === "doctor" || (!field.text && !field.question)) continue;
      // A later step of a course is not a second opinion on the first.
      const twins = c.lines.filter((o) => o !== b && key(o.line.name.text) === key(b.line.name.text));
      const theirs = (x: Found) => twins.some((o) => VALUES.some((v) => o.line[v].evidence.some((e) => e.segmentId === s.seg.id && x.start < e.end && e.start < x.end && !b.line[v].evidence.some((m) => m.segmentId === e.segmentId && m.start === e.start))));
      const mine = found.filter((x) => x.field === f && !theirs(x) && !b.line.steps?.some((y) => y.evidence.some((e) => e.segmentId === s.seg.id && x.start < e.end && e.start < x.end)));
      const swapped = elsewhere(b, f, s, from);
      // One breath with two values and no word of correction is a taper, such as "20 for five days, then 10".
      const oneBreath = !cue && !swapped && b.from !== "previous" && field.evidence.some((e) => e.segmentId === s.seg.id && e.start >= s.start && e.end <= s.end);
      if (oneBreath || (b.line.steps?.length && !cue)) continue;
      const later = mine.filter((x) => swapped || s.order + x.start >= readAt(b, f));
      // "OD nahi, raat ko": the same count said another way still changes the paper when it corrects something.
      const other = later.filter((x) => !x.refused && (!x.same || (x.respelled && cue)) && !(x.part && !cue && !swapped) && !(x.loose && !cue && !swapped) && (cue || x.label !== b.line.previously));
      const old = later.some((x) => x.refused && (x.same || x.part));
      if (!other.length && !old) continue;
      if (!isOrder(b.line)) {
        hit = true;
        spans.push(...later.map((x) => ({ segmentId: s.seg.id, start: x.start, end: x.end })));
        continue;
      }
      const shown: Choice[] = field.choices?.length && field.state === "check" ? field.choices : field.text ? [{ label: field.text, value: f === "timing" ? timingWords(field.value as Timing) : f === "food" ? field.text.toLowerCase() : field.text }] : [];
      const choices = [...shown, ...other.map((x) => ({ label: x.label, value: x.edit }))].filter((x, i, all) => all.findIndex((y) => y.label === x.label) === i);
      if (field.state === "check" && choices.length === shown.length && !old) continue;
      hit = true;
      const words = later.map((x) => ({ segmentId: s.seg.id, start: x.start, end: x.end }));
      spans.push(...words);
      const question = choices.length > 1 ? `${choices.slice(0, 3).map((x) => x.label).join(" or ")}?` : `Heard "no" after ${field.text || "this"}. What is it now?`;
      (b.line[f] as Field<unknown>) = { ...ask(field, question, choices), evidence: [...field.evidence, ...words] };
    }
    if (hit) say(b, s, spans);
    return hit;
  }
  /** The value on the line was said beside another medicine, as when two orders swap their times. */
  function elsewhere(b: Line, f: Name, s: Sentence, from: number): boolean {
    const e = b.line[f].evidence.find((x) => x.segmentId === s.seg.id && x.start >= s.start && x.end <= s.end);
    const name = b.line.name.evidence.find((x) => x.segmentId === s.seg.id && x.end === from);
    if (!e || !name) return false;
    return s.mentions.some((m) => !m.lines.includes(b) && (e.start > name.end ? m.start >= name.end && m.end <= e.start : m.end <= e.start && m.start < name.start));
  }

  function takeBack(b: Line, s: Sentence, span: { start: number; end: number }) {
    if (b.line.name.state === "doctor" || b.line.status === "stopped" || b.line.status === "cancelled") return;
    // "Tonic also not needed. Becosules ok, one daily": what was ordered after the "no" stands.
    // Values copied from the last slip point at "baaki sab wahi", which orders nothing for this one.
    if (b.from !== "previous" && (["timing", "amount"] as const).some((f) => !b.carried.has(f) && b.line[f].evidence.some((e) => order(e) + e.start >= s.order + s.end))) return;
    if (isOrder(b.line) && !(b.line.name.question ?? "").includes("Is this an order")) b.line.name = b.line.name.state === "check" && b.line.name.choices?.length ? { ...b.line.name, question: `${b.line.name.question} Heard "no" after it too.` } : yesNo(b.line, `Heard "no" or "stop" for ${b.line.name.text}. Still order it?`, DROP);
    say(b, s, [{ segmentId: s.seg.id, ...span }]);
  }

  /** The words themselves, once for each sentence and medicine. */
  function say(b: Line, s: Sentence, spans: Evidence[]) {
    const start = Math.min(...spans.map((e) => e.start));
    const id = `t-${s.seg.id}-${start}-${key(b.line.name.text) || "m"}-more`;
    if (c.tray.some((t) => t.id === id)) return;
    c.tray.push({ id, text: s.text.trim().slice(0, 160), reason: `More was said about ${b.line.name.text || "this medicine"}`, important: true, evidence: spans });
  }

  /** Parts of the order that were said beside the name and are on no field. A guess with a question, never in black. */
  function gaps(b: Line, sentences: Sentence[]) {
    const { line } = b;
    /** The model quoted these words for this medicine, so it only missed the field. Anything outside its quotes is asked about. */
    const quoted = (at: Evidence[]) => at.every((e) => b.body.some((q) => q.segmentId === e.segmentId && q.start <= e.start && e.end <= q.end));
    const settle = <T>(field: Field<T>, question: string, choices: Choice[]): Field<T> => (quoted(field.evidence) ? { ...field, state: "ok" } : ask(field, question, choices));
    const seen = new Set<string>();
    const join = (both: Timing, shown: Timing, at: Evidence[]): Field<Timing> =>
      settle({ value: quoted(at) ? both : shown, text: timingText(quoted(at) ? both : shown), state: "check", evidence: [...line.timing.evidence, ...at] }, `${timingText(both)} or ${timingText(shown)}?`, [both, shown].map((v) => ({ label: timingText(v), value: timingWords(v) })));
    /** "Aadhi goli subah shaam": the count at each time of day follows the amount. */
    const rescale = (n: number) => {
      const t = line.timing.value;
      if (t?.kind !== "daily" || line.timing.state === "doctor" || new Set([t.morning, t.noon, t.evening, t.night].filter(Boolean)).size > 1) return;
      const next: Timing = { kind: "daily", morning: t.morning && n, noon: t.noon && n, evening: t.evening && n, night: t.night && n };
      line.timing = { ...line.timing, value: next, text: timingText(next) };
    };
    // "Twenty units subah, twelve units raat ko" is one day, not a first step and a second.
    const same = line.steps?.filter((x) => x.timing?.kind === "daily" && !x.duration && x.evidence.every((e) => sentences.some((s) => s.seg.id === e.segmentId && s.start <= e.start && e.end <= s.end && !find(joined(s.words.filter(isWord)), THEN)))) ?? [];
    // "16 units morning and 10 units night", read whole and then again as two steps.
    if (line.steps && line.timing.value?.kind === "daily") {
      line.steps = line.steps.filter((x) => x.duration || x.said || x.timing?.kind !== "daily" || !isPart(x.timing, line.timing.value));
      if (!line.steps.length) line.steps = undefined;
    }
    // "Subah ek, dopahar aadhi, raat ko dedh" is one day in three parts.
    for (const part of same) {
      const shownFirst = line.timing.value;
      const next = part.timing;
      if (!(shownFirst?.kind === "daily" && next?.kind === "daily" && line.timing.state === "ok" && SLOTS.every((k) => !shownFirst[k] || !next[k]))) break;
      const count = part.amount?.value;
      const both: Timing = { kind: "daily", morning: shownFirst.morning + (next.morning && (count ?? next.morning)), noon: shownFirst.noon + (next.noon && (count ?? next.noon)), evening: shownFirst.evening + (next.evening && (count ?? next.evening)), night: shownFirst.night + (next.night && (count ?? next.night)) };
      line.timing = join(both, shownFirst, part.evidence);
      line.steps = line.steps!.filter((x) => x !== part);
      if (!line.steps.length) line.steps = undefined;
    }
    const spans: { s: Sentence; start: number; end: number }[] = [];
    for (const s of sentences) {
      if (s.past || s.question || s.seg.source === "photo") continue;
      s.mentions.forEach((m, k) => m.lines.includes(b) && spans.push({ s, ...clause(s, k) }));
      // "Yeh wali khane ke baad, Cefix": nothing else is named before it.
      if (s.mentions[0]?.lines.includes(b)) {
        // "Temperature one zero two give Dolo": the 2 ends a longer number, and is no count of tablets.
        const lead = s.words.filter((w) => isWord(w) && w.end <= s.mentions[0].start);
        const run = lead.findLastIndex((w, i) => w.n !== undefined && lead[i - 1]?.n !== undefined);
        spans.push({ s, start: run < 0 ? s.start : lead[run].end, end: s.mentions[0].start });
      }
    }
    // A later quote without the name, up to the next medicine.
    const first = Math.min(...line.name.evidence.map((e) => order(e) + e.start));
    for (const e of b.body)
      for (const s of talk) {
        if (s.order + s.start < first) continue;
        if (s.seg.id !== e.segmentId || s.end <= e.start || s.start >= e.end || s.question || s.past || s.mentions.some((m) => m.lines.includes(b))) continue;
        spans.push({ s, start: Math.max(s.start, e.start), end: Math.min(s.end, e.end, s.mentions[0]?.start ?? Infinity) });
      }
    // One of two strengths said together looks at its own words and nowhere else.
    const mine = b.group ? spans.flatMap((x) => b.body.filter((e) => e.segmentId === x.s.seg.id && e.start < x.end && x.start < e.end).map((e) => ({ s: x.s, start: Math.max(x.start, e.start), end: Math.min(x.end, e.end) }))) : spans;
    for (const { s, start, end } of mine) {
      const inStep = (x: { start: number; end: number }) => !!line.steps?.some((y) => y.evidence.some((e) => e.segmentId === s.seg.id && x.start < e.end && e.start < x.end));
      const found = readValues(s.seg.text, start, end, b).filter((x) => !x.refused && !x.loose && !inStep(x));
      // A timing the model left out points at the whole clause, which doesn't mean every word of it was read.
      const guessed = line.timing.question === `${line.timing.text}?`;
      const taken = [...c.lines.filter((o) => o !== b && key(o.line.name.text) === key(line.name.text)).flatMap((o) => FIELDS.flatMap((f) => o.line[f].evidence)), ...FIELDS.flatMap((f) => (f === "timing" && guessed ? [] : line[f].evidence)), ...line.name.evidence, ...(line.asSaid?.evidence ?? []), ...(line.steps ?? []).flatMap((x) => x.evidence)].filter((e) => e.segmentId === s.seg.id);
      const open = (x: { start: number; end: number }) => !taken.some((e) => e.start < x.end && x.start < e.end);
      const cite = (x: { start: number; end: number }): Evidence[] => [{ segmentId: s.seg.id, start: x.start, end: x.end }];
      const inside = s.words.filter((w) => isWord(w) && w.start >= start && w.end <= end);
      const plainly = !find(joined(inside), `${NO_AFTER}|${NO_BEFORE}|${CHANGE}`);
      for (const x of found) {
        const field = line[x.field] as Field<unknown>;
        // "Before breakfast" is a time and a food at once.
        const shared = x.field === "food" && line.timing.evidence.some((e) => e.segmentId === s.seg.id && e.start < x.end && x.start < e.end);
        // "Two respules" is a count and a form at once.
        const formToo = x.field === "amount" && line.form.evidence.some((e) => e.segmentId === s.seg.id && e.start > x.start && e.end === x.end) && open({ start: x.start, end: Math.min(...line.form.evidence.filter((e) => e.segmentId === s.seg.id && e.end === x.end).map((e) => e.start)) });
        if ((!open(x) && !shared && !formToo) || x.same || x.label === "Ongoing") continue;
        if (field.text || field.state === "doctor" || seen.has(x.field) || (field.question && !/^Which strength|^How (?:often|many)/.test(field.question))) continue;
        seen.add(x.field);
        const others = (field.choices ?? []).filter((d) => d.label !== x.label);
        const choices = [{ label: x.label, value: x.edit }, ...others];
        // "After food" first and "before food" two lines on: the words hold both, so neither is black.
        const said = b.body.flatMap((e) => readValues(c.segments[at.get(e.segmentId)!].text, e.start, e.end, b)).find((y) => y.field === x.field && !y.refused && y.label !== x.label && !line.steps?.some((z) => z.evidence.some((e) => e.segmentId === s.seg.id && y.start < e.end && e.start < y.end)));
        if (said && !choices.some((d) => d.label === said.label)) choices.splice(1, 0, { label: said.label, value: said.edit });
        // The model named another value that isn't in its own quotes, so it may know of words we were not given.
        const one = plainly && !said && !b.unread.has(x.field) && found.every((y) => y.field !== x.field || y.label === x.label);
        const next: Field<unknown> = { value: valueOf(x), text: x.label, state: "check", evidence: cite(x) };
        (line[x.field] as Field<unknown>) = one ? settle(next, `${x.label}?`, choices) : ask(next, said ? `${x.label} or ${said.label}?` : `${x.label}?`, choices);
        if (x.field === "strength" && line.strength.state === "ok") b.strength = strengthsFor(b, parseStrength(x.label)!)[0] ?? b.strength;
        // The count at each time of day changes with it.
        const n = parseQuantity(x.edit).value;
        if (x.field === "amount" && n && COUNTED.has(n.unit) && line.timing.value?.kind === "daily") {
          if (line.amount.state === "ok") rescale(n.value);
          else line.timing = { ...line.timing, state: "check" };
        }
        // "Ek goli subah", then "aadhi goli": the time comes from the first and the count from the amount.
        if (x.field === "timing" && line.amount.state === "ok" && line.amount.value && COUNTED.has(line.amount.value.unit)) rescale(line.amount.value.value);
      }
      // "Twenty units subah, twelve units raat ko" with only the morning on the pad.
      const shown = line.timing.value;
      // "Ek subah ek raat" with only the morning read.
      const whole = readValues(s.seg.text, start, end, b).find((x) => x.field === "timing" && !x.refused && !x.loose);
      const full = whole ? parseTiming(whole.edit).value : null;
      if (full?.kind === "daily" && shown?.kind === "daily" && line.timing.state === "ok" && isPart(shown, full) && !sameRate(shown, full) && line.timing.evidence.some((e) => e.segmentId === s.seg.id && e.start >= whole!.start && e.end <= whole!.end))
        line.timing = join(full, shown, cite(whole!));
      const more = found.find((x) => x.field === "timing" && open(x) && !line.steps?.length && shown?.kind === "daily" && line.timing.state === "ok" && line.timing.evidence.some((e) => e.segmentId === s.seg.id && e.start >= s.start && e.end <= s.end));
      const extra = more ? parseTiming(more.edit).value : null;
      if (more && shown?.kind === "daily" && extra?.kind === "daily" && SLOTS.every((k) => !shown[k] || !extra[k]) && plainly && !find(joined(inside), THEN)) {
        const both: Timing = { kind: "daily", morning: shown.morning + extra.morning, noon: shown.noon + extra.noon, evening: shown.evening + extra.evening, night: shown.night + extra.night };
        line.timing = join(both, shown, cite(more));
      }
      // "Subah aadhi goli": the time gives one tablet, and the words give half.
      // "8 units raat ko, do hafte baad 10 units": the 10 is for later, so it never takes the place of the 8.
      const half = isInsulin(b) || line.amount.value?.unit === "unit" ? undefined : found.find((x) => x.field === "amount" && !x.same && open(x));
      if (half && line.amount.text && line.amount.state === "ok" && line.amount.evidence.every((e) => line.timing.evidence.some((t) => t.segmentId === e.segmentId && t.start === e.start)) && !line.steps?.length) {
        const n = parseQuantity(half.edit).value;
        if (plainly && n && quoted(cite(half))) {
          line.amount = { value: n, text: half.label, state: "ok", evidence: cite(half) };
          rescale(n.value);
        } else {
          const [mine, theirs] = [{ label: line.amount.text, value: line.amount.text }, { label: half.label, value: half.edit }];
          line.amount = { ...ask(line.amount, `${theirs.label} or ${mine.label}?`, [theirs, mine]), evidence: [...line.amount.evidence, ...cite(half)] };
        }
      }
      // "Telma 40 do raat ko": two of whatever it comes as. One is what a blank already means.
      const unit = unitForForm(b.form ?? "") ?? (b.form === "respule" ? "respule" : "tablet");
      const capped = mask(s.seg.text, start, end);
      const lone = inside.find((w, i) => capped.slice(w.start, w.end).trim() && w.n !== undefined && w.n !== 1 && w.n > 0 && w.n <= 3 && w.spoken && open(w) && COUNTED.has(unit) && !isInsulin(b) && numbersIn(s.seg.text.slice(w.start, inside[i + 1]?.end ?? w.end))[0]?.kind === "bare" && (!inside[i + 1] || !unknownTimingWords(s.seg.text.slice(inside[i + 1].start, inside[i + 1].end)).length));
      if (lone && !line.amount.text && !line.amount.question && !seen.has("amount") && line.timing.value?.kind !== "daily") {
        seen.add("amount");
        const label = amountText({ value: lone.n!, unit });
        line.amount = (plainly && !b.unread.has("amount") ? settle<Amount> : ask<Amount>)({ value: { value: lone.n!, unit }, text: label, state: "check", evidence: cite(lone) }, `${label}?`, [{ label, value: label }]);
      }
      // A taper whose later steps the reader left out.
      const then = inside.findIndex((w) => !!find(` ${w.c} `, THEN));
      const later = then > 0 && !line.steps?.length ? readValues(s.seg.text, inside[then].end, end, b).filter((x) => !x.refused && !x.loose && open(x)) : [];
      const counts = then > 0 && !line.steps?.length && isOrder(line) ? inside.slice(then + 1).filter((w) => w.n !== undefined && open(w)) : [];
      if (later.length || counts.length) {
        const from = inside[then].start;
        const to = Math.max(...[...later, ...counts].map((x) => x.end));
        c.tray.push({ id: `t-${s.seg.id}-${from}-steps`, text: s.seg.text.slice(from, to), reason: `Later steps heard for ${line.name.text}, not used`, important: true, evidence: [...later, ...counts].flatMap(cite) });
      }
      if (!line.condition.text && !line.condition.question) {
        // "Bukhar ho toh Calpol" puts it before the name.
        const name = s.mentions.findIndex((m) => m.end === start);
        // "Naxdom 500 SOS, Flunarin 10": what stands before the comma is the last medicine's, and a bare SOS never leads.
        const comma = s.mentions[name - 1] ? s.words.filter((w) => /^[,;]$/.test(w.c) && w.end <= s.mentions[name].start && w.start >= s.mentions[name - 1].end).at(-1)?.end ?? 0 : 0;
        const lead = (name < 0 ? [] : s.words.filter((w) => isWord(w) && w.end <= s.mentions[name].start && w.start >= Math.max(comma, s.mentions[name - 1]?.end ?? s.start))).filter((w, i, all) => !(s.mentions[name - 1] && i === all.length - 1 && find(` ${w.c} `, "sos|prn")));
        const after = !!s.mentions[name + 1];
        // "As needed for fever" and "SOS dard ke liye": the reason stands inside words the timing already used.
        const needed = line.timing.value?.kind === "asNeeded";
        const besides = taken.filter((e) => !line.timing.evidence.includes(e));
        const free = (x: { start: number; end: number }) => open(x) || (needed && !besides.some((e) => e.start < x.end && x.start < e.end));
        const phrase = (w: Word[], [x, y]: [number, number]) => plain(s.seg.text.slice(w[x].start, w[y].end));
        const reason = (w: Word[]) => places(w, needed ? `${CONDITION}|${REASON}` : CONDITION).find((h) => !needed || !find(phrase(w, h), NEED) || find(phrase(w, h), ILL));
        const [among, hit] = [inside, lead].map((w) => [w, reason(w)] as const).find(([w, h]) => h && (w === lead ? h[1] === lead.length - 1 : !(after && h[1] === inside.length - 1 && h[0] > 0))) ?? [];
        let first = hit?.[0] ?? 0;
        while (among && hit && first < hit[1] && (!free(among[first]) || find(` ${among[first].c} `, "aur|and|toh|phir|then|और|फिर|bas|sirf|only|sos|prn"))) first++;
        const words = among && hit && { start: among[first].start, end: among[hit[1]].end };
        // "Labetalol 100 BD, add a third dose if BP stays above 150": the "if" is about the third dose, and not about the order.
        const kept = !!words && (b.instructions ?? []).some((x) => locate(s.seg.text, x).some((h) => h.start < words.end && words.start < h.end));
        const leadIn = words ? /[^,;.।\n]*$/.exec(s.seg.text.slice(start, words.start))![0] : "";
        const another = find(plain(leadIn), "add|extra|increase|double|reduce|skip|stop|raise|third|second|another|repeat|badha|badhao|ghata|aur 1|ek aur|बढ़ा|घटा");
        if (words && !kept && !another && free(words) && !find(joined(among.slice(first)), COMING_BACK)) {
          const text = s.seg.text.slice(words.start, words.end);
          const field: Field<string> = { value: text, text, state: "check", evidence: cite(words) };
          // "For the fever, you can take Paracetamol": one medicine in the sentence, so nobody else owns the reason.
          const alone = s.mentions.length === 1;
          // One question is enough when the timing already asks "Only if needed?". A count beside the reason stands as it was said.
          const now = line.timing.value;
          line.condition = now?.kind === "asNeeded" && line.timing.question ? field : (alone && !find(joined(among), `${NO_AFTER}|${NO_BEFORE}`) ? (f: Field<string>): Field<string> => ({ ...f, state: "ok" }) : plainly && !b.unread.has("condition") ? settle<string> : ask<string>)(field, `Only for "${text}"?`, [{ label: "Yes", value: text }]);
        }
      }
      if (!line.side.text && !line.side.question && ["eye", "ear", "drops", "cream", "ointment", "gel", "skin", "nasal"].includes((b.form ?? "").replace("~", ""))) {
        const mark = isEye(b) ? inside.find((w) => /^(?:od|os|ou|le|re|be)$/.test(w.c) && open(w)) : undefined;
        const coded = mark ? ({ od: "right", re: "right", os: "left", le: "left", ou: "both", be: "both" } as const)[mark.c as "od" | "os" | "ou" | "le" | "re" | "be"] : null;
        const side = mark && coded ? { value: coded, start: mark.start - start, end: mark.end - start } : pin(s.seg.text.slice(start, end), (w) => parseSide(w), (a, d) => a === d);
        if (side && open({ start: start + side.start, end: start + side.end })) line.side = (plainly && !b.unread.has("side") ? settle<"left" | "right" | "both"> : ask<"left" | "right" | "both">)({ value: side.value, text: `${side.value.toUpperCase()}${isEye(b) ? (side.value === "both" ? " EYES" : " EYE") : ""}`, state: "check", evidence: cite({ start: start + side.start, end: start + side.end }) }, `${side.value === "both" ? "Both sides" : `The ${side.value} side`}?`, [{ label: side.value === "both" ? "Both" : side.value === "left" ? "Left" : "Right", value: side.value }]);
      }
    }
  }
  function valueOf(x: Found): unknown {
    if (x.field === "strength") return x.label;
    if (x.field === "timing") return parseTiming(x.edit).value;
    if (x.field === "amount") return parseQuantity(x.edit).value;
    if (x.field === "duration") return parseDuration(x.edit).value as Duration;
    return parseFood(x.edit).value;
  }

  /** The words order, stop or describe, and the line says something else. */
  function action(b: Line, sentences: Sentence[]) {
    const { line } = b;
    if (line.name.state === "doctor" || !line.name.text) return;
    const own = sentences.flatMap((s) => s.mentions.flatMap((m, k) => (m.lines.includes(b) ? [{ s, k, words: s.words.filter((w) => isWord(w) && w.start >= m.end && w.end <= clause(s, k).end), lead: s.words.filter((w) => isWord(w) && w.end <= m.start).slice(-4) }] : [])));
    const spoken = own.filter((o) => o.s.seg.source !== "photo");
    // "Do saal se" and "chal rahi hai" in the same breath or the next say it is an old medicine.
    const beside = (s: Sentence) => [talk[talk.indexOf(s) + 1], s].some((x) => x && (x.taking || x.past || places(x.words.filter(isWord), SINCE).length > 0)) || !!talk[talk.indexOf(s) - 1]?.question;
    const story = (o: (typeof spoken)[number]) => o.s.question || beside(o.s);
    const takes = spoken.some(story) || own.length > spoken.length;
    // A plain order in its own breath wins over the same name in the patient's story.
    const firm = spoken.some((o) => !o.s.question && !!find(joined([...o.lead, ...o.words]), WRITING)) || spoken.some((o) => !o.s.question && !o.s.past && !o.s.taking && !talk[talk.indexOf(o.s) - 1]?.question && (find(joined(o.words), DOING) || find(joined(o.lead), "tab|cap|syp|syrup|likho|likh")));
    const ordered = spoken.find((o) => !story(o) && (find(joined(o.words), DOING) || find(joined(o.lead), `${DOING}|tab|cap|syp|syrup|tablet|t|inj|oint|टैबलेट|टेबलेट`) || readValues(o.s.seg.text, o.s.mentions[o.k].end, clause(o.s, o.k).end, b).some((x) => x.field !== "strength") || places(o.words, CONDITION).length > 0));
    // "Metformin 500 leta hoon", then 1000 on the pad: the old dose is worth a look when the pad doesn't show it.
    if (isOrder(line) && line.status !== "new" && !line.previously && line.strength.text && !b.group)
      for (const o of spoken) {
        const old = readValues(o.s.seg.text, o.s.mentions[o.k].end, clause(o.s, o.k).end, b).find((x) => x.field === "strength" && !x.same && !x.loose && !x.refused && o.s.order + x.start < readAt(b, "strength"));
        if (old) c.tray.push({ id: `t-${o.s.seg.id}-${old.start}-old`, text: o.s.text.trim().slice(0, 160), reason: `Another strength heard for ${line.name.text}`, important: false, evidence: [{ segmentId: o.s.seg.id, start: old.start, end: old.end }] });
      }
    // An order somewhere in the same breath says the doctor is speaking.
    const amid = spoken.some((o) => orders.some((x) => x !== b && x.line.name.evidence.some((e) => e.segmentId === o.s.seg.id)));
    const which = `Order ${line.name.text}? It may only be something already taken.`;
    // "Give Dolo 650": typed with no full stop, "since three days" stands in the same breath and is about the fever.
    if (spoken.some((o) => !o.s.question && toldToGive(o.s.seg.text.slice(o.s.start, o.s.mentions[o.k].start)))) {
      if (line.status === "taking") line.status = "new";
      return;
    }
    if (line.status === "taking" && (firm || ordered || ((amid || line.duration.text) && spoken.length && !takes)) && !c.known(line.name.text)) {
      // In doubt it stands with the orders, so the paper tells the patient to check. Left with "already taking" it would be missing there.
      if (own.some((o) => o.s.seg.source !== "photo")) line.status = "new";
      if (!line.name.question) line.name = yesNo(line, which);
      else c.tray.push({ id: `t-${spoken[0].s.seg.id}-${spoken[0].s.start}-order`, text: spoken[0].s.text.trim().slice(0, 160), reason: `${line.name.text} may be an order, not only something taken`, important: true, evidence: line.name.evidence });
    }
    if (line.name.question) return;
    // The other way round: only the patient's own words, or a photo, and nobody ordering it.
    // Typed with no full stop, a whole visit is one sentence, and only the words near the name are about it.
    const near = (o: (typeof own)[number]) => joined(o.s.words.filter((w) => isWord(w) && w.end <= o.s.mentions[o.k].end).slice(-8).concat(o.words));
    const long = (o: (typeof own)[number]) => o.s.words.length > 25;
    const told = own.length > 0 && own.every((o) => o.s.seg.source === "photo" || (long(o) && !tellsOfTaking(near(o)) ? false : (o.s.taking || o.s.past || places(o.s.words.filter(isWord), SINCE).length > 0) && !find(joined(o.words), DOING)));
    const kept = talk.some((s) => find(joined(s.words.filter(isWord)), KEEP));
    if (told && (line.status === "new" || (line.status === "continue" && !kept))) line.name = yesNo(line, which);
  }
}

/** The visit as sentences, with the medicines each one names. */
function split(c: Leftover): Sentence[] {
  const out: Sentence[] = [];
  const spelled = c.lines.map((b) => ({ b, names: [...new Set(b.line.name.evidence.map((e) => c.segments.find((s) => s.id === e.segmentId)?.text.slice(e.start, e.end) ?? ""))].filter((n) => key(n).length > 1) }));
  c.segments.forEach((seg, i) => {
    // Copies, because the scan keeps its answers for the next build.
    let mentions: Mention[] = mentionsIn(seg.text, c.list).map((m) => ({ ...m }));
    // Names our list doesn't know are found by their own spelling.
    for (const { b, names } of spelled)
      for (const n of names)
        for (const hit of locate(seg.text, n)) {
          // "Pan not 40" sounds like Pantop 40, and is the Pan on the pad.
          mentions = mentions.filter((m) => m.start !== hit.start || m.end <= hit.end || c.list.exact(m.name).length > 0);
          if (!mentions.some((m) => m.start < hit.end && hit.start < m.end)) mentions.push({ name: n, key: key(b.line.name.value ?? b.line.name.text), ingredients: b.match.ingredients, sure: true, ...hit });
        }
    // The same medicine in another script, which the scan only takes when it is nearly certain. Here the pad already has it.
    for (const t of tokens(seg.text)) {
      if (!isIndic(t.c) || t.end - t.start < 4 || mentions.some((m) => m.start < t.end && t.start < m.end) || !couldBeMedicine(t.c)) continue;
      const m = matchMedicine(seg.text.slice(t.start, t.end), { list: c.list });
      if (m.status === "ok" && c.lines.some((b) => key(b.line.name.value ?? "") === key(m.name))) mentions.push({ name: m.name, key: key(m.name), ingredients: m.ingredients, sure: true, start: t.start, end: t.end });
    }
    // Where the pad read a line's name is that line's name, however the list would split it, as in "Mixtard thirty seventy".
    for (const { b } of spelled)
      for (const e of b.line.name.evidence)
        if (e.segmentId === seg.id && b.from !== "previous") {
          mentions = mentions.filter((m) => m.end <= e.start || e.end <= m.start);
          mentions.push({ name: seg.text.slice(e.start, e.end), key: key(b.line.name.value ?? b.line.name.text), ingredients: b.match.ingredients, sure: true, start: e.start, end: e.end });
        }
    // "Isotretinoin OD nahi" is the name and its timing, unless the list and the pad both have an "OD" brand.
    for (const m of mentions) {
      const short = /^(.*\S)[\s-]+(?:od|bd|tds|hs|sos)$/i.exec(seg.text.slice(m.start, m.end));
      if (short && !spelled.some(({ b }) => key(b.line.name.text) === m.key) && spelled.some(({ b, names }) => [b.line.name.text, ...names].some((n) => key(n) === key(short[1])))) Object.assign(m, { end: m.start + short[1].length, name: short[1], key: key(short[1]) });
    }
    mentions.sort((a, b) => a.start - b.start);
    const cut = /[.?!।]+(?=\s|$)|\n+/g;
    let start = 0;
    const push = (end: number) => {
      const text = seg.text.slice(start, end);
      if (text.trim() && !c.blocked({ segmentId: seg.id, start, end })) {
        const words = tokens(seg.text).flatMap((t, n) => (t.start >= start && t.end <= end ? [{ ...t, i: n }] : []));
        const spoken = joined(words.filter(isWord));
        const tail = /[?？]\s*$/.test(text) && !!find(spoken, `(?:${TAIL})(?= $)`);
        out.push({
          seg, order: i * 1e6, start, end, words, text,
          question: !tail && (/[?？]\s*$/.test(text) || !!find(spoken, `(?:${ASKING})(?= $)`) || !!find(spoken.split(" ").slice(0, 3).join(" ") + " ", ASKING)),
          past: isPast(spoken), taking: !!find(spoken.replace(/ (?:kar|कर) (?:lete|लेते)(?= )/gu, ""), TAKING),
          mentions: mentions.filter((m) => m.start >= start && m.end <= end).map((m) => ({ ...m, lines: owners(m, seg.text.slice(m.start, m.end), spelled) })),
        });
      }
      start = end;
    };
    for (let m = cut.exec(seg.text); m; m = cut.exec(seg.text)) push(m.index + m[0].length);
    push(seg.text.length);
  });
  return out;
}

function owners(m: Mention, spoken: string, spelled: { b: Line; names: string[] }[]): Line[] {
  const lines = spelled.map((x) => x.b);
  const exact = spelled.filter(({ b, names }) => [b.line.name.value ?? "", b.line.name.text, ...names].some((n) => key(n) && [m.key, key(spoken)].includes(key(n)))).map((x) => x.b);
  // "Paracetamol" said for the Dolo on the pad, when nothing else on it holds the same.
  const generic = m.ingredients.map((x) => key(x)).join("") === key(spoken);
  // And "Septran" is the Septran DS, when both hold the same.
  const shorter = (b: Line) => [key(b.line.name.value ?? b.line.name.text)].some((n) => n.length > 3 && m.key.length > 3 && (n.startsWith(m.key) || m.key.startsWith(n)));
  const alike = exact.length ? exact : lines.filter((b) => (generic || shorter(b)) && b.match.ingredients.length === m.ingredients.length && b.match.ingredients.every((x) => m.ingredients.includes(x)));
  const live = alike.filter((b) => isOrder(b.line));
  return live.length ? live : alike.slice(0, 1);
}
