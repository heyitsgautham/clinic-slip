// The parts of an order that change it: an exception, a second strength, words that say it is an old medicine.
// All of it is read from the doctor's words, because the model files these differently from one run to the next.
import { parseDuration, parseTiming } from "@/domain/parse";
import { find, plain } from "@/domain/text";

type Range = { start: number; end: number };
const W = "(?<![\\p{L}\\p{M}\\p{N}])";
const E = "(?![\\p{L}\\p{M}\\p{N}])";

export const PART_OF_DAY =
  /(?<!\p{L})(?:subah|savere|dopahar|dopeher|shaam|sham|raat|morning|noon|afternoon|evening|night|bed ?time|breakfast|lunch|dinner|kaalaila|kaalai|madhiyam|saayangalam|raathiri|iravu)(?!\p{L})|सुबह|दोपहर|शाम|रात|காலை|மதியம்|சாயங்காலம்|ராத்திரி|இரவு/iu;
export const SOS = /(?<!\p{L})(?:sos|prn|zaroorat|zarurat|jarurat|if needed|as needed|when needed|only if|ज़रूरत|जरूरत)(?!\p{L})/iu;

// ---------- "but if ..., take only 12" ----------

const WHEN = new RegExp(
  `${W}(?:if|agar|unless|when|whenever|jab|jis din|in case|on (?:any |the |those )?days?|any day|the day|अगर|जब|जिस दिन)${E}|${W}(?:irundha|irundhaa|vandha|vandhaa)${E}|இருந்தா|வந்தா`,
  "iu",
);
/** Words that turn a condition round: the medicine is left out when it holds. */
const LEAVE = new RegExp(
  `${W}(?:skip|omit|hold|stop|leave (?:it|out|that|this|the)|miss (?:it|that|this|the)|no need|do not (?:take|give|use|inject)|don['’]?t (?:take|give|use|inject)|not to be taken|mat (?:lena|lo|lein|dena|do|khana)|nahi(?:n)? (?:lena|leni|dena|khana)|na le\\p{L}*|chhod\\p{L}*|chod\\p{L}*|band (?:kar|kr)\\p{L}*|saapidadhinga|vendam)${E}|मत (?:लेना|लो|देना)|नहीं (?:लेना|लेनी)|छोड़|बंद कर|வேண்டாம்|நிறுத்த`,
  "iu",
);
const N = "(?:\\d+(?:[.,]\\d+)?|half|a half|one|two|three|four|double|twice|aadh[aie]|ek|do|teen|dedh|आधी|आधा|एक|दो|तीन|paathi|paadhi|பாதி)";
const UNIT = "(?:\\s*(?:units?|u|tabs?|tablets?|mg|mcg|ml|puffs?|goli(?:yan)?|यूनिट|गोली))?";
/** Another dose than the usual one. A number that only says how high the sugar is doesn't count. */
const CHANGED = new RegExp(
  `${W}(?:take|give|have|put|inject|use|make it|bring it|go to|go up by|go down by|come down by|cut (?:it )?to|reduce (?:it )?to|increase (?:it )?to|change (?:it )?to|shift (?:it )?to|switch (?:it )?to|down to|up to)\\s+(?:(?:it|only|just|an?|the)\\s+)*(?:${N}|extra|another|more|less)${E}` +
    `|${W}${N}${UNIT}\\s+(?:only|that day|extra|more|instead|hi|aur|zyada|lena|leni|lo|le lena|kar|कर|ले|लेना|लो|ही)${E}` +
    `|${W}by\\s+${N}\\s*(?:units?|mg|mcg|tablets?)${E}|${W}(?:only|just|sirf|bas|सिर्फ)\\s+${N}${E}|${W}(?:extra|another|double|cut|reduce|increase|raise|badha\\p{L}*|ghata\\p{L}*|kam kar\\p{L}*)${E}|बढ़ा|घटा|कम कर`,
  "iu",
);
/** "One in the morning", as a dose of its own. */
const OWN_DOSE = new RegExp(`${W}${N}${UNIT}\\s+(?:in the |at |the |after |before )?(?:${PART_OF_DAY.source})|(?:${PART_OF_DAY.source})(?:\\s+ko)?\\s+${N}${E}`, "iu");

/** A regular time to take it, said before these words. */
const regular = (words: string) => !!parseTiming(words).value && !SOS.test(words);

/**
 * "20 units at bedtime, but if the sugar is under 100 take only 14": the second half is an exception to a dose that
 * already stands, and must never be read as when to take the first. `text` is what follows the medicine's name.
 * `stands` is true when the regular dose was said in the sentence before.
 */
export function exceptionIn(text: string, stands = false): Range | null {
  const when = WHEN.exec(text);
  if (!when) return null;
  // The clause around the condition, from the comma before it.
  const cut = /[,;:(]\s*(?!\d)[^,;:(]*$|(?<![\p{L}\p{M}])(?:but|lekin|par|magar|लेकिन|पर|aana|ஆனா)(?![\p{L}\p{M}])[^,;:(]*$/iu.exec(text.slice(0, when.index));
  let start = stands ? 0 : cut ? cut.index : when.index;
  // "Take it at night if you feel sick": with no comma, what stands before the "if" is the dose itself.
  if (cut && !stands && !regular(text.slice(0, start))) start = when.index;
  const before = text.slice(0, start);
  if (!stands && !regular(before)) return null;
  let end = text.length;
  // "..., one month" at the end is how long to take the usual dose.
  const tail = /,\s*([^,]+?)[\s.।]*$/u.exec(text.slice(start));
  if (tail && isLength(tail[1])) end = start + tail.index;
  const clause = text.slice(start, end);
  if (!LEAVE.test(clause) && !CHANGED.test(clause) && !OWN_DOSE.test(text.slice(start, when.index))) return null;
  const lead = /^[\s,;:(]*(?:(?:but|and|aur|lekin|par|magar|लेकिन|और|पर)\s+)?/iu.exec(clause)![0].length;
  const range = { start: start + lead, end: start + clause.replace(/[\s.,;।)]+$/u, "").length };
  return range.end > range.start ? range : null;
}

/** Speaks of a dose, and not only of how the patient feels. */
export const namesDose = (words: string) => /(?<!\p{L})(?:units?|dose|doses|tablets?|tabs?|goli\p{L}*|half|aadh[aie]|mg|यूनिट|गोली|आधी)(?!\p{L})/iu.test(words);

// ---------- "500 morning, 750 night" ----------

const NUMBER = "\\d+(?:\\.\\d+)?";
const DAY = `(?:(?:in the|at|after|before|every|each|roz|the)\\s+)?(?:${PART_OF_DAY.source})(?:\\s+(?:ko|mein|ke baad|se pehle|को|में|ku))?`;
const MG = "(?:\\s*(?:mg|mcg|gm?|मिलीग्राम))?";
const NEXT = "\\s*(?:,|;|&|\\+|/|and|aur|then|phir|और|फिर)?\\s*(?:and|aur|और)?\\s*";
const DOSE_THEN_DAY = new RegExp(`^[\\s,-]*(${NUMBER})${MG}\\s+(${DAY})(${NEXT}(${NUMBER})${MG}\\s+${DAY}(?:${NEXT}${NUMBER}${MG}\\s+${DAY})?)`, "iu");
const DAY_THEN_DOSE = new RegExp(`^[\\s,-]*(${DAY})\\s+(${NUMBER})${MG}(${NEXT}${DAY}\\s+(${NUMBER})${MG}(?:${NEXT}${DAY}\\s+${NUMBER}${MG})?)(?!\\s*(?:units?|u|ml|drops?|puffs?|tabs?|tablets?|goli)\\b)`, "iu");
/**
 * Two strengths of one medicine at two times. The first is the order, and the words of the second are given back to be
 * shown as said. "100 morning, 2 at night" may be two tablets, so a small second number is left to be asked about.
 */
export function twoStrengths(text: string): { strength: Range; day: Range; second: Range } | null {
  const a = DOSE_THEN_DAY.exec(text);
  const b = a ? null : DAY_THEN_DOSE.exec(text);
  const m = a ?? b;
  if (!m) return null;
  const [first, day, rest, other] = a ? [m[1], m[2], m[3], m[4]] : [m[2], m[1], m[3], m[4]];
  if (Number(other) < 4 && Number(first) > 4 * Number(other)) return null;
  const at = (words: string, from = 0): Range => ({ start: m.index + m[0].indexOf(words, from), end: m.index + m[0].indexOf(words, from) + words.length });
  const second = at(rest, m[0].length - rest.length);
  const lead = /^[\s,;&+/]*(?:(?:and|aur|then|phir|और|फिर)\s+)*/iu.exec(rest)![0].length;
  return { strength: at(first), day: at(day), second: { start: second.start + lead, end: second.end } };
}

// ---------- "Make it 20 morning and 10 night" ----------

const COUNT = "(?:\\d+(?:\\.\\d+)?|half|one|two|three|four|five|six|eight|ten|twelve|fourteen|fifteen|sixteen|eighteen|twenty|thirty|forty|aadh[aie]|ek|do|teen|char|chaar|paanch|chhe|aath|das|barah|chaudah|pandrah|solah|bees|एक|दो|तीन|आधी)";
const EACH = `${COUNT}${UNIT}\\s+(?:${DAY})`;
const EACH_TURNED = `(?:${DAY})\\s+${COUNT}${UNIT}(?![\\p{L}\\p{N}])`;
const DAY_DOSES = new RegExp(`${W}(?:${EACH}(?:${NEXT}${EACH})*|${EACH_TURNED}(?:${NEXT}${EACH_TURNED})*)`, "giu");
/** "20 morning and 10 night", "subah 28 aur raat ko 18": the longest run of doses at times of day. */
export function dayDoses(text: string): Range | null {
  const runs = [...text.matchAll(DAY_DOSES)].map((m) => ({ start: m.index, end: m.index + m[0].length }));
  return runs.sort((a, b) => b.end - b.start - (a.end - a.start))[0] ?? null;
}
/** The doctor sets a new dose, in a sentence that doesn't name the medicine. */
export const setsDose = (words: string) => /(?<!\p{L})(?:make (?:it|that)|bring (?:it|that)|take|give|now|from (?:today|tonight|tomorrow)|then|reduce|increase|cut|change|go (?:up|down)|let it be|only|ab|aaj se|kal se|kar (?:do|dijiye|dete|lo)|karo|lena|lo|lijiye|kam|badha|inime|innimel)(?!\p{L})|कर (?:दो|दीजिए|लो)|अब|आज से|இனிமே/iu.test(words) && /\d|(?<!\p{L})(?:half|one|two|three|four|five|six|eight|ten|twelve|twenty|thirty|aadh|ek|do|teen)/iu.test(words) && !/[?？]\s*$/.test(words);
/** "How much are you taking?", "kitna le rahe ho?" */
export const asksDose = (words: string) => /[?？]\s*$/.test(words) && /(?<!\p{L})(?:how (?:much|many|often)|what dose|which dose|what strength|dose|kitn[aei]|kaunsi dose|evvalavu|ethana|ethanai)(?!\p{L})|कितन|எவ்வளவு|எத்தனை/iu.test(words);

// ---------- Once only, and "before that" ----------

/** "Single dose", "sirf ek baar". "Only once a day" is every day. */
export const onceOnly = (text: string): Range | null => {
  const m = /(?<!\p{L})(?:single (?:oral )?dose(?: only)?|one dose only|one[- ]time(?: only)?|once only|only once(?!\s*,?\s*(?:a|per|in|every|daily|at)(?!\p{L}))|(?:sirf|bas|keval) ek (?:hi )?(?:baar|dose|khuraak)|ek hi (?:baar|dose|khuraak)|ek baar (?:hi|bas)|bas ek baar|stat dose|single shot|ore oru (?:thadava|murai|velai)|oru thadava(?:i)? mattum)(?!\p{L})|(?:सिर्फ़?|बस|केवल) एक (?:ही )?(?:बार|खुराक)|एक ही (?:बार|खुराक)|ஒரே (?:ஒரு )?(?:தடவை|முறை|வேளை)|ஒரு (?:தடவை|முறை) மட்டும்/iu.exec(text);
  return m && { start: m.index, end: m.index + m[0].length };
};
/** "5 days before that" says nothing without what "that" is. */
export const pointsBack = (words: string) => /(?<!\p{L})(?:(?:before|after|until|till|from) (?:that|it|this|then|the same)|the day (?:after|before)(?!\s+(?:tomorrow|yesterday|the|your|surgery|operation))|by then|on that day|with it|usse|us ?se|uske|us din|adhukku|athukku)(?!\p{L})|उससे|उसके|उस दिन|அதுக்கு|அதற்கு/iu.test(words);

// ---------- An old medicine, or an order ----------

const TAKEN =
  "takes|taking|took|taken|already|existing|current|currently|ongoing|regular|regularly|since|started (?:last|in)|was on|were on|is on|are on|has been|been on|used to|earlier|previously|before this|k c o|kco|known case|history of|h o|for (?:the last |the past |many |several |about |over |more than )?\\d* ?(?:years|yrs|months now)|for years|years|leta|leti|lete|le raha|le rahi|le rahe|leti hain|khata|khati|khate|kha raha|kha rahi|kha rahe|chal raha|chal rahi|chal rahe|chalu hai|pehle se|purani|kab se|saal se|mahine se|podraanga|podraan|podren|podaren|saapidren|saapidraanga|edukkiren|edukaren|eduthukitu|लेता|लेती|लेते|ले रहा|ले रही|ले रहे|खाता|खाती|खाते|चल रहा|चल रही|चल रहे|पहले से|साल से|महीने से|சாப்பிடுறேன்|சாப்பிடுறாங்க|போடுறேன்|போடுறாங்க|எடுக்கிறேன்";
const ASKED = "dawai|dawa|dawaiyan|medicine|medicines|medication|medications|tablet|tablets|goli|goliyan|taking|le rahe|lete|leti|khate|marundhu|maathirai|दवा|दवाई|गोली|लेते|மருந்து|மாத்திரை";
/** "HTN on Amlong", with `before` being what stands in front of the name. "Put him on" and "start on" are orders. */
export const isOn = (before: string) => /(?<!\p{L})on\s+(?:tab|cap|inj|t|c)?\.?\s*$/iu.test(before) && !/(?<!\p{L})(?:put|start\p{L}*|begin|keep|continue|shift|switch)\s+(?:\p{L}+\s+)?on\s+(?:tab|cap|inj|t|c)?\.?\s*$/iu.test(before);
/** The words say the patient has this medicine already. */
export const saysTaken = (words: string) => !!find(plain(words), TAKEN) || /(?<!\p{L})k\/?c\/?o(?!\p{L})/iu.test(words) || /(?:^|[.,;:]\s*|\b(?:he|she|patient|pt)\s+)on\s+(?!(?:mon|tues|wednes|thurs|fri|satur|sun)day|the\b|an?\b|day\b|alternate|empty)/i.test(words.trim());
/** "Kaunsi dawai chal rahi hai?" */
export const asksWhatTaken = (words: string) => /[?？]\s*$/.test(words) && !!find(plain(words), ASKED);

/** Nothing but a length of time: "One month.", "do mahine tak", "x 15 days". */
export function isLength(words: string): boolean {
  const rest = plain(words.replace(/[।.]/gu, " ")).replace(/ (?:for|x|tak|ke liye|continue|continued|chalu|rakhna|rakhein|sab|total|तक|के लिए|varaikkum|வரை) /gu, " ").replace(/ (?:for|x|tak|तक) /gu, " ");
  return !!parseDuration(words).value && rest.trim().split(" ").length <= 2;
}
export const daysOf = (words: string): number | null => {
  const d = parseDuration(words).value;
  return d && "days" in d ? d.days : null;
};

/** "Twenty minutes before dinner", "aadha ghanta pehle": more than "before food". */
export const howLongBefore = (words: string): string | null =>
  /(?:(?:\d+|half(?: an?)?|an?|one|two|ten|fifteen|twenty|thirty|forty|aadh[ae]|ek|do|das|pandrah|bees|tees|आधा|आधे|एक|दो|दस|पंद्रह|बीस|तीस)(?:\s+(?:to|se|-)\s+\S+)?)\s*(?:minutes?|mins?|hours?|hrs?|ghant[ae]|मिनट|घंट[ाे])\s*(?:before|after|pehle|pahle|baad|prior|पहले|बाद)?(?:\s+(?:the\s+)?(?:food|meals?|breakfast|lunch|dinner|khan[ae]|nasht[ae]))?/iu.exec(words)?.[0].trim() ?? null;
