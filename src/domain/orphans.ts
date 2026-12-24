// A separate look through every word, without the model. Anything that sounds like an order, a number,
// an allergy or a stop, and reached neither the pad nor the tray, comes back from here.

import type { Evidence, Segment, TrayItem } from "./types";
import { ALLERGY_WORDS, FORM_WORDS, numbersIn, parseStrength, STOP_WORDS, type SaidNumber } from "./parse";
import { commonList, couldBeMedicine, fits, matchMedicine, type MedicineList, type Product } from "./medicines";
import { alike, find, isIndic, key, locate, plain, sound, tokens, type Token } from "./text";
import { otherListeners } from "./compare";

export type Mention = { name: string; key: string; ingredients: string[]; start: number; end: number; sure: boolean };

/** Brand and generic names that are also ordinary words. They count only beside a strength or a form. */
const ORDINARY = "pan|mox|sumo|happi|alex|remo|act|o2|met|atm|ccm|cital|revital|pause|serta|concor|digene|candid|zita|oxygen|glucose|alcohol|water|iron|zinc|calcium|protein|insulin|normal saline|dextrose|soap|condoms|blood|platelets|charcoal|tar|sulphur|sulfur|a to z|evion|trika|alfoo|toba|deriva|xarelto|flur|looz|lobate|raciper|crestor|sugar|bed|aten|onabet|volini|elocon|enam|volix|warf|zoxan|remo|avil|oxra|perinorm|beta|probiotic";

/** Three letters that can only be a medicine. */
const SHORT_NAMES = "ors|pcm|hcq|mtx";

const scanned = new WeakMap<MedicineList, Map<string, Mention[]>>();
/** Medicine names in the text, from the common set and the essential list. The same words are only read once. */
export function mentionsIn(text: string, list: MedicineList = commonList): Mention[] {
  let memo = scanned.get(list);
  if (!memo) scanned.set(list, (memo = new Map()));
  let hit = memo.get(text);
  if (!hit) {
    if (memo.size > 500) memo.clear();
    memo.set(text, (hit = scan(text, list)));
  }
  return hit;
}

function scan(text: string, list: MedicineList): Mention[] {
  const t = tokens(text);
  const said = numbersIn(text);
  const word = (i: number) => ` ${t[i]?.c ?? ""} `;
  /** The words from i to i+n, with what stands beside them. */
  const look = (i: number, n: number) => {
    const last = t[i + n - 1];
    if (!last || (last.n !== undefined && n > 1 && last.n > 40)) return null;
    const words = text.slice(t[i].start, last.end);
    if (/[.?!,;\n।]/.test(words) || key(words).length < 2) return null;
    const numberAt = (j: number) => (t[j]?.n === undefined ? undefined : said.find((s) => s.start === t[j].start));
    const number = numberAt(i + n) ?? (find(word(i + n), FORM_WORDS) ? numberAt(i + n + 1) : undefined);
    const strength = number && ["bare", "strength", "times"].includes(number.kind) ? parseStrength(`${number.n}${number.kind === "strength" ? number.unit : ""}`) : null;
    const nearForm = number?.kind === "amount" || !!find(word(i + n), FORM_WORDS) || (i > 0 && !!find(word(i - 1), FORM_WORDS));
    const fitsHere = (p: Product[]) => !!strength && p.some((x) => x.strengths.some((s) => fits(s, strength) !== "no"));
    return { words, number, strength, nearForm, fitsHere, start: t[i].start, end: last.end };
  };
  const starts = t.map((x, i) => i).filter((i) => t[i].n === undefined && /[\p{L}]/u.test(t[i].c));
  const out: Mention[] = [];
  const taken = new Set<number>();
  const free = (i: number, n: number) => Array.from({ length: n }, (_, k) => i + k).every((j) => !taken.has(j));
  const take = (i: number, n: number, m: Mention) => {
    for (let j = i; j < i + n; j++) taken.add(j);
    out.push(m);
  };

  // Names spelled as in the list, longest first.
  for (let n = 4; n >= 1; n--)
    for (const i of starts) {
      const at = free(i, n) ? look(i, n) : null;
      if (!at || isIndic(at.words)) continue;
      const known = commonList.exact(at.words);
      const products = known.length ? known : at.strength || at.nearForm ? list.exact(at.words) : [];
      if (!products.length) continue;
      const ordinary = !!find(` ${t.slice(i, i + n).map((x) => x.c).join(" ")} `, ORDINARY) || (key(at.words).length <= 3 && !find(` ${key(at.words)} `, SHORT_NAMES));
      const rare = !products.some((p) => p.common);
      if ((ordinary || rare) && !at.fitsHere(products) && !(at.nearForm && !rare)) continue;
      take(i, n, { name: at.words, key: key(at.words), ingredients: products[0].ingredients, start: at.start, end: at.end, sure: true });
    }
  // Then names that only sound like one: Hindi or Tamil spelling, or "tell me 40".
  for (let n = 1; n <= 3; n++)
    for (const i of starts) {
      const at = free(i, n) ? look(i, n) : null;
      if (!at) continue;
      const indic = isIndic(at.words);
      const numbered = !!at.strength && at.number!.n >= 2;
      if (!numbered && !(indic && couldBeMedicine(at.words))) continue;
      if (n > 1 && indic && !t.slice(i, i + n).every((x) => isIndic(x.c))) continue;
      const m = matchMedicine(at.words, { strength: at.strength });
      const top = m.status === "ok" ? m.products : m.why === "near" && m.choices?.length ? commonList.exact(m.choices[0].label) : [];
      if (!top.length || key(at.words).length < 4) continue;
      const fit = at.fitsHere(top);
      if (m.status === "ok" ? fit || alike(sound(at.words), sound(top[0].name)) >= 0.93 : fit)
        take(i, n, { name: at.words, key: key(top[0].name), ingredients: top[0].ingredients, start: at.start, end: at.end, sure: m.status === "ok" });
    }
  return out.sort((a, b) => a.start - b.start);
}

const DRUG_CONTEXT = `${FORM_WORDS}|dawa|dawai|dawaiyan|dawaai|medicine|medicines|दवा|दवाई|दवाइयां|marundhu|marunthu|மருந்து|antibiotic|insulin`;
const overlap = (a: { start: number; end: number }, b: { start: number; end: number }) => a.start < b.end && b.start < a.end;

export type Accounted = {
  /** Everything on the pad, in the tray, or read as age, weight or review. */
  spans: Evidence[];
  /** Where the names of medicines on the pad were said. */
  nameSpans: Evidence[];
  /** Where the allergies on the pad were said, so an answered question isn't raised again. */
  allergies: Evidence[];
  /** A return date is on the pad, or already being asked about. */
  review: boolean;
  /** Where lengths and times on the pad were said, and what the tray holds. A return date is none of these. */
  times: Evidence[];
  /** Where the facts on the pad and each part of a medicine were said, without the rest of a long quote. */
  read: Evidence[];
  /** Medicines that have a line or a tray item, by name and by ingredients. */
  names: Set<string>;
  ingredients: string[][];
};

export function findOrphans(segments: Segment[], done: Accounted, list: MedicineList = commonList): TrayItem[] {
  const out: TrayItem[] = [];
  const known = (m: Mention) => done.names.has(m.key) || done.ingredients.some((i) => i.length === m.ingredients.length && i.every((x) => m.ingredients.includes(x)));
  for (const [at, seg] of segments.entries()) {
    const answered = (i: { start: number; end: number }) => {
      const mark = /[?？.!।\n]/.exec(seg.text.slice(i.end));
      if (!mark || !"?？".includes(mark[0])) return false;
      return done.allergies.some((e) => (e.segmentId === seg.id && e.start >= i.end) || e.segmentId === segments[at + 1]?.id);
    };
    const used = done.spans.filter((e) => e.segmentId === seg.id);
    const free = (x: { start: number; end: number }) => !used.some((e) => overlap(e, x));
    const t = tokens(seg.text);
    const add = (start: number, end: number, reason: string) => {
      if (out.some((o) => o.evidence[0].segmentId === seg.id && overlap(o.evidence[0], { start, end }))) return;
      out.push({ id: `t-${seg.id}-${start}`, text: seg.text.slice(start, end), reason, important: true, evidence: [{ segmentId: seg.id, start, end }] });
    };

    for (const m of mentionsIn(seg.text, list)) {
      if (known(m) || done.nameSpans.some((e) => e.segmentId === seg.id && overlap(e, m))) continue;
      const end = clauseEnd(seg.text, t, m.end);
      const allergy = !!find(` ${tokens(seg.text.slice(m.start, end)).map((x) => x.c).join(" ")} `, ALLERGY_WORDS);
      add(m.start, end, allergy ? "Allergy or reaction heard, not on the pad" : m.sure ? "Medicine heard, not on the pad" : "May be a medicine, not on the pad");
    }
    const loose: SaidNumber[] = numbersIn(seg.text).filter((n) => ["strength", "amount", "times"].includes(n.kind) && free(n));
    for (const n of loose) if (!(n.kind === "strength" && n.unit === "%")) add(n.start, n.end, "Number heard, not used");
    t.forEach((x, i) => {
      if (!free(x)) return;
      const w = ` ${x.c} `;
      const [start, end] = [t[Math.max(0, i - 3)].start, t[Math.min(t.length - 1, i + 3)].end];
      if (find(w, ALLERGY_WORDS) && answered(x)) return;
      if (find(w, ALLERGY_WORDS)) add(start, end, "Allergy or reaction heard, not on the pad");
      else if (find(w, STOP_WORDS)) {
        const near = t.slice(Math.max(0, i - 4), i + 5).some((y) => find(` ${y.c} `, DRUG_CONTEXT));
        if (near) add(start, end, "Stop heard, not used");
      }
    });

    // An old slip or a strip says nothing about today's advice, return visit or repeat.
    if (seg.source !== "photo") for (const s of sentences(seg.text)) {
      const words = plain(seg.text.slice(s.start, s.end));
      if (/[?？]\s*$/.test(seg.text.slice(s.start, s.end))) continue;
      const back = done.review ? null : comeBack(seg.text, s, t);
      if (back && !done.times.some((e) => e.segmentId === seg.id && overlap(e, back))) add(back.start, back.end, "Return visit heard, not on the pad");
      const tip = find(words, ADVICE) && !find(words, NOT_ADVICE) ? t.find((x) => x.start >= s.start && x.end <= s.end && find(` ${x.c} `, ADVICE_TOPICS)) : undefined;
      // A fact taken from beside these words means somebody read them.
      if (tip && !done.read.some((e) => e.segmentId === seg.id && overlap(e, s) && overlap(e, { start: tip.start - 25, end: tip.end + 25 }))) {
        const near = t.filter((x) => x.start >= s.start && x.end <= s.end);
        const i = near.indexOf(tip);
        add(near[Math.max(0, i - 4)].start, near[Math.min(near.length - 1, i + 5)].end, "Advice heard, not on the pad");
      }
    }

    for (const other of otherListeners(seg)) {
      const whole: Evidence = { segmentId: seg.id, start: 0, end: seg.text.length };
      const ours = mentionsIn(seg.text, list);
      for (const m of mentionsIn(other.text, commonList)) {
        if (!m.sure || known(m) || ours.some((o) => o.key === m.key)) continue;
        if (out.some((o) => o.id === `t-${seg.id}-other-${m.key}`)) continue;
        out.push({ id: `t-${seg.id}-other-${m.key}`, text: other.text.slice(m.start, clauseEnd(other.text, tokens(other.text), m.end)), reason: "Only one listener heard this medicine", important: true, evidence: [whole] });
      }
      if (find(` ${tokens(other.text).map((x) => x.c).join(" ")} `, ALLERGY_WORDS) && !find(` ${t.map((x) => x.c).join(" ")} `, ALLERGY_WORDS) && !out.some((o) => o.id === `t-${seg.id}-other-allergy`))
        out.push({ id: `t-${seg.id}-other-allergy`, text: other.text, reason: "Only one listener heard an allergy", important: true, evidence: [whole] });
    }
  }
  return out;
}

const DRUGS = "medicine|medicines|meds|dawa|dawai|dawaai|davai|dawaiyan|dawaiyaan|tablets|treatment|prescription|दवा|दवाई|दवाइयां|दवाएं|marundhu|marunthu|மருந்து|மருந்துகள்";
const SAME = "same|wahi|vahi|सेम|वही|adhe|athe|அதே";
const SAME_AGAIN = `(?:${SAME}) (?:${DRUGS})|(?:${DRUGS}) (?:sab |saari |सब )?(?:${SAME})(?! (?:nahi|nahin|नहीं))|same as (?:last|before|previous|earlier)|(?:repeat|rpt|continue|ct|cont) (?:all|same|previous|old)|(?:baaki|baki|बाकी|sab|सब) (?:sab |सब )?(?:${SAME})|cst|purani (?:wali )?(?:${DRUGS}) (?:chalu|continue|jaari|chalne)`;
/** Where somebody asked for the last prescription again, for when the model misses it. */
export function saysSameAgain(segments: Segment[]): Evidence | null {
  for (const seg of segments) {
    if (seg.source === "photo") continue;
    for (const s of sentences(seg.text)) {
      const words = seg.text.slice(s.start, s.end);
      const hit = /[?？]\s*$/.test(words) ? null : find(plain(words), SAME_AGAIN);
      const at = hit && locate(words, hit[0].trim())[0];
      if (at) return { segmentId: seg.id, start: s.start + at.start, end: s.start + at.end };
    }
  }
  return null;
}

const ADVICE_TOPICS = "namak|salt|sodium|नमक|uppu|உப்பு|paani|pani|water|fluids|liquids|पानी|लिक्विड|thanni|தண்ணி|தண்ணீர்|walk|walking|वॉक|टहलना|nadai|exercise|exercises|एक्सरसाइज|व्यायाम|kasrat|oily|ऑयली|ऑइली|junk|जंक|spicy|स्पाइसी|tala|तला|mirchi|मिर्च|masala|मसाला|meetha|mitha|sweets|sweet|मीठा|cheeni|chini|चीनी|smoking|cigarette|beedi|bidi|सिगरेट|स्मोकिंग|बीड़ी|alcohol|sharab|शराब|rest|aaram|आराम|रेस्ट|steam|bhaap|bhap|भाप|gargle|gargles|garare|गरारे|गार्गल|thanda|ठंडा|diet|डाइट|parhez|परहेज|outside food|bahar ka khana|बाहर का खाना|sunlight|dhoop|धूप|screen|weight|vajan|wazan|वजन";
const DO_IT = "avoid|reduce|cut down|drink|quit|stop|don't|dont|do not|take|do|plenty|daily|अवॉइड|अवॉयड|kam (?:karo|kar|kariye|kijiye|karein|karna|khao|khaiye|lo|rakho)|kam|कम|zyada|jyada|ज्यादा|khaiye|khaiyega|pijiye|pijiyega|piyo|piyein|peeye|peena|pina|खाइए|पीजिए|पियो|पिएं|पीना|karo|kariye|kijiye|kijiyega|karein|karna|करो|करिए|करिएगा|कीजिए|कीजिएगा|करें|करना|mat|मत|band|बंद|lijiye|लीजिए|rakhiye|rakho|रखिए|रखो|bachiye|bachein|बचें|बचिए|kudinga|kudikanum|kuraiyunga|kuraikanum|pannunga|vendam|குடிங்க|குறைங்க|வேண்டாம்|பண்ணுங்க";
const ADVICE = `(?:${ADVICE_TOPICS}) (?:[^ ]+ ){0,4}(?:${DO_IT})|(?:avoid|reduce|cut down|drink|quit|stop|don't|dont|do not|take|do|plenty|अवॉइड|अवॉयड) (?:[^ ]+ ){0,4}(?:${ADVICE_TOPICS})`;
/** The patient talking about themselves, or water taken with a tablet, or a leaflet. */
const NOT_ADVICE = "main|मैं|mai|maine|मैंने|mujhe|मुझे|i|i'm|my|naan|enakku|நான்|எனக்கு|karta|karti|करता|करती|करते|pita|pita hoon|peeta|पीता|पीते|used|medicine is|इस्तेमाल|(?:paani|water|पानी) (?:ke|के)? ?(?:saath|साथ|with)|with water|(?:pani|paani|पानी) (?:aa|aana|आ|आना)";

/** "Paanch din baad aana", "review after 7 days", "kal dikhana": a length or a day beside a word for coming back. */
const SPAN = "day|days|mth|mths|wk|wks|din|दिन|week|weeks|hafte|hafta|हफ्ते|हफ्ता|month|months|mahine|mahina|महीने|महीना|naal|நாள்|vaaram|வாரம்|maasam|மாதம்";
const RETURN = "aana|aaiye|aaiyega|aa jaana|aake|aakar|aajao|dikhana|dikhaana|dikhaiye|dikhaiyega|dikha|dikhao|milna|milte|miliye|milo|aao|aa|मिलो|आओ|check in|see you|आना|आइए|आइएगा|आकर|आके|आ जाना|दिखाना|दिखाइए|दिखाइएगा|दिखाएं|दिखा|मिलना|मिलते|मिलिए|review|follow - up|follow up|followup|फॉलोअप|फॉलो अप|रिव्यू|lao|laao|laana|leke aao|लाओ|लाना|come back|come after|come on|come with|visit|see me|r w|vaanga|vaarunga|varanum|vandhu|வாங்க|வாருங்க|வரவும்|வரணும்|paarkalam|பார்க்கலாம்";
const WHEN_BACK = `\\d+ (?:${SPAN}) (?:ke |के )?(?:baad|bad|later|after|me|mein|में|बाद|kazhichu|kalichu|கழிச்சு|கழித்து)|(?:after|in|within) \\d+ (?:${SPAN})|(?:r w|review|followup|follow up|follow - up) \\d+ ?(?:${SPAN}|d|w|m)|kal|कल|naalaikku|நாளைக்கு|tomorrow|parso|परसों|next week|next month|agle hafte|अगले हफ्ते|agle mahine|अगले महीने|adutha vaaram|அடுத்த வாரம்|on (?:monday|tuesday|wednesday|thursday|friday|saturday|sunday)|(?:monday|tuesday|wednesday|thursday|friday|saturday|sunday|somwar|mangalwar|budhwar|guruwar|shukrawar|shaniwar|itwar|सोमवार|मंगलवार|बुधवार|गुरुवार|शुक्रवार|शनिवार) (?:ko|को)`;
const ALONE = new RegExp(`(?:^|,|aur|और|then|ok) \\d+ (?:${SPAN}) (?:ke |के )?(?:baad|बाद|later|kazhichu|கழிச்சு)(?: [^ ,]+){0,4} $`, "u");
const PAST = "tha|thi|the|hua|hui|था|थी|थे|हुआ|हुई|aaya|aayi|आया|आई|se|से|since|phir se|start|started|shuru|शुरू|band|बंद|stop";
function comeBack(text: string, s: { start: number; end: number }, t: Token[]): { start: number; end: number } | null {
  const inside = t.filter((x) => x.start >= s.start && x.end <= s.end && /[\p{L}\p{N}-]/u.test(x.c));
  const words = ` ${inside.map((x) => x.c).join(" ")} `;
  const when = find(words, WHEN_BACK);
  if (!when) return null;
  // "Do hafte baad." on its own, or with a report, can only be the next visit.
  const all = t.filter((x) => x.start >= s.start && x.end <= s.end && /[\p{L}\p{N},]/u.test(x.c));
  const alone = ALONE.exec(` ${all.map((x) => x.c).join(" ")} `);
  const go = find(words, RETURN) ?? (alone && !find(words, NOT_ADVICE) && !find(words, PAST) ? when : null);
  if (!go) return null;
  const at = (i: number) => words.slice(0, i).split(" ").length - 2;
  const [a, b] = [at(when.index), at(go.index)];
  // The two belong together only when they stand close.
  if (Math.abs(a - b) > 9) return null;
  const first = inside[Math.max(0, Math.min(a, b))];
  const last = inside[Math.min(inside.length - 1, Math.max(a + when[0].split(" ").length - 1, b + go[0].split(" ").length - 1))];
  return { start: first.start, end: last.end };
}
/** Pieces between full stops, commas left in, so advice is judged by its own sentence. */
function sentences(text: string): { start: number; end: number }[] {
  const out: { start: number; end: number }[] = [];
  let start = 0;
  const cut = /[.?!।\n]+(?=\s|$)/g;
  for (let m = cut.exec(text); m; m = cut.exec(text)) {
    out.push({ start, end: m.index + m[0].length });
    start = m.index + m[0].length;
  }
  if (start < text.length) out.push({ start, end: text.length });
  return out;
}

/** The rest of the order after a name: up to eight words, or the end of the sentence. */
function clauseEnd(text: string, t: Token[], from: number): number {
  let end = from;
  let words = 0;
  for (const x of t) {
    if (x.start < from) continue;
    if (/^[.?!;\n]$/.test(x.c) || words >= 8 || /[\n]/.test(text.slice(end, x.start))) break;
    if (/[\p{L}\p{N}]/u.test(x.c)) {
      end = x.end;
      words++;
    }
  }
  return end;
}
