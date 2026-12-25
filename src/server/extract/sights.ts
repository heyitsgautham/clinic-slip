// People with no capital letter to find them by: "रिया को कैलपोल", "பிரியாவுக்கு ஆறு வயசு", "rohan seven years".
// Speech comes back in Hindi or Tamil script, or all in lower case, so a person is found by what the words around them do.
import { conceptsIn } from "@/domain/concepts";
import { EVERYDAY } from "@/domain/medicines";
import { ILLNESS, NOBODY_WORDS } from "@/domain/nobody";
import { find, plain } from "@/domain/text";
import { GRAMMAR } from "@/domain/whole";
import { GIVE, KIN_WORDS, kinWord, TAKE, TOLD, type Kin } from "./whose";

export type Sight = {
  name: string;
  /** The word and the sign after it. */
  start: number;
  end: number;
  age: number | null;
  kg: number | null;
  /** "51 M", "sixty male", or a dictated line that opens "harish 40 bp". */
  sexed: boolean;
  kin: Kin | null;
  /** "Mera naam X", "I am X". */
  intro: boolean;
  /** Somebody who came along: "main iski maa X", "her husband X". */
  minder: boolean;
  /** "X ko", "X ke liye", "X-க்கு", "for X", "give X". */
  to: boolean;
  /** "X ko" or "give X" with a medicine right after it. */
  given: "to" | "give" | null;
  /** "Tina Ascoril 5 ml": the medicine is the very next word. */
  bare: boolean;
  /** "X ji", "X aap", "X, you". */
  call: "ji" | "you" | null;
  /** "Sunita, aap Shelcal lena": spoken to, and given something of their own. */
  told: boolean;
  /** "X ko bukhar hai", "X has cough". */
  ill: boolean;
  also: boolean;
  /** "Had it last week". */
  gone: boolean;
  /** "The older one", "chhote ko", "the 6 year old": nobody's name, and still one of two. */
  label: string | null;
};

const NOBODY = new Set(NOBODY_WORDS.split("|"));
const folded = (w: string) => plain(w).trim();
const NOBODY_FOLDED = new Set([...NOBODY].map(folded));
const letters = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{M}]/gu, "");

/** "பிரியாவுக்கு" is பிரியா, "அருணுக்கு" is அருண், and "karthikku" is karthi. */
function unbent(word: string): { base: string; dative: boolean } {
  // "சரோஜாம்மா, நீங்க ...": a respectful ending, and the same சரோஜா.
  const amma = /^(.{3,})(?:யம்மா|ம்மா|யக்கா|க்கா|ண்ணா)$/u.exec(word);
  if (amma) return { base: amma[1], dative: false };
  const tamil = /^(.{2,}?)(வுக்கு|க்கு)(?:ம்|காக)?$/u.exec(word);
  if (tamil) return { base: tamil[2] === "க்கு" ? tamil[1].replace(/ு$/u, "்") : tamil[1], dative: true };
  const latin = /^(\p{L}{3,}?)(?:v?ukku|kku)(?:m|ga)?$/u.exec(word);
  return latin ? { base: latin[1], dative: true } : { base: word, dative: false };
}

function couldBeName(word: string, isMedicine: (w: string) => boolean): boolean {
  const w = folded(word);
  if (letters(word).length < 3 || !w || /\d/.test(w) || /['’]/.test(word) || ILLNESS.test(w)) return false;
  return !NOBODY_FOLDED.has(w) && !KIN_ALL.has(word.toLowerCase()) && !KIN_TAMIL[word] && !find(` ${w} `, `${GRAMMAR}|${EVERYDAY}`) && !conceptsIn(word).length && !isMedicine(word);
}

/** The Tamil words as they stand on their own. `whose.ts` keeps the stems that go before "க்கு". */
const KIN_TAMIL: Record<string, Kin> = { அம்மா: "mother", அப்பா: "father", பையன்: "son", மகன்: "son", பொண்ணு: "daughter", மகள்: "daughter", குழந்தை: "child", பாப்பா: "child", கணவர்: "husband", புருஷன்: "husband", மனைவி: "wife", பொண்டாட்டி: "wife", பாட்டி: "grandmother", தாத்தா: "grandfather", அண்ணன்: "brother", பேரன்: "child", பேத்தி: "child", தம்பி: "brother", அக்கா: "sister", தங்கச்சி: "sister", மாமியார்: "mother-in-law", மாமனார்: "father-in-law" };
const KIN_ALL = new Set(`${KIN_WORDS}|sister`.split("|"));
const KIN = `${KIN_WORDS}|sister|${Object.keys(KIN_TAMIL).join("|")}`;
const kinOf = (w: string): Kin | null => (w === "sister" ? "sister" : (KIN_TAMIL[w] ?? kinWord(w) ?? null));
const HIS = "iski|iska|iske|uski|uska|uske|inki|inka|inke|unki|unka|unke|her|his|their|इसकी|इसका|उसकी|उसका|इनकी|इनका|उनकी|उनका|அவன்|அவள்|அவர்|அவங்க|இவன்|இவள்|இவர்|இவங்க|avan|aval|avar|ivan|ival|ivar";
const ME = "main|i|i'm|i am|मैं|naan|நான்";
const COP = "is|hai|है|हैं|hain|ka|ki|ke|का|की|के|ko|को|ji|जी|age|aged|umar|umra|उम्र|also|bhi|भी|now|just|only|abhi|turned|and|he is|she is|he's|she's";
const YEARS = "years?|yrs?|yr|saal|sal|baras|साल|बरस|वर्ष|வயசு|வயது|vayasu|vayasa";
const MONTHS = "months?|mahine|mahina|महीने|महीना|மாசம்|மாதம்|maasam";
const KILO = "kilos?|kgs?|किलो|கிலோ";
const PAST = "se|since|ago|back|pehle|from|से|पहले|முன்னாடி";

/** "Salim bhai", "Lakshmi amma": a title after the name, and not a relation of theirs. */
const HONOUR = "ji|bhai|bhaiya|ben|behen|didi|amma|anna|akka|saab|sahab|sahib|sir|madam|aunty|uncle|जी|भाई|भैया|बहन|दीदी|साहब|अम्मा|அம்மா|அண்ணா|அக்கா|சார்|மேடம்";
const JI = `(?: (?:${HONOUR}))?`;
const TO = new RegExp(`^${JI} (?:ko|ke liye|को|के लिए)(?= )`, "u");
const AGE = new RegExp(`^(?: (?:${COP}))* (\\d{1,3}(?:\\.\\d+)?) (?:(${YEARS})|(${MONTHS})|(${KILO})|(m|f|male|female))(?: old)?(?= )(?! (?:${PAST}) )(?:(?: (?:${COP}))* (\\d{1,3}(?:\\.\\d+)?) (?:${KILO})(?= ))?`, "u");
const BARE_AGE = new RegExp(`^(?: (?:${COP}|hoon|हूं))* (\\d{2})(?= )(?! (?:mg|ml|mcg|%|x|times|days?|din|दिन|weeks?|drops?|units?|${KILO}|${MONTHS}|saal (?:${PAST})|years? (?:${PAST})) )`, "u");
const ILL_LINK = new RegExp(`^${JI} (?:ko|को|has|is|have|having|had|got|ke|ki|ka|के|की|का|also|bhi|भी|के भी|dono)(?= )`, "u");
const UNWELL = "bp|b p|sugar|thyroid|pressure|diabetes|asthma|शुगर|बीपी|थायराइड|प्रेशर|சுகர்|பிபி|பிரஷர்|தைராய்டு|beemar|bimar|bimaar|sick|unwell|ill|down|taklif|takleef|dikkat|theek nahi|बीमार|तकलीफ|दिक्कत|ठीक नहीं|உடம்பு|சரியில்ல|pain|dard|दर्द|வலி|வலிக்குது|cold|worms|keede|कीड़े|sardi|zukam|सर्दी|जुकाम|infection";
const GONE = "had|was|were|thi|tha|the|hui thi|hua tha|last week|last month|pichhle|pichle|था|थी|थे|पिछले|இருந்தது|இருந்துச்சு|வந்தது|வந்துச்சு|போன|irundhadhu|irundhuchu";
const ALSO = "bhi|भी|also|too|as well";
const SHOULD = /^ (?:(?:should|must|can|needs to|has to|will)(?: also)? (?:take|have|use|start|get)|needs|takes|gets)(?= )/u;
const YOU = new RegExp(`^${JI} (?:aap|tum|you|आप|तुम|neenga|நீங்க|நீங்கள்|நீ)(?= )`, "u");
const NAMED = new RegExp(` (?:name is|name|naam|नाम|பேர்|பேரு|பெயர்|peru|per)(?: (?:is|hai|है))? $`, "u");
const I_AM = new RegExp(` (?:i am|i'm|im|main|मैं|naan|நான்|this is|ye|yeh|यह|ये|இது|idhu) $`, "u");
const KIN_BEFORE = new RegExp(` (?:(${HIS}) )?(${KIN})(?: (?:is|hai|है|ji|जी|named|(?:ka|ki|का|की) (?:naam|नाम)|பேர்|name is))? $`, "u");
const KIN_AFTER = new RegExp(`^(?: (?:hoon|hu|हूं))?(?: and)? (?:${HIS}) (${KIN})(?= )`, "u");

const SIGN = new RegExp(`^[\\s,]*(?:(?:${HONOUR})(?![\\p{L}\\p{M}])[\\s,]*)?(?:(?:aap|tum|you|आप|तुम|neenga|நீங்க|நீங்கள்|நீ|ko|ke liye|को|के लिए)(?![\\p{L}\\p{M}]))?`, "iu");

/** After "meri patni" a name is followed by one of these, and "papa cigarette peete hain" is not about a Cigarette. */
const JOINT = /^ (?:and|aur|और|bhi|भी|also|too|hoon|हूं|hai|hain|है|हैं|is|has|have|had|ka|ki|ke|का|की|के|ne|ने|aayi|aaya|aaye|आई|आया|he|she|we|\d)(?= )/u;

/** Between a name and the medicine right after it: "Hetal ben Thyronorm", "Kashif take Forcan". */
const BARE = new RegExp(`^\\s+(?:(?:${HONOUR})\\s+)?(?:(?:take|use|have|start)\\s+)?(?:(?:tab|cap|syp|syrup)\\s+)?$`, "iu");

/** Everybody a sentence shows by what is said of them, in the order said. Whether they are somebody is for `peopleIn` to decide. */
export function sights(text: string, isMedicine: (w: string) => boolean): Sight[] {
  const out: Sight[] = labels(text);
  const label = /^\s*\p{L}[\p{L}\p{M} .'-]{0,20}:\s*/u.exec(text)?.[0].length ?? 0;
  const words = [...text.matchAll(/[\p{L}\p{M}]+(?:['’][\p{L}\p{M}]+)?/gu)].filter((m) => m.index >= label).map((m) => ({ word: m[0], start: m.index, end: m.index + m[0].length, ...unbent(m[0]) }));
  for (let i = 0; i < words.length; i++) {
    const w = words[i];
    if (!couldBeName(w.base, isMedicine) || (w.dative && kinDative(w.word)) || out.some((o) => o.label && o.start < w.end && w.start < o.end)) continue;
    const before = plain(text.slice(Math.max(label, w.start - 60), w.start));
    const kinBefore = KIN_BEFORE.exec(before);
    const named = NAMED.test(before);
    // "I am Anil Kumar, 50": the second word is the rest of the name.
    const next = words[i + 1];
    const surname = (kinBefore || named || I_AM.test(before)) && next && /^\s+$/.test(text.slice(w.end, next.start)) && !w.dative && couldBeName(next.base, isMedicine) ? next : null;
    const { end, dative } = surname ?? w;
    const raw = text.slice(end, end + 110);
    const after = plain(raw);
    const said = /^[^.;!?।]*/u.exec(raw)![0];
    const near = said.split(/\s+/).filter(Boolean).slice(0, 7).join(" ");
    const afterKin = KIN_AFTER.exec(after);
    const intro = named || (I_AM.test(before) && (!!afterKin || /^\s*(?:[,.।]|$)/.test(raw) || /^ (?:hoon|hun|hu|हूं|and|aur|और|bol|speaking|here|\d)/u.test(after)));
    // "रिया, छह साल" is her age. "Daane nikle hain, barah saal" is not the age of the word before the comma.
    const pause = /^([^,;]*)[,;]/.exec(raw)?.[1] ?? null;
    const reach = pause === null || !/[\p{L}\p{N}]/u.test(pause.replace(SIGN, "")) || /\d/.test(plain(pause)) ? after : plain(pause);
    const age = AGE.exec(reach);
    // "harish 40 bp telma 40 od": a dictated line opens with the name and the age.
    const opens = /^\s*(?:next\s+|patient\s+)?$/iu.test(text.slice(label, w.start)) && (conceptsIn(near).length > 0 || !!find(plain(near), UNWELL));
    const bare = !age && (intro || kinBefore || opens) ? BARE_AGE.exec(reach) : null;
    const to = dative || TO.test(after);
    const lead = / (?:for|give|to)(?: (?:baby|master|little|mr|mrs|ms|miss|smt|shri))? $/u.exec(before)?.[0] ?? "";
    const you = YOU.exec(after);
    const ji = new RegExp(`^ (?:${HONOUR})(?= )`, "u").test(after);
    const link = dative || ILL_LINK.test(after);
    const medicine = words.find((x) => x.start >= end && isMedicine(x.word));
    const should = SHOULD.test(after) ? (/^\s+(?:(?:should|must|can|needs to|has to|will)(?: also)?\s+\p{L}+|needs|takes|gets)/iu.exec(raw)?.[0].length ?? 0) : 0;
    const signEnd = end + (should || (you || TO.test(after) || ji ? raw.length - raw.replace(SIGN, "").length : 0));
    // "Bahar ka khana doctor, kal se ulti hai": what comes after the comma is about somebody else.
    const own = dative || /^ (?:ko|को|has|is|have|had|got)(?= )/u.test(after) ? near : near.split(",")[0];
    const ill = link && (conceptsIn(own).length > 0 || !!find(plain(own), UNWELL)) && !words.slice(i + 1, i + 6).some((x) => x.start < end + near.length && isMedicine(x.word));
    const nextWord = words.find((x) => x.start >= signEnd && !/^(?:bhi|भी|tab|tablet|cap|capsule|syp|syrup|सिरप|टैब|சிரப்|a|some|the)$/iu.test(x.word));
    const minder = (!!afterKin && intro) || (!!kinBefore?.[1] && !!find(before, ME));
    const s: Sight = {
      name: surname ? `${w.base} ${surname.base}` : w.base,
      start: lead ? w.start - (text.slice(0, w.start).length - text.slice(0, w.start).replace(/(?:for|give|to)\s+(?:(?:baby|master|little|mrs?|ms|miss|smt|shri)\.?\s+)?$/iu, "").length) : w.start,
      end: Math.max(end, signEnd),
      age: age && !age[4] ? Number(age[1]) / (age[3] ? 12 : 1) : bare ? Number(bare[1]) : null,
      kg: age ? (age[4] ? Number(age[1]) : age[6] ? Number(age[6]) : null) : null,
      sexed: !!age?.[5] || (opens && !!bare) || (!!age?.[2] && /^ (?:years? |yrs? |saal )?(?:old )?(?:m|f|male|female|purush|mahila)(?= )/.test(after.slice(age[0].length))),
      kin: afterKin ? kinOf(afterKin[1]) : kinBefore && (JOINT.test(after) || /^\s*(?:[,.।;]|$)/.test(raw) || / (?:is|hai|है|naam|नाम|name|named|பேர்) $/u.test(before) || dative || to || you || ji || age || bare) ? kinOf(kinBefore[2]) : null,
      intro,
      minder,
      to: (to || !!lead || SHOULD.test(after)) && !TOLD.test(text.slice(Math.max(end, signEnd))) && !(/(?:ne|ने)$/u.test(w.base) && !dative),
      given: nextWord && isMedicine(nextWord.word) && /^[\s,]*(?:\p{L}+\s+)?$/u.test(text.slice(signEnd, nextWord.start)) ? (SHOULD.test(after) ? "to" : to && !dative && / (?:ko|को)$/u.test(TO.exec(after)?.[0] ?? "") ? "to" : / give /.test(lead) ? "give" : null) : null,
      bare: !to && BARE.test(text.slice(end, medicine?.start ?? end)),
      call: ji ? "ji" : you ? "you" : null,
      told: !!you && /(?:^|[.,;:!?।])\s*(?:(?:aur|and|ab|now|और|अब)\s+)?$/iu.test(text.slice(0, w.start)) && takesIt(said) === "takes" && words.some((x) => x.start > end && x.start < end + said.length && isMedicine(x.word)),
      ill,
      also: !!find(plain(near.split(",")[0]), ALSO) || /க்கும்$/u.test(w.word),
      gone: ill && !!find(plain(near), GONE),
      label: null,
    };
    if (s.age !== null || s.kg !== null || s.kin || s.intro || s.to || s.call || s.ill || s.bare) out.push(s);
    if (surname) i++;
  }
  return out.sort((a, b) => a.start - b.start);
}
const kinDative = (w: string) => new RegExp(`^(?:${KIN_WORDS})[\\s-]*(?:v|n|r)?[ui]?kk?u`, "iu").test(w);

const ONE = "wale|wali|bachche|bacche|bachchi|bachcha|bete|beti|beta|bhai|behen|ladke|ladki";
const ONE_HI = "वाले|वाली|बच्चे|बच्ची|बेटे|बेटी|भाई|बहन|लड़के|लड़की";
const KID = "one|child|kid|boy|girl|son|daughter|brother|sister|baby";
const E = "(?![\\p{L}\\p{M}])";
const W = "(?<![\\p{L}\\p{M}])";
const LABELS: [string, RegExp][] = [
  ["elder", new RegExp(`${W}(?:bade|badi|bada)(?:\\s+(?:${ONE}))?\\s+(?:ko|ke liye)${E}|${W}(?:बड़े|बड़ी)(?:\\s+(?:${ONE_HI}))?\\s+(?:को|के लिए)${E}|${W}(?:for|give)\\s+(?:the |your |my )?(?:older|elder|bigger|big)(?:\\s+(?:${KID}))?${E}|${W}(?:பெரியவனு|பெரியவளு|பெரியவரு|பெரிய\\s+(?:பையனு|பொண்ணு|குழந்தை))க்கு${E}`, "giu")],
  ["younger", new RegExp(`${W}(?:chhote|chhoti|chote|choti)(?:\\s+(?:${ONE}))?\\s+(?:ko|ke liye)${E}|${W}(?:छोटे|छोटी)(?:\\s+(?:${ONE_HI}))?\\s+(?:को|के लिए)${E}|${W}(?:for|give)\\s+(?:the |your |my )?(?:younger|smaller|small|little)(?:\\s+(?:${KID}))?${E}|${W}(?:சின்னவனு|சின்னவளு|சின்னவரு|சின்ன\\s+(?:பையனு|பொண்ணு|குழந்தை))க்கு${E}`, "giu")],
  ["first", new RegExp(`${W}(?:ek|एक)\\s+(?:ko|को)${E}|${W}(?:pehle|pehli)\\s+(?:${ONE})\\s+(?:ko|ke liye)${E}|${W}(?:पहले|पहली)\\s+(?:${ONE_HI})\\s+(?:को|के लिए)${E}|${W}(?:for|give)\\s+the\\s+first\\s+(?:${KID})${E}`, "giu")],
  ["second", new RegExp(`${W}(?:doosre|dusre|doosri|dusri)(?:\\s+(?:${ONE}))?\\s+(?:ko|ke liye)${E}|${W}(?:दूसरे|दूसरी)(?:\\s+(?:${ONE_HI}))?\\s+(?:को|के लिए)${E}|${W}(?:for|give)\\s+the\\s+(?:second|other)\\s+(?:${KID})${E}`, "giu")],
];
const BY_AGE = new RegExp(`${W}(?:(?:for|give)\\s+the\\s+)?([\\p{L}\\p{M}\\d]+)[\\s-]*(?:saal|साल|years?|வயசு)(?:[\\s-]*old${E}|(?:\\s+(?:ke|ki|ka|के|की|का|${ONE}|${ONE_HI}|பையனு|பொண்ணு|குழந்தை))+\\s*(?:ko|ke liye|को|के लिए|க்கு)${E})`, "giu");
/** "Bade ko ..., chhote ko ...": two people nobody named. */
function labels(text: string): Sight[] {
  const none = { age: null, kg: null, sexed: false, kin: null, intro: false, minder: false, to: true, given: null, bare: false, call: null, told: false, ill: false, also: false, gone: false };
  const found = LABELS.flatMap(([label, re]) => [...text.matchAll(re)].map((m) => ({ ...none, name: label, label, start: m.index, end: m.index + m[0].length })));
  const aged = [...text.matchAll(BY_AGE)].flatMap((m) => {
    const n = Number(folded(m[1]));
    return n > 0 && n < 100 && (/^(?:for|give)/i.test(m[0]) || !/old$/i.test(m[0])) ? [{ ...none, name: `${n} years`, label: `${n} years`, age: n, start: m.index, end: m.index + m[0].length }] : [];
  });
  return [...found, ...aged];
}

/** Whether the words after somebody's name have them take it, or give it to somebody else. */
export function takesIt(text: string): "takes" | "gives" | null {
  const [t, g] = [text.search(TAKE), text.search(GIVE)];
  return g >= 0 && (t < 0 || g < t) ? "gives" : t >= 0 ? "takes" : null;
}
