// A separate look through every word, without the model. Anything that sounds like an order, a number,
// an allergy or a stop, and reached neither the pad nor the tray, comes back from here.

import type { Evidence, Segment, TrayItem } from "./types";
import { ALLERGY_WORDS, FORM_WORDS, numbersIn, parseStrength, STOP_WORDS, type SaidNumber } from "./parse";
import { commonList, fits, matchMedicine, type MedicineList, type Product } from "./medicines";
import { find, isIndic, key, tokens, type Token } from "./text";
import { otherListeners } from "./compare";

export type Mention = { name: string; key: string; ingredients: string[]; start: number; end: number; sure: boolean };

/** Brand and generic names that are also ordinary words. They count only beside a strength or a form. */
const ORDINARY = "pan|mox|sumo|happi|alex|remo|act|o2|met|atm|ccm|cital|revital|pause|serta|concor|digene|candid|zita|oxygen|glucose|alcohol|water|iron|zinc|calcium|protein|insulin|normal saline|dextrose|soap|condoms|blood|platelets|charcoal|tar|sulphur|sulfur|a to z|evion|trika|alfoo|toba|deriva|xarelto|flur|looz|lobate|raciper|crestor|sugar|bed|aten|onabet|volini|elocon|enam|volix|warf|zoxan|remo|avil|oxra|perinorm";

/** Medicine names in the text, longest first, from the common set and the essential list. */
export function mentionsIn(text: string, list: MedicineList = commonList): Mention[] {
  const t = tokens(text);
  const out: Mention[] = [];
  const said = numbersIn(text);
  const nextNumber = (i: number) => {
    const tok = t[i];
    return tok?.n === undefined ? undefined : said.find((s) => s.start === tok.start);
  };
  for (let i = 0; i < t.length; i++) {
    if (t[i].n !== undefined || !/[\p{L}]/u.test(t[i].c)) continue;
    let hit: Mention | null = null;
    for (let n = 4; n >= 1 && !hit; n--) {
      const last = t[i + n - 1];
      if (!last || (last.n !== undefined && n > 1 && last.n > 40)) continue;
      const words = text.slice(t[i].start, last.end);
      if (/[.?!,;\n]/.test(words) || key(words).length < 2) continue;
      const number = nextNumber(i + n) ?? (find(` ${t[i + n]?.c ?? ""} `, FORM_WORDS) ? nextNumber(i + n + 1) : undefined);
      const strength = number && ["bare", "strength", "times"].includes(number.kind) ? parseStrength(`${number.n}${number.kind === "strength" ? number.unit : ""}`) : null;
      const nearForm = number?.kind === "amount" || !!find(` ${t[i + n]?.c ?? ""} `, FORM_WORDS) || (i > 0 && !!find(` ${t[i - 1].c} `, FORM_WORDS));
      const fitsHere = (p: Product[]) => !!strength && p.some((x) => x.strengths.some((s) => fits(s, strength) !== "no"));
      const products = isIndic(words) ? [] : commonList.exact(words).length ? commonList.exact(words) : strength || nearForm ? list.exact(words) : [];
      if (products.length) {
        const ordinary = !!find(` ${t.slice(i, i + n).map((x) => x.c).join(" ")} `, ORDINARY) || key(words).length <= 3;
        const rare = !products.some((p) => p.common);
        if ((ordinary || rare) && !fitsHere(products) && !(nearForm && !rare)) continue;
        hit = { name: words, key: key(words), ingredients: products[0].ingredients, start: t[i].start, end: last.end, sure: true };
      } else if (n <= 3 && (isIndic(words) || (strength && number!.n >= 2))) {
        // "tell me 40": sounds like a medicine and the number is one of its strengths.
        const m = matchMedicine(words, { strength });
        const top = m.status === "ok" ? m.products : m.why === "near" && m.choices?.length ? commonList.exact(m.choices[0].label) : [];
        if (top.length && (m.status === "ok" ? key(top[0].name).length > 2 && (!isIndic(words) || !!strength || nearForm || key(top[0].name).length > 4) : fitsHere(top) && key(words).length >= 4))
          hit = { name: words, key: key(top[0].name), ingredients: top[0].ingredients, start: t[i].start, end: last.end, sure: m.status === "ok" };
      }
      if (hit) i += n - 1;
    }
    if (hit) out.push(hit);
  }
  return out;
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
