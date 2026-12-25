// An order can hold more than its normal dose: another dose for when something happens, or another strength at another time of day.
// Those parts are taken out here, before any field is read, so a condition never lands on the wrong dose
// and "750 night" never prints as another 500. The reader's own fields are not trusted for this. Only the words are.

import type { Evidence, Segment, Timing } from "./types";
import { places } from "./line";
import { LIMIT, parseDuration, parseTiming, STOPPING } from "./parse";
import { find, tokens, type Token } from "./text";

/** `brk` is what stands before the word: 1 a comma or a "but", 2 the end of a sentence or of what was said in one breath. */
export type Word = Token & { segmentId: string; brk: 0 | 1 | 2; pause?: boolean };

const isWord = (t: Token) => /[\p{L}\p{N}½¼¾]/u.test(t.c);
const said = (words: Word[]) => ` ${words.map((w) => w.c).join(" ")} `;

const LINK = "but|lekin|magar|otherwise|warna|varna|लेकिन|मगर|वरना|aana|ஆனா|ஆனால்";
const JOIN = `${LINK}|and|aur|or|ya|then|to|toh|phir|also|और|या|तो|फिर|please`;
/** What starts a condition. "On days 1 and 2" is a date and not one of these. */
const WHEN =
  "if|unless|when|whenever|in case(?: of)?|on (?:any |the |those )?days?(?= [^\\d ])|(?:on )?any day|agar|jab|jab bhi|jis din|yadi|अगर|जब|जिस दिन|यदि|" +
  "(?:[^ ]+ ){1,5}(?:aaye|aayi|aae|ho|ho jaye|ho jaaye|hua|hui|lage|lagey|rahe|badhe|badh jaye|gire|kiya|आए|हो|लगे|हुआ|बढ़े) (?:to|toh|तो)|(?:[^ ]+ )(?:irundha|irundhaa|irundhal|vandha|vandhaa|vandhal|aana|இருந்தா|இருந்தால்|வந்தா|வந்தால்|ஆனா)";
/** Take none of it, or not as much. */
const SKIP = `skip|omit|leave (?:it|that|this|them|out|off)|miss (?:it|that|the)|(?:bhi )?miss(?: kar(?:o|na|do|dena))?(?= $)|no (?:tablet|dose|insulin|injection)|(?:edukka|saapida|poda) (?:vendam|koodadhu)|${STOPPING}`;
/** Another amount, whatever it is. */
const OTHER = "half|0.5|aadhi|aadha|आधी|आधा|double|dugna|दुगना|extra|another|one more|1 more|ek aur|1 aur|1 extra|cut|cut down|reduce|lower|increase|raise|badha|badhao|badhakar|badha do|ghata|ghatao|ghata do|kam karo|kam kar do|repeat|बढ़ा|घटा|कम करो";
const VERB = "take|give|use|inject|have|make it|only|just|sirf|bas|lena|leni|lo|le|lijiye|dena|khana|khao|लेना|लेनी|लो|दें|देना|सिर्फ|बस|edunga|podunga|kudunga|mattum|எடுங்க|போடுங்க|கொடுங்க|மட்டும்";
const NUMBER = "\\d+(?:\\.\\d+)?";
/** A number that says how long, how often or when, and never how much. */
const NOT_HOW_MUCH = "days?|din|weeks?|hafte|hafta|months?|mahine|hours?|hrs?|ghante|ghanta|minutes?|min|times?|baar|pm|am|baje|o'clock|kg|kilos?|degrees?|दिन|हफ्ते|महीने|घंटे|बार|बजे|naal|vaaram|நாள்|வாரம்|மணி";
const HOW_MUCH = `(?:${VERB}) (?:(?!${NOT_HOW_MUCH})[^ ]+ ){0,2}?${NUMBER}(?! (?:${NOT_HOW_MUCH}) )|${NUMBER} (?:units? |tablets? |tabs? |goli |capsules? |ml |puffs? |drops? )?(?:only|extra|more|le lena|le lo|lena|leni|lo|lijiye|dena|kar lena|kar do|kar dena|लेना|ले लेना|लो|mattum|மட்டும்)`;
/** Nobody can mistake these for a word about something else, so they count in the next sentence too. */
const ABOUT_IT = `skip|leave it|(?:don't|dont|do not|not) (?:take|give|use|inject) (?:it|that|this|the)|(?:mat|nahi|na) (?:lena|leni|lo|lijiye|dena)|stop (?:it|that|this|and|the (?:tablet|medicine|insulin|injection))|(?:${OTHER.replace("0.5|", "")})|${HOW_MUCH}`;

/** The words after a medicine's name that can be about it: up to the next medicine, and at most the two breaths after it. */
export function wordsAfter(segments: Segment[], name: Evidence, others: Evidence[]): Word[] {
  const first = segments.findIndex((s) => s.id === name.segmentId);
  const out: Word[] = [];
  for (let i = first; i < segments.length && i <= first + 2; i++) {
    const seg = segments[i];
    if (seg.source === "photo") break;
    const stop = Math.min(...others.filter((o) => o.segmentId === seg.id && (i > first || o.start >= name.end)).map((o) => o.start), Infinity);
    let brk: 0 | 1 | 2 = i === first ? 0 : 2;
    let pause = i > first && !/[.?!।]\s*$/.test(segments[i - 1].text);
    let end = i === first ? name.end : 0;
    for (const t of tokens(seg.text)) {
      if (i === first && t.start < name.end) continue;
      if (t.start >= stop) break;
      if (/\n/.test(seg.text.slice(end, t.start))) brk = 2;
      end = t.end;
      if (!isWord(t)) {
        if (/^[.?!।]+$/.test(t.c)) brk = 2;
        else if (/^[,;:]$/.test(t.c)) brk = brk || 1;
        continue;
      }
      // "2) Tab Lanol" begins the next line of a numbered list.
      if (t.n !== undefined && /^\)\s/.test(seg.text.slice(t.end, t.end + 2)) && /(?:^|\s)$/.test(seg.text.slice(0, t.start))) return cutBack(out);
      out.push({ ...t, segmentId: seg.id, brk: brk || (find(` ${t.c} `, LINK) && out.length ? 1 : 0), ...(pause ? { pause } : {}) });
      brk = 0;
      pause = false;
    }
    // "Raat ko Atorva": what leads up to the next name belongs to that name.
    if (stop < Infinity) return cutBack(out);
  }
  return out;
}
/** Drops the last few words when they stand after a comma, because they lead up to the next medicine. */
function cutBack(words: Word[]): Word[] {
  const at = words.findLastIndex((w) => w.brk > 0);
  return at > 0 && words.length - at <= 4 && !find(said(words.slice(at)), `${WHEN}|${SKIP}|${OTHER}`) ? words.slice(0, at) : words;
}

type Clause = { from: number; to: number; sentence: number };
function clausesOf(words: Word[]): Clause[] {
  const out: Clause[] = [];
  let sentence = 0;
  words.forEach((w, i) => {
    if (w.brk === 2 && i > 0) sentence++;
    if (i === 0 || w.brk > 0) out.push({ from: i, to: i, sentence });
    else out[out.length - 1].to = i;
  });
  return out;
}
const lengthOnly = (text: string) => !!parseDuration(text).value && !find(text, `${WHEN}|${SKIP}|${VERB}`) && text.trim().split(" ").length <= 4;

/**
 * The parts of an order that say what to do when something happens, as [first word, last word].
 * "20 units at bed time, but if sugar is under 100 take only 14", "one daily, leave it on any day the pulse is below 60",
 * "two at night, one in the morning if still nausea". The normal dose before them stays.
 * A condition on the only dose there is, as in "one tablet if fever", is not one of these.
 */
export function exceptionsIn(words: Word[], before = ""): [number, number][] {
  const out: [number, number][] = [];
  const clauses = clausesOf(words);
  let main: Word[] = [];
  const sentenceEnd = (k: number) => {
    let last = k;
    while (clauses[last + 1]?.sentence === clauses[k].sentence) last++;
    // "Cut to 5 if feet swell, one month": the length is the order's own.
    while (last > k && lengthOnly(said(words.slice(clauses[last].from, clauses[last].to + 1)))) last--;
    return last;
  };
  for (let k = 0; k < clauses.length; k++) {
    const c = clauses[k];
    const mine = words.slice(c.from, c.to + 1);
    const lead = places(mine, `(?<=^ )(?:(?:${JOIN}) ?)+`)[0];
    const from = lead && lead[0] === 0 ? lead[1] + 1 : 0;
    const marker = places(mine, WHEN)[0];
    if (c.sentence > 0 && !(marker && marker[0] <= from)) {
      // Only a sentence that opens with the condition goes on about the same medicine.
      if (clauses[k - 1]?.sentence !== c.sentence) break;
      continue;
    }
    if (!marker) {
      main = [...main, ...mine];
      continue;
    }
    const normal = `${before} ${said(main).trim()} `.replace(/ {2,}/g, " ");
    const timing = parseTiming(normal).value;
    const timed = !!timing && timing.kind !== "asNeeded";
    const dosed = main.some((w) => w.n !== undefined) || timed;
    const pre = said(mine.slice(from, marker[0]));
    const alone = !pre.trim();
    let hit = false;
    let last = k;
    if (!alone) {
      const less = find(pre, `(?<=^ )(?:(?:${VERB}) )*(?:${SKIP}|${OTHER})`);
      const other = find(pre, `(?<=^ )(?:(?:${VERB}) )+(?:[^ ]+ )?${NUMBER}`);
      // "Then 75 twice a day if tolerated" is the next step of the course.
      const step = lead && lead[0] === 0 && find(said(mine.slice(0, from)), "then|phir|fir|फिर");
      hit = !(step && !less) && ((!!less && dosed && (timed || !find(pre, "(?<=^ )(?:half|0.5|aadhi|aadha)"))) || (!!other && timed) || (timed && !!parseTiming(pre).value));
      // "Skip it if the pulse is low, and call me" goes on, and "7 days" after it does not.
      if (hit) while (clauses[last + 1]?.sentence === c.sentence && !lengthOnly(said(words.slice(clauses[last + 1].from, clauses[last + 1].to + 1))) && !find(said(words.slice(clauses[last + 1].from, clauses[last + 1].to + 1)), LIMIT)) last++;
    } else {
      last = sentenceEnd(k);
      let post = said(words.slice(c.from + marker[1] + 1, clauses[last].to + 1));
      const acts = (text: string) => find(text, c.sentence > 0 ? ABOUT_IT : `${SKIP}|${OTHER}|${HOW_MUCH}`);
      // The speaker stopped for breath in the middle: "but if sugar is under 100" ... "take only 14".
      const next = clauses[last + 1];
      if (!acts(post) && next && words[next.from].pause && find(said(words.slice(next.from, next.to + 1)), `(?<=^ )(?:(?:${JOIN}|${VERB}) )*(?:${SKIP}|${OTHER}|${NUMBER})`)) {
        last++;
        post = said(words.slice(c.from + marker[1] + 1, clauses[last].to + 1));
      }
      const act = acts(post);
      hit = !!act && (timed || (dosed && !!find(post, `${SKIP}|cut|reduce|double|extra|half|0.5`)));
    }
    if (!hit) {
      main = [...main, ...mine];
      continue;
    }
    out.push([c.from, clauses[last].to]);
    k = last;
  }
  return out;
}

const SLOTS = ["morning", "noon", "evening", "night"] as const;
type Daily = Extract<Timing, { kind: "daily" }>;
/** One strength at one time of day, and the words that say when. */
export type Piece = { from: number; to: number; strength: number; time: [number, number] };

/**
 * "500 morning, 750 night" and "subah 20, shaam ko 10": two strengths of one medicine, each at its own time.
 * `listed` says whether the medicine is sold in that strength. A count of tablets never passes for one.
 */
export function strengthsByTime(words: Word[], listed: (words: Word[]) => boolean): Piece[] | null {
  const until = words.findIndex((w, i) => i > 0 && w.brk === 2);
  const mine = until < 0 ? words : words.slice(0, until);
  const at = mine.flatMap((w, i) => (w.n !== undefined && w.n >= 0.01 && !find(` ${mine[i + 1]?.c ?? ""} `, `${NOT_HOW_MUCH}|units?|iu|tab|tabs|tablets?|goli|caps?|capsules?|ml|puffs?|drops?`) && listed(mine.slice(i, i + 2)) ? [i] : []));
  if (at.length < 2 || new Set(at.map((i) => mine[i].n)).size < at.length) return null;
  const daily = (a: number, b: number): Daily | null => {
    const t = a <= b ? parseTiming(said(mine.slice(a, b + 1))).value : null;
    return t?.kind === "daily" ? t : null;
  };
  const same = (x: Daily, y: Daily | null) => !!y && SLOTS.every((s) => !x[s] === !y[s]);
  // The shortest run of words after `a` that names a time of day.
  const time = (a: number, most: number): [number, number] | null => {
    for (let b = a; b <= most && b < a + 8; b++) {
      const t = daily(a, b);
      if (!t) continue;
      while (b < most && !mine[b + 1].brk && same(t, daily(a, b + 1)) && find(` ${mine[b + 1].c} `, "time|ko|mein|me|breakfast|lunch|dinner|food|khane|ke|baad|pehle|se|को|में|के|बाद|पहले")) b++;
      return [a, b];
    }
    return null;
  };
  const pieces: Piece[] = [];
  const slotFirst = !!time(0, at[0] - 1);
  for (const [k, i] of at.entries()) {
    const end = (at[k + 1] ?? mine.length) - 1;
    const when = slotFirst ? time(k ? at[k - 1] + 1 : 0, i - 1) : time(i + 1, end);
    if (!when) return null;
    pieces.push({ from: Math.min(i, when[0]), to: slotFirst ? i : k < at.length - 1 ? end : when[1], strength: i, time: when });
  }
  const slots = pieces.map((p) => daily(...p.time)!);
  return slots.every((x, i) => slots.every((y, j) => i === j || SLOTS.every((s) => !x[s] || !y[s]))) ? pieces : null;
}

/** Words as places in the text, one stretch for each segment. */
export function spanOf(words: Word[]): Evidence[] {
  const out: Evidence[] = [];
  for (const w of words) {
    const last = out.at(-1);
    if (last?.segmentId === w.segmentId) last.end = w.end;
    else out.push({ segmentId: w.segmentId, start: w.start, end: w.end });
  }
  return out;
}
