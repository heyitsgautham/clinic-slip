// A separate look through every word, without the model. Anything that sounds like an order, a number,
// an allergy or a stop, and reached neither the pad nor the tray, comes back from here.

import type { Evidence, Segment, TrayItem } from "./types";
import { ALLERGY_WORDS, FORM_WORDS, numbersIn, parseDuration, parseFood, parseStrength, STOP_WORDS, type SaidNumber } from "./parse";
import { commonList, couldBeMedicine, fits, matchMedicine, type MedicineList, type Product } from "./medicines";
import { pin, places } from "./line";
import { conceptsIn, saidNo } from "./concepts";
import { alike, find, isIndic, key, locate, plain, sound, tokens, type Token, speakerAt } from "./text";
import { otherListeners } from "./compare";

export type Mention = { name: string; key: string; ingredients: string[]; start: number; end: number; sure: boolean };

/** Brand and generic names that are also ordinary words. They count only beside a strength or a form. */
const ORDINARY = "pan|mox|sumo|happi|alex|remo|act|o2|met|atm|ccm|cital|revital|pause|serta|concor|digene|candid|zita|oxygen|glucose|alcohol|water|iron|zinc|calcium|protein|insulin|normal saline|dextrose|soap|condoms|blood|platelets|charcoal|tar|sulphur|sulfur|a to z|evion|trika|alfoo|toba|deriva|xarelto|flur|looz|lobate|raciper|crestor|sugar|bed|aten|onabet|volini|elocon|enam|volix|warf|zoxan|remo|avil|oxra|perinorm|beta|probiotic";

/** Three letters that can only be a medicine. */
const SHORT_NAMES = "ors|pcm|hcq|mtx";
const ordinaryWords = new Set(ORDINARY.split("|").map((w) => plain(w).trim()));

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

const NEVER_A_NAME = "din|dino|day|days|naal|mahina|mahine|month|months|hafta|hafte|week|weeks|baar|times|than|then|them|from|till|until|max|and|aur|phir|after|before|only|roz|daily";
function scan(text: string, list: MedicineList): Mention[] {
  const t = tokens(text);
  const said = numbersIn(text);
  const word = (i: number) => ` ${t[i]?.c ?? ""} `;
  /** The words from i to i+n, with what stands beside them. */
  const look = (i: number, n: number) => {
    const last = t[i + n - 1];
    if (!last) return null;
    const words = text.slice(t[i].start, last.end);
    // "Telma 80" is a name and a strength. "Mixtard thirty seventy" is all name.
    if (last.n !== undefined && n > 1 && last.n > 40 && !commonList.exact(t.slice(i, i + n).map((x) => x.c).join(" ")).length) return null;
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
      const known = commonList.exact(at.words).length ? commonList.exact(at.words) : commonList.exact(t.slice(i, i + n).map((x) => x.c).join(" "));
      const products = known.length ? known : at.strength || at.nearForm ? list.exact(at.words) : [];
      if (!products.length) continue;
      const ordinary = ordinaryWords.has(t.slice(i, i + n).map((x) => x.c).join(" ")) || (key(at.words).length <= 3 && !find(` ${key(at.words)} `, SHORT_NAMES));
      const rare = !products.some((p) => p.common);
      // "Das din do" is ten days, though the full list has a brand called Din.
      if (n === 1 && rare && find(word(i), NEVER_A_NAME)) continue;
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
      if (!top.length || key(at.words).length < 4 || (n === 1 && find(word(i), NEVER_A_NAME))) continue;
      const fit = at.fitsHere(top);
      if (m.status === "ok" ? fit || alike(sound(at.words), sound(top[0].name)) >= 0.93 : fit)
        take(i, n, { name: at.words, key: key(top[0].name), ingredients: top[0].ingredients, start: at.start, end: at.end, sure: m.status === "ok" });
    }
  return out.sort((a, b) => a.start - b.start);
}

const HEARD = { condition: "Health condition", symptom: "Complaint", test: "Test", sign: "Finding" } as const;
/** Talk about somebody else, or about other times. */
const ASIDE = "padosan|neighbour|neighbor|friend|dost|building|mohalle|colony";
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
  /** Where the facts on the pad were said, and what the tray holds. */
  read: Evidence[];
  /** Something on the pad is already carried on from before. */
  repeated: boolean;
  /** Where a stop on the pad, or one it asks about, was said. */
  stops: Evidence[];
  /** Exactly where each part of each medicine was said, without the rest of a long quote. */
  parts: Evidence[];
  /** The numbers the medicines on the pad show, such as "times 3" or "days 5", so a repeat isn't raised. */
  numbers: Set<string>;
  /** Medicines that have a line or a tray item, by name and by ingredients. */
  names: Set<string>;
  ingredients: string[][];
  /** Facts that name a medicine, such as "Dolo allergy" or "Takes Telma 40". */
  told: { at: Evidence; key: string }[];
  /** Every word the pad shows or was read from, to tell whether a complaint or a test is anywhere on it. */
  words: string;
};

const SAID_AGAIN: Record<string, number> = { od: 1, hs: 1, bd: 2, bid: 2, tds: 3, tid: 3, qid: 4 };

export function findOrphans(segments: Segment[], done: Accounted, list: MedicineList = commonList): TrayItem[] {
  const out: TrayItem[] = [];
  // "Paracetamol" is the Dolo on the pad. "Crocin" is another brand, and somebody may have ordered it too.
  const generic = (m: Mention) => key(m.name) === m.ingredients.map((x) => key(x)).join("");
  // "Pan not 40" can sound like Pantop 40, and it is the Pan on the pad.
  const same = (m: Mention) => done.ingredients.some((i) => i.length === m.ingredients.length && i.every((x) => m.ingredients.includes(x)));
  // "Septran nahi" is about the Septran DS on the pad.
  const shorter = (m: Mention) => m.key.length > 3 && [...done.names].some((n) => n.length > 3 && (n.startsWith(m.key) || m.key.startsWith(n)));
  const known = (m: Mention) => done.names.has(m.key) || (shorter(m) && same(m)) || (!m.sure && m.name.includes(" ") && done.names.has(key(m.name.split(/\s+/)[0]))) || (generic(m) && same(m));
  const raised = new Set<string>();
  for (const [at, seg] of segments.entries()) {
    const answered = (i: { start: number; end: number }) => {
      const mark = /[?？.!।\n]/.exec(seg.text.slice(i.end));
      if (!mark || !"?？".includes(mark[0])) return false;
      return done.allergies.some((e) => (e.segmentId === seg.id && e.start >= i.end) || e.segmentId === segments[at + 1]?.id);
    };
    const used = done.spans.filter((e) => e.segmentId === seg.id);
    const free = (x: { start: number; end: number }) => !used.some((e) => overlap(e, x));
    const t = tokens(seg.text);
    const add = (start: number, end: number, reason: string, important = true) => {
      if (out.some((o) => o.evidence[0].segmentId === seg.id && overlap(o.evidence[0], { start, end }))) return;
      out.push({ id: `t-${seg.id}-${start}`, text: seg.text.slice(start, end), reason, important, evidence: [{ segmentId: seg.id, start, end }] });
    };

    const mentions = mentionsIn(seg.text, list);
    for (const m of mentions) {
      // "No wait, not Norflox" is about the Norflox TZ that was just taken back.
      if (shorter(m) && find(` ${plain(seg.text.slice(0, m.start)).trim().split(" ").slice(-1)[0] ?? ""} `, "not|no|nahi|nahin|नहीं")) continue;
      if (known(m) || done.nameSpans.some((e) => e.segmentId === seg.id && overlap(e, m)) || done.told.some((f) => f.at.segmentId === seg.id && overlap(f.at, m) && (f.key === m.key || f.key === m.ingredients.join()))) continue;
      const end = clauseEnd(seg.text, t, m.end);
      const allergy = !!find(` ${tokens(seg.text.slice(m.start, end)).map((x) => x.c).join(" ")} `, ALLERGY_WORDS);
      // "Vitamin D 9." is a result, and nobody orders nine of it.
      if (!allergy && find(plain(seg.text.slice(m.start, m.end)), "vitamin d|vitamin d3|vitamin b12|b12|calcium|iron|ferritin|folate|uric acid") && /^\s*(?:level|levels)?\s*(?:is|was|:|=|-)?\s*\d+(?:\.\d+)?\s*(?:ng(?:\/ml)?)?\s*(?:[.,;\n]|$)/i.test(seg.text.slice(m.end))) {
        add(m.start, end, "Result heard, not on the page", false);
        continue;
      }
      add(m.start, end, allergy ? "Allergy or reaction heard, not on the pad" : m.sure ? "Medicine heard, not on the pad" : "May be a medicine, not on the pad");
    }
    const taken = [...done.parts, ...done.read].filter((e) => e.segmentId === seg.id);
    const loose: SaidNumber[] = numbersIn(seg.text).filter((n) => ["strength", "amount", "times", "days"].includes(n.kind) && !taken.some((e) => overlap(e, n)) && !done.numbers.has(`${n.kind} ${n.kind === "days" ? daysOf(n) : n.n}`));
    for (const n of loose) {
      if ((n.kind === "strength" && n.unit === "%") || (n.kind === "amount" && /(?:\bper|\/|\bby)\s*$/i.test(seg.text.slice(0, n.start)))) continue;
      if (n.kind !== "days") add(n.start, n.end, "Number heard, not used");
      // "Teen din se" is how long it has hurt. "Teen din baad" is a return date, and has its own reason below.
      else if (seg.source !== "photo" && !find(plain(seg.text.slice(n.end, n.end + 12)), `${AFTERWARDS}|nahi|nahin|no|sorry|नहीं|vendam|illa|வேண்டாம்|இல்ல`) && !find(plain(seg.text.slice(Math.max(0, n.start - 14), n.start)), RETURN_BEFORE)) add(n.start, n.end, "Length of time heard, not used", speakerAt(seg.text, n.start) !== "family" && !find(plain(seg.text.slice(n.end, n.end + 8)).split(" ").slice(0, 2).join(" ") + " ", SINCE) && !find(plain(seg.text.slice(Math.max(0, n.start - 14), n.start)), SINCE_BEFORE));
    }
    t.forEach((x, i) => {
      const w = ` ${x.c} `;
      // "Zorvexin 500 BD": a brand nobody knows, with a dose nobody read.
      // "On Telma 40 OD", and later "continue Telma 40 OD": the same rate beside a medicine on the page is that order said again.
      const again = x.c in SAID_AGAIN && done.numbers.has(`times ${SAID_AGAIN[x.c]}`) && mentions.some((m) => known(m) && m.end <= x.start && x.start - m.end <= 14);
      if (/^(?:od|bd|bid|tds|tid|qid|hs|sos)$/.test(x.c) && !again && ![...taken, ...done.nameSpans.filter((e) => e.segmentId === seg.id)].some((e) => overlap(e, x))) add(t[Math.max(0, i - 3)].start, x.end, "Dose heard, not used");
      // A stop inside a long quote for some other medicine is still a stop nobody used.
      const quoted = !free(x) && (!find(w, STOP_WORDS) || [...done.stops, ...done.read].some((e) => e.segmentId === seg.id && overlap(e, x)));
      if (quoted) return;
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
      const here = seg.text.slice(s.start, s.end);
      for (const { concept } of conceptsIn(here)) {
        if (raised.has(concept.id) || find(done.words, concept.words) || find(words, ASIDE)) continue;
        // "Call me if a fever comes back", and a scan nobody wants yet.
        if ((concept.kind === "symptom" && find(words, "if|agar|अगर|in case")) || (concept.kind === "test" && saidNo(here, find(words, concept.words)![0]))) continue;
        raised.add(concept.id);
        const hit = find(words, concept.words)!;
        const at = locate(here, hit[0].trim())[0] ?? { start: 0, end: here.trimEnd().length };
        const [text, start] = [here.trim(), s.start + at.start];
        if (!out.some((o) => o.evidence[0]?.segmentId === seg.id && overlap(o.evidence[0], { start, end: s.start + at.end })))
          out.push({ id: `t-${seg.id}-${start}-${concept.id}`, text: text.length > 140 ? here.slice(at.start, at.end) : text, reason: `${HEARD[concept.kind]} heard, not on the pad`, important: concept.kind === "test" || concept.kind === "condition", evidence: [{ segmentId: seg.id, start, end: s.start + at.end }] });
      }
      const back = done.review ? null : comeBack(seg.text, s, t);
      // "Repeat HbA1c in three months" is on the pad as a test.
      const again = back?.test && done.read.some((e) => e.segmentId === seg.id && overlap(e, back));
      if (back && !again && !done.times.some((e) => e.segmentId === seg.id && overlap(e, back))) add(back.start, back.end, "Return visit heard, not on the pad");
      const tip = find(words, ADVICE) && !find(words, NOT_ADVICE) ? t.find((x) => x.start >= s.start && x.end <= s.end && find(` ${x.c} `, ADVICE_TOPICS)) : undefined;
      // A fact taken from beside these words means somebody read them.
      if (tip && !done.read.some((e) => e.segmentId === seg.id && overlap(e, s) && overlap(e, { start: tip.start - 25, end: tip.end + 25 }))) {
        const near = t.filter((x) => x.start >= s.start && x.end <= s.end);
        const i = near.indexOf(tip);
        add(near[Math.max(0, i - 4)].start, near[Math.min(near.length - 1, i + 5)].end, "Advice heard, not on the pad");
      }
    }

    // "Khane ke baad" or "aadhi kar do" said on its own, a breath after the name.
    if (seg.source !== "photo") for (const s of sentences(seg.text)) {
      const here = seg.text.slice(s.start, s.end);
      const words = plain(here);
      if (/[?？]\s*$/.test(here) || find(words, NOT_ADVICE) || find(words, PAST_TALK)) continue;
      const food = pin(here, (w) => parseFood(w).value, (a, b) => a === b);
      const short = t.filter((x) => x.start >= s.start && x.end <= s.end && /[\p{L}\p{N}]/u.test(x.c)).length <= 7 || !!find(words, ORDERING);
      if (food && short && !conceptsIn(here).length && !taken.some((e) => overlap(e, { start: s.start + food.start, end: s.start + food.end })) && !used.some((e) => overlap(e, { start: s.start + food.start, end: s.start + food.end }))) add(s.start + food.start, s.start + food.end, "Food timing heard, not used");
      const keeps = done.repeated && find(words, "chalu|continue|chalne|jaari|चालू|चलने|thodarndhu|தொடருங்க");
      const spoken = t.filter((x) => x.start >= s.start && x.end <= s.end && /[\p{L}\p{N}]/u.test(x.c));
      const [x, y] = keeps ? [] : (places(spoken, NAMELESS)[0] ?? []);
      const at = x === undefined || y === undefined ? null : { start: spoken[x].start - s.start, end: spoken[y].end - s.start };
      if (at && ![...done.nameSpans, ...done.stops, ...done.read].some((e) => e.segmentId === seg.id && overlap(e, { start: s.start + at.start, end: s.start + at.end })) && !mentionsIn(here, list).some((m) => m.end > at.start - 25 && m.start < at.end)) add(s.start + at.start, s.start + at.end, "An order without a name, not on the pad");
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

const SINCE = "se|since|ago|pehle|old|से|पहले|munnadi|aa|ஆ|முன்னாடி|purana|purani|hue|ho gaye|ho gaya";
const SINCE_BEFORE = "since|past|last|for|about|pichhle|pichle|पिछले|almost|nearly|kareeb";
const RETURN_BEFORE = "after|in|within|review|r w|next";
const AFTERWARDS = "baad|bad|later|after|बाद|kazhichu|kalichu|கழிச்சு|கழித்து";
/** "2 weeks" as 14. */
export function daysOf(n: SaidNumber): number {
  const d = parseDuration(`${n.n} ${n.unit}`).value;
  return d && "days" in d ? d.days : n.n;
}

const PAST_TALK = "tha|thi|था|थी|थे|lete the|was|were|had|hota hai|hoti hai|होता है|होती है|leti hoon|leta hoon";
const ORDERING = "lena|leni|lo|lijiye|dena|dijiye|take|लेना|लेनी|लीजिए|दीजिए|podunga|saapidunga|போடுங்க|சாப்பிடுங்க";
const PILL = "dawa|dawai|dawaai|goli|goliyan|tablet|medicine|cream|syrup|injection|insulin|drops|दवा|दवाई|गोली|marundhu|marunthu|maathirai|மருந்து|மாத்திரை";
const NAMELESS = `(?:${PILL}) (?:[^ ]+ ){0,3}(?:(?:0\\.5|kam|double|half|badha|ghata|कम|बढ़ा|घटा|दुगनी|आधी) (?:kar do|kar dijiye|kar dena|karo|kar dete|do|dijiye|कर दो|कर दीजिए|कर देते|दो)|(?:chalu|चालू) (?:rakho|rakhiye|rakhna|rakhein|रखो|रखिए|रखना)|(?:chalne|चलने) (?:do|dijiye|dena|दो|2|दीजिए)|jaari (?:rakho|rakhiye)|continue (?:karo|kariye|kijiye|rakhiye|करो|कीजिए)|thodarndhu|தொடருங்க)|(?:adhu|adha|adhe|atha|woh|wahi|yeh|that|it|அது|அதை|वो|वह|यह) (?:[^ ]+ ){0,2}(?:continue (?:pannunga|karo|kariye|kijiye|பண்ணுங்க)|(?:chalu|चालू) (?:rakho|rakhiye|रखो|रखिए)|(?:chalne|चलने) (?:do|dijiye|दीजिए)|continue)`;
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
const RETURN = "aana|aaiye|aaiyega|aa jaana|aake|aakar|aajao|dikhana|dikhaana|dikhaiye|dikhaiyega|dikha|dikhao|milna|milte|miliye|phone karna|phone kar dena|phone kijiye|call me|milo|aao|aa|मिलो|आओ|check in|see you|आना|आइए|आइएगा|आकर|आके|आ जाना|दिखाना|दिखाइए|दिखाइएगा|दिखाएं|दिखा|मिलना|मिलते|मिलिए|review|follow - up|follow up|followup|फॉलोअप|फॉलो अप|रिव्यू|lao|laao|laana|leke aao|लाओ|लाना|come back|come after|come on|come with|visit|see me|r w|vaanga|vaarunga|varanum|vandhu|வாங்க|வாருங்க|வரவும்|வரணும்|paarkalam|பார்க்கலாம்";
const TEST_AGAIN = "repeat|recheck|check again|test again|phir se test|dobara test";
const MONTH = "january|february|march|april|may|june|july|august|september|october|november|december|jan|feb|mar|apr|jun|jul|aug|sep|sept|oct|nov|dec|जनवरी|फरवरी|मार्च|अप्रैल|मई|जून|जुलाई|अगस्त|सितंबर|अक्टूबर|नवंबर|दिसंबर";
const WHEN_BACK = `(?:hafte|hafta|mahine|mahina|हफ्ते|महीने|vaaram|maasam|வாரம்|மாசம்|மாதம்) (?:ke |के )?(?:baad|बाद|kazhichu|kalichu|கழிச்சு|கழித்து)|(?:r / v|rv|r / w|f / u|review) \\d+ / (?:7|52|12)|\\d+ (?:th |st |nd |rd )?(?:of |on )?(?:${MONTH})|(?:${MONTH}) \\d+|\\d+ (?:${SPAN}) (?:ke |के )?(?:baad|bad|later|after|me|mein|में|बाद|kazhichu|kalichu|கழிச்சு|கழித்து)|(?:after|in|within) (?:\\d+|a|an|one) (?:${SPAN})|(?:r w|review|followup|follow up|follow - up) \\d+ ?(?:${SPAN}|d|w|m)|kal|कल|naalaikku|நாளைக்கு|tomorrow|parso|परसों|next week|next month|agle hafte|अगले हफ्ते|agle mahine|अगले महीने|adutha vaaram|அடுத்த வாரம்|on (?:monday|tuesday|wednesday|thursday|friday|saturday|sunday)|(?:monday|tuesday|wednesday|thursday|friday|saturday|sunday|somwar|mangalwar|budhwar|guruwar|shukrawar|shaniwar|itwar|सोमवार|मंगलवार|बुधवार|गुरुवार|शुक्रवार|शनिवार) (?:ko|को)`;
const ALONE = new RegExp(`(?:^|,|aur|और|then|ok) \\d+ (?:${SPAN}) (?:ke |के )?(?:baad|बाद|later|kazhichu|கழிச்சு)(?: [^ ,]+){0,4} $`, "u");
/** "Weight kam karna hai", "namak kam": a word about how to live, and not about a medicine. */
export const isAdvice = (text: string): boolean => { const w = plain(text); return !!find(w, `${ADVICE}|(?:weight|wazan|vajan|wajan|वजन|वज़न) (?:kam|reduce|lose|ghata|कम|घटा)|(?:reduce|lose) (?:your )?weight`) && !find(w, NOT_ADVICE); };
const PAST = "tha|thi|the|hua|hui|था|थी|थे|हुआ|हुई|aaya|aayi|आया|आई|se|से|since|phir se|start|started|shuru|शुरू|band|बंद|stop";
function comeBack(text: string, s: { start: number; end: number }, t: Token[]): { start: number; end: number; test: boolean } | null {
  const inside = t.filter((x) => x.start >= s.start && x.end <= s.end && /[\p{L}\p{N}-]/u.test(x.c));
  const words = ` ${inside.map((x) => x.c).join(" ")} `;
  const when = find(words, WHEN_BACK);
  if (!when) return null;
  // "Do hafte baad." on its own, or with a report, can only be the next visit.
  const all = t.filter((x) => x.start >= s.start && x.end <= s.end && /[\p{L}\p{N},]/u.test(x.c));
  const alone = ALONE.exec(` ${all.map((x) => x.c).join(" ")} `);
  const visit = find(words, RETURN);
  const test = visit ? null : find(words, TEST_AGAIN);
  const go = visit ?? test ?? (alone && !find(words, NOT_ADVICE) && !find(words, PAST) ? when : null);
  if (!go) return null;
  const at = (i: number) => words.slice(0, i).split(" ").length - 2;
  const [a, b] = [at(when.index), at(go.index)];
  // The two belong together only when they stand close.
  if (Math.abs(a - b) > 9) return null;
  const first = inside[Math.max(0, Math.min(a, b))];
  const last = inside[Math.min(inside.length - 1, Math.max(a + when[0].split(" ").length - 1, b + go[0].split(" ").length - 1))];
  return { start: first.start, end: last.end, test: !!test };
}
/** Pieces between full stops, commas left in, so advice is judged by its own sentence. */
function sentences(text: string): { start: number; end: number }[] {
  const out: { start: number; end: number }[] = [];
  let start = 0;
  const cut = /[.?!।]+(?=\s|$)|\n+/g;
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
