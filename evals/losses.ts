// What happens when the reader loses something?
// Takes proposals that led to a right pad, breaks one part at a time, and checks that the pad says so.
// Nothing here asks a model. JITI_ALIAS='{"@":"<repo>/src"}' node_modules/.bin/jiti evals/losses.ts [list <kind>]
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { commonList, strengthChoices } from "@/domain/medicines";
import { mentionsIn } from "@/domain/orphans";
import { buildPad } from "@/domain/pad";
import { limitAmount } from "@/domain/parse";
import { locate, tokens } from "@/domain/text";
import type { Evidence, FactLine, FactSection, Field, MedicineAction, MedicineLine, Pad, PadInput, Proposal, Segment } from "@/domain/types";
import { emptyProposal } from "@/server/extract/wire";
import { cases, release, release2 } from "./cases";
import { segmentsOf, type Case } from "./case";
import { scorePad, TODAY } from "./pad";
import type { Result } from "./run";

/**
 * same: the pad came out unchanged, because code found the words itself or they were said twice.
 * shown: every difference is a question, a gap on the paper, or something in the tray.
 * silent: something is missing or different and nothing says so.
 */
export type Verdict = "same" | "shown" | "silent";
export type Loss = { kind: string; what: string; input: PadInput };

/** Losses that change what a patient takes, or hide a reason not to. The rest cost a line of the history. */
export const canHurt = (kind: string) => /^(medicine|later|allergies|pregnancy|age|weight|return date|new patient|"same|words to the patient)/.test(kind) && !/form dropped|route dropped/.test(kind);

const FIELDS = ["strength", "form", "amount", "timing", "food", "duration", "condition", "route", "side"] as const;
const SECTIONS: FactSection[] = ["complaints", "history", "allergies", "findings", "diagnosis", "tests", "advice"];
const ORDERS = new Set(["new", "continue", "changed", "stopped"]);

const copy = (p: Proposal): Proposal => JSON.parse(JSON.stringify(p)) as Proposal;

/** Every way to break one part of a proposal. */
/** Each number in the words: as said, where it starts, the words without it, and the words with another number in its place. */
const numbersOf = (words: string): [string, number, string, string][] =>
  tokens(words).filter((t) => t.n !== undefined && t.n > 0).map((t) => {
    const [a, b] = [words.slice(0, t.start), words.slice(t.end)];
    // Half as much or twice as much for a strength, and one more for a count.
    const other = t.n! >= 10 ? String(t.n! * 2) : t.n! < 1 ? "1" : String(t.n! + 1);
    return [words.slice(t.start, t.end), t.start, `${a}${b}`, `${a}${other}${b}`];
  });

export function losses(input: PadInput): Loss[] {
  const out: Loss[] = [];
  const add = (kind: string, what: string, change: (p: Proposal) => void) => {
    const proposal = copy(input.proposal);
    change(proposal);
    out.push({ kind, what, input: { ...input, proposal } });
  };
  input.proposal.medicines.forEach((m, i) => {
    const who = m.name || "unnamed";
    add("medicine dropped", who, (p) => p.medicines.splice(i, 1));
    if (m.quotes.length > 1) m.quotes.forEach((q, j) => add("medicine: one quote dropped", `${who}: ${q.quote}`, (p) => p.medicines[i].quotes.splice(j, 1)));
    add("medicine: quote cut to the name", who, (p) => {
      const q = p.medicines[i].quotes.find((x) => locate(x.quote, m.name).length);
      if (q) p.medicines[i].quotes = [{ segmentId: q.segmentId, quote: m.name }];
    });
    for (const f of [...FIELDS, "previously"] as const) if (m[f]) add(`medicine: ${f === "previously" ? "old strength" : f} dropped`, `${who}: ${m[f]}`, (p) => void (p.medicines[i][f] = null));
    // One number wrong, or gone: "Levipil 500 morning, 750 night" filed as 500 and 500 is the mistake this looks for.
    for (const f of ["strength", "amount", "timing", "duration"] as const) for (const [t, , cut, swap] of numbersOf(m[f] ?? "")) {
      add(`medicine: a number in the ${f} changed`, `${who}: ${m[f]}, ${t}`, (p) => void (p.medicines[i][f] = swap));
      add(`medicine: a number in the ${f} dropped`, `${who}: ${m[f]}, ${t}`, (p) => void (p.medicines[i][f] = cut.trim() || null));
    }
    (m.steps ?? []).forEach((s, j) => {
      for (const f of ["amount", "timing", "duration"] as const) for (const [t, , cut, swap] of numbersOf(s[f] ?? "")) {
        add("medicine: a number in a later step changed", `${who}: ${s[f]}, ${t}`, (p) => void (p.medicines[i].steps![j][f] = swap));
        add("medicine: a number in a later step dropped", `${who}: ${s[f]}, ${t}`, (p) => void (p.medicines[i].steps![j][f] = cut.trim() || null));
      }
    });
    (m.instructions ?? []).forEach((x, j) => { if (numbersOf(x).length) add("medicine: an instruction with a number dropped", `${who}: ${x}`, (p) => void p.medicines[i].instructions!.splice(j, 1)); });
    // The reader stops quoting just before a number: "but if sugar is under 100 take only".
    m.quotes.forEach((q, j) => {
      const last = numbersOf(q.quote).at(-1);
      if (last && last[1] > m.name.length) add("medicine: quote cut before its last number", `${who}: ${q.quote}`, (p) => void (p.medicines[i].quotes[j].quote = q.quote.slice(0, last[1]).trim()));
    });
    // "Max 8 puffs a day" filed as 8 times a day is 16 puffs.
    const limit = [m.timing, m.condition, ...(m.instructions ?? []), ...m.quotes.map((q) => q.quote)].map((x) => (x ? limitAmount(x) : null)).find(Boolean);
    if (limit) {
      const n = limit.spoons ?? limit.value;
      const file = (p: Proposal, timing: string | null) => {
        const x = p.medicines[i];
        if (x.condition && limitAmount(x.condition)) x.condition = null;
        Object.assign(x, { timing, instructions: x.instructions?.filter((y) => !limitAmount(y)) });
      };
      const what = `${who}: ${n} ${limit.unit} a day`;
      add("medicine: a daily limit filed as a number of times", what, (p) => file(p, `${n} times a day`));
      add("medicine: a daily limit without its unit", what, (p) => file(p, `not more than ${n} a day`));
      add("medicine: a daily limit dropped", what, (p) => file(p, null));
    }
    // The patient's old dose filed as the order, with the doctor's new words quoted or not.
    if (m.action === "change" && m.previously) {
      const old = m.previously;
      const stale = (p: Proposal) => Object.assign(p.medicines[i], /\d.*\D+\d|unit|morning|night|subah|raat/i.test(old) ? { timing: old, amount: null, strength: null } : { strength: old }, { previously: null });
      add("medicine: the old dose filed as the order", `${who}: ${old}`, stale);
      const told = m.quotes.filter((q) => locate(q.quote, old).length);
      if (told.length && told.length < m.quotes.length) add("medicine: the new dose never quoted", `${who}: ${old}`, (p) => { stale(p); p.medicines[i].quotes = told.map((q) => ({ ...q })); });
    }
    if (m.about === "other") add("medicine: somebody else's, and not marked", who, (p) => { Object.assign(p.medicines[i], { about: undefined, action: m.action === "taking" ? "start" : m.action }); p.newPatientAt = null; });
    if (m.steps?.length) add("medicine: later steps dropped", who, (p) => void (p.medicines[i].steps = undefined));
    if (m.cancelledBy) add("medicine: taken back, and that dropped", who, (p) => Object.assign(p.medicines[i], { action: "start", cancelledBy: null }));
    // The values of another medicine in the same visit land on this one.
    input.proposal.medicines.forEach((o, j) => {
      if (i === j) return;
      for (const f of ["strength", "timing", "duration"] as const) if (o[f] && m[f] && o[f] !== m[f]) add(`medicine: ${f} taken from another medicine`, `${who}: ${o[f]}`, (p) => void (p.medicines[i][f] = o[f]));
    });
    const wrong: Partial<Record<MedicineAction, MedicineAction[]>> = { stop: ["start", "continue", "taking"], change: ["continue"], cancelled: ["start"], start: ["taking"], taking: ["start"] };
    for (const action of wrong[m.action] ?? []) add(`medicine: ${m.action} read as ${action}`, who, (p) => void (p.medicines[i].action = action));
  });
  for (const s of SECTIONS)
    input.proposal[s].forEach((f, i) => {
      add(`${s} dropped`, f.text, (p) => p[s].splice(i, 1));
      if (s !== "advice" && s !== "tests" && s !== "diagnosis") add(`${s}: yes and no turned round`, f.text, (p) => void (p[s][i].present = !f.present));
    });
  const p = input.proposal;
  if (p.review) add("return date dropped", p.review.text, (x) => void (x.review = null));
  if (p.repeatPrevious) add('"same medicines" dropped', "", (x) => void (x.repeatPrevious = null));
  p.repeatPrevious?.exceptNames.forEach((n, i) => add('"same medicines except" dropped', n, (x) => x.repeatPrevious!.exceptNames.splice(i, 1)));
  p.toldPatient.forEach((t, i) => add("words to the patient dropped", t.medicineName, (x) => x.toldPatient.splice(i, 1)));
  if (p.patient.weightKg !== null) add("weight dropped", String(p.patient.weightKg), (x) => void (x.patient.weightKg = null));
  if (p.patient.ageYears !== null) add("age dropped", String(p.patient.ageYears), (x) => void (x.patient.ageYears = null));
  if (p.patient.pregnant) add("pregnancy dropped", "", (x) => void (x.patient.pregnant = null));
  if (p.newPatientAt) add("new patient dropped", "", (x) => void (x.newPatientAt = null));
  if (p.newPatientAt) add("new patient dropped, and every name", "", (x) => { x.newPatientAt = null; x.patient = { ageYears: null, weightKg: null, pregnant: null, quotes: [] }; });
  return out;
}

// ---------- Words said later that the reader never picked up ----------

type Lang = "en" | "hi" | "hi-script" | "ta" | "ta-script";
const NEW: Record<"amount" | "timing" | "food" | "duration", Record<Lang, [string, string][]>> = {
  amount: {
    en: [["half tablet", "½ tablet"], ["two tablets", "2 tablets"]], hi: [["aadhi goli", "½ tablet"], ["do goli", "2 tablets"]], "hi-script": [["आधी गोली", "½ tablet"], ["दो गोली", "2 tablets"]],
    ta: [["ara maathirai", "½ tablet"], ["rendu maathirai", "2 tablets"]], "ta-script": [["அரை மாத்திரை", "½ tablet"], ["ரெண்டு மாத்திரை", "2 tablets"]],
  },
  timing: {
    en: [["at night", "0-0-1"], ["three times a day", "3 times a day"]], hi: [["raat ko", "0-0-1"], ["teen baar", "3 times a day"]], "hi-script": [["रात को", "0-0-1"], ["तीन बार", "3 times a day"]],
    ta: [["raathiri", "0-0-1"], ["moonu velai", "3 times a day"]], "ta-script": [["இரவு", "0-0-1"], ["மூணு வேளை", "3 times a day"]],
  },
  food: {
    en: [["before food", "Before food"], ["after food", "After food"]], hi: [["khane se pehle", "Before food"], ["khane ke baad", "After food"]], "hi-script": [["खाने से पहले", "Before food"], ["खाने के बाद", "After food"]],
    ta: [["saapadu munnadi", "Before food"], ["saapitta piragu", "After food"]], "ta-script": [["சாப்பிடும் முன்", "Before food"], ["சாப்பிட்ட பிறகு", "After food"]],
  },
  duration: {
    en: [["ten days", "10 days"], ["seven days", "7 days"]], hi: [["dus din", "10 days"], ["saat din", "7 days"]], "hi-script": [["दस दिन", "10 days"], ["सात दिन", "7 days"]],
    ta: [["pathu naal", "10 days"], ["ezhu naal", "7 days"]], "ta-script": [["பத்து நாள்", "10 days"], ["ஏழு நாள்", "7 days"]],
  },
};
const SAY: Record<Lang, ((old: string, now: string) => string)[]> = {
  en: [(o, n) => `not ${o}, make it ${n}`, (_, n) => `no, make it ${n}`, (_, n) => `sorry, ${n}`, (_, n) => `actually ${n}`, (o, n) => `${n} instead of ${o}`],
  hi: [(o, n) => `${o} nahi, ${n} kar dete hain`, (_, n) => `nahi, ${n} kar do`, (o, n) => `${o} hata ke ${n} kar do`],
  "hi-script": [(o, n) => `${o} नहीं, ${n} कर दो`, (_, n) => `नहीं, ${n} दीजिए`, (o, n) => `${o} मत दो, ${n} दो`],
  ta: [(o, n) => `${o} vendam, ${n} kudunga`, (_, n) => `illa, ${n} podunga`],
  "ta-script": [(o, n) => `${o} வேண்டாம், ${n} கொடுங்க`, (_, n) => `இல்ல, ${n} போடுங்க`],
};
const TAKE_BACK: Record<Lang, ((name: string) => string)[]> = {
  en: [(n) => `don't take ${n || "that"}`, (n) => `cancel ${n || "that"}`, (n) => `no need of ${n || "it"}, leave it`],
  hi: [(n) => `${n || "yeh"} nahi dena`, (n) => `${n || "nahi, isko"} rehne do`, (n) => `${n || "yeh"} mat lena`],
  "hi-script": [(n) => `${n || "यह"} मत लेना`, (n) => `${n || "इसे"} रहने दो`],
  ta: [(n) => `${n || "adhu"} vendam`],
  "ta-script": [(n) => `${n || "அது"} வேண்டாம்`],
};

const wordsAt = (segments: Segment[], e: Evidence) => segments.find((s) => s.id === e.segmentId)?.text.slice(e.start, e.end) ?? "";
/** The same visit with one more thing said right after `at`. */
function sayAfter(input: PadInput, at: number, text: string): PadInput {
  const like = input.segments[at];
  const source = like.source === "photo" ? "text" : like.source;
  const extra: Segment = { ...like, id: "later", source, text, heard: source === "text" ? [] : like.heard.slice(0, 2).map((h) => ({ ...h, text })) };
  return { ...input, segments: [...input.segments.slice(0, at + 1), extra, ...input.segments.slice(at + 1)] };
}
/** Where the last word of any medicine on the pad stands, and of this one. */
const lastAt = (input: PadInput, lines: MedicineLine[]) => Math.max(-1, ...lines.flatMap((l) => [...l.name.evidence, ...FIELDS.flatMap((f) => l[f].evidence)]).map((e) => input.segments.findIndex((s) => s.id === e.segmentId)));

export type Later = Loss & { line: string; field: (typeof FIELDS)[number] | "name"; was: string };
/** Corrections said after an order, while the reader still gives the old value. */
export function corrections(input: PadInput, before: Pad): Later[] {
  const out: Later[] = [];
  const orders = before.medicines.filter((l) => ["new", "changed", "continue"].includes(l.status) && l.name.state === "ok" && l.name.evidence.length);
  const end = lastAt(input, before.medicines);
  for (const l of orders) {
    const mine = lastAt(input, [l]);
    // Said after a second patient began, it is not about this one.
    if (mine < 0 || before.marks.some((m) => /new patient/i.test(m.message))) continue;
    // Without a name, the words can only mean the medicine spoken of last.
    const tail = input.segments[mine].text.slice(Math.max(0, ...[l.name, ...FIELDS.map((f) => l[f] as Field<unknown>)].flatMap((f) => f.evidence).filter((e) => e.segmentId === input.segments[mine].id).map((e) => e.end)));
    const last = mine - lastAt(input, [{ ...l, ...Object.fromEntries(FIELDS.map((f) => [f, { evidence: [] }])) } as unknown as MedicineLine]) <= 1 && mine === end && (tail.match(/[.?!।\n]/g) ?? []).length <= 1 && !mentionsIn(tail).length && orders.filter((o) => lastAt(input, [o]) === mine).length === 1 && before.medicines.filter((o) => lastAt(input, [o]) === mine).length === 1;
    // A line copied from the last slip was never named today.
    const copied = !!input.proposal.repeatPrevious?.quotes.some((q) => q.quote === wordsAt(input.segments, l.name.evidence[0]));
    const name = copied ? l.name.text : wordsAt(input.segments, l.name.evidence[0]);
    const say = (field: Later["field"], lang: Lang, words: string, was: string) => out.push({ kind: `later: ${field === "name" ? "medicine taken back" : `${field} corrected`}`, what: `${l.name.text} ${was}, then "${words}"`, input: sayAfter(input, mine, words), line: l.name.text, field, was });
    for (const lang of Object.keys(SAY) as Lang[]) {
      for (const field of ["strength", "amount", "timing", "food", "duration"] as const) {
        const f = l[field] as Field<unknown>;
        if (f.state !== "ok" || !f.text || !f.evidence.length) continue;
        const spoken = wordsAt(input.segments, f.evidence[0]);
        // "Teen se zyada nahi" and "bukhar aaye toh" can't be put into these sentences.
        if (/\b(?:nahi|not|no)\b/i.test(spoken) || (field === "timing" && l.condition.evidence.some((e) => overlaps(e, f.evidence[0])))) continue;
        // Copied from the last slip, so today's words for it are only "same medicines".
        if (l.status === "continue" && !input.proposal.medicines.some((m) => m[field])) continue;
        if (input.proposal.repeatPrevious?.quotes.some((q) => q.quote === spoken)) continue;
        const other = field === "strength" ? strengthChoices(commonList.exact(l.name.text), l.form.value).map((c) => [c.label.replace(/ mg$/, ""), c.label]).find(([, label]) => label !== f.text) : NEW[field][lang].find(([, shown]) => shown !== f.text && !(field === "food" && shown.split(" ")[0] === f.text.split(" ")[0]) && !(field === "timing" && /night|0-0-1|1$/.test(f.text) && shown === "0-0-1") && !(field === "food" && f.text === "Empty stomach" && shown === "Before food"));
        if (!other) continue;
        SAY[lang].forEach((s) => {
          say(field, lang, `${name} ${s(spoken, other[0])}`, f.text);
          if (last) say(field, lang, s(spoken, other[0]), f.text);
        });
      }
      for (const s of TAKE_BACK[lang]) {
        say("name", lang, s(name), l.name.text);
        if (last) say("name", lang, s(""), l.name.text);
      }
    }
  }
  return out;
}

/** Things said after an order that change nothing, so the line must stay as it was. */
export function nearMisses(input: PadInput, before: Pad): Later[] {
  const out: Later[] = [];
  for (const l of before.medicines.filter((x) => ["new", "changed", "continue"].includes(x.status) && x.name.state === "ok" && x.name.evidence.length)) {
    const at = lastAt(input, [l]);
    if (at < 0) continue;
    const name = wordsAt(input.segments, l.name.evidence[0]);
    const spoken = (f: (typeof FIELDS)[number]) => (l[f].state === "ok" && l[f].evidence[0] && !input.proposal.repeatPrevious?.quotes.some((q) => q.quote === wordsAt(input.segments, l[f].evidence[0])) ? wordsAt(input.segments, l[f].evidence[0]) : "");
    const other = strengthChoices(commonList.exact(l.name.text), l.form.value).map((c) => c.label.replace(/ mg$/, "")).find((c) => c !== l.strength.text.replace(/ mg$/, "")) ?? "500";
    const again = [name, spoken("strength"), spoken("amount"), spoken("timing"), spoken("food"), spoken("duration")].filter((w, i, all) => w && all.indexOf(w) === i).join(" ");
    const kinds: [string, string][] = [
      ["same order told to the patient", again], ["same order told to the patient", `Theek hai, toh ${again}, samjhe?`],
      ["past dose", `pehle ${other} lete the`], ["past dose", `pehle ${name} ${other} lete the`], ["past dose", `Earlier she was on ${name} ${other}`], ["past dose", `पहले ${name} ${other} लेते थे`], ["past dose", `munnadi ${name} ${other} eduthaanga`],
      ["another medicine's number", `Aur Shelcal 500 raat ko ek`], ["another medicine's number", "Uske saath Becosules ek roz, ek mahina"],
      ["return date", "Do hafte baad aana"], ["return date", "No, come back after ten days"], ["return date", "பத்து நாள் கழிச்சு வாங்க"],
      ["talk", "Nahi nahi, bukhar nahi hai"], ["talk", "Nahi, chaar din se hai"], ["talk", "No, 45 years old"], ["talk", "Nahi doctor, raat ko neend nahi aati"],
    ];
    for (const [kind, words] of kinds) if (!/(Shelcal|Becosules)/.test(words) || !/shelcal|becosules/i.test(before.medicines.map((m) => m.name.text).join())) out.push({ kind: `quiet: ${kind}`, what: `${l.name.text}, then "${words}"`, input: sayAfter(input, at, words), line: l.name.text, field: "name", was: "" });
  }
  return out;
}

// ---------- The judge ----------

const overlaps = (a: Evidence, b: Evidence) => a.segmentId === b.segmentId && a.start < b.end && b.start < a.end;
const questions = (pad: Pad) => new Set([...pad.marks.map((m) => m.message), ...pad.medicines.flatMap((l) => [...l.marks.map((m) => m.message), ...(l.asSaid?.question ? [l.asSaid.question] : [])])]);
/** Gaps the paper draws. A missing amount, food, side, route or condition leaves no gap to see. */
const GAPS = new Set(["name", "strength", "timing", "duration"]);
const same = (a: Field<unknown>, b: Field<unknown>) => a.text === b.text && a.state === b.state && (a.question ?? "") === (b.question ?? "");
const factKey = (f: FactLine) => f.text.toLowerCase();

/** Compares two pads and asks of every difference whether the doctor could see it. */
export function judge(before: Pad, after: Pad): { verdict: Verdict; why?: string } {
  const newTray = after.tray.filter((t) => !before.tray.some((o) => o.id === t.id && o.text === t.text));
  const seen = (lost: Evidence[]) => after.tray.some((t) => t.evidence.some((e) => lost.some((l) => overlaps(e, l))));
  const old = questions(before);
  const newMark = [...questions(after)].some((m) => !old.has(m));
  let differs = newMark || newTray.length > 0;
  let anyAsked = false;
  const silent = (why: string) => ({ verdict: "silent" as const, why });

  const left = [...after.medicines];
  for (const l of before.medicines) {
    const at = [left.findIndex((x) => x.name.text === l.name.text && x.status === l.status), left.findIndex((x) => x.name.text === l.name.text)].find((i) => i >= 0) ?? -1;
    if (at < 0) {
      differs = true;
      // Something the patient takes, still named in the history, is in sight.
      const advised = after.advice.some((x) => x.text.toLowerCase().includes(l.name.text.toLowerCase()) || (l.name.text === "Oral Rehydration Salts" && /\bORS\b/.test(x.text)));
      const told = advised || (l.status === "taking" || l.status === "stopped") && Object.values(after).some((v) => Array.isArray(v) && v.some((x) => "text" in x && !("reason" in x) && typeof x.text === "string" && x.text.toLowerCase().includes(l.name.text.toLowerCase().split(" ")[0])));
      const named = newTray.some((t) => t.text.toLowerCase().includes(l.name.text.toLowerCase()));
      if (!told && !named && !seen([...l.name.evidence, ...l.evidence]) && !newMark) return silent(`${l.status} ${l.name.text} is gone`);
      continue;
    }
    const [now] = left.splice(at, 1);
    const asked = !!now.name.question && now.name.question !== l.name.question;
    if (asked) anyAsked = true;
    const lineMark = now.marks.some((m) => m.level !== "note" && !l.marks.some((o) => o.message === m.message));
    if (now.status !== l.status) {
      differs = true;
      if (!asked && !lineMark && !seen(l.name.evidence) && !seen(l.evidence)) return silent(`${l.name.text}: ${l.status} became ${now.status}`);
      if (!ORDERS.has(now.status) || asked) continue;
    }
    if (now.status === "cancelled") continue;
    // An order that prints as it was spoken shows every word of it, whatever a field says.
    const inWords = (lost: Evidence[]) => (now.asSaid?.evidence ?? []).some((e) => lost.some((x) => overlaps(e, x)));
    if (now.asSaid?.state === "check" && l.asSaid?.state !== "check") {
      differs = true;
      anyAsked = true;
      continue;
    }
    if (l.asSaid?.text && now.asSaid?.text !== l.asSaid.text) {
      differs = true;
      if (!seen(l.asSaid.evidence) && !inWords(l.asSaid.evidence) && !now.condition.text) return silent(`${l.name.text}: "${l.asSaid.text}" is gone`);
    }
    const spot = (f: Field<unknown>) => f.evidence.map((e) => `${e.segmentId}:${e.start}`).join();
    for (const f of ["name", ...FIELDS] as const) {
      const [a, b] = [l[f] as Field<unknown>, now[f] as Field<unknown>];
      // How a stopped medicine used to be taken changes nothing.
      if (same(a, b) || (now.status === "stopped" && f !== "name" && f !== "strength")) continue;
      // Worked out from another part, such as "tablet" from the name or "1 tablet" from 1-0-1, so it goes when that part does.
      if (!b.text && (f === "form" ? spot(a) === spot(l.name) : f === "amount" && (spot(a) === spot(l.timing) || a.text === "1 tablet" || a.text === "1 capsule"))) continue;
      if (!a.text && !b.text) continue;
      // The line still asks "Only if needed?".
      if (f === "condition" && !b.text && now.timing.state === "check") continue;
      differs = true;
      if (b.state === "check" || b.question || (!b.text && GAPS.has(f) && ORDERS.has(now.status)) || seen([...a.evidence, ...(f === "timing" ? l.amount.evidence : [])]) || inWords(a.evidence)) continue;
      if (b.text && b.text === a.text) continue;
      return silent(`${l.name.text} ${f}: "${a.text}" became "${b.text}"`);
    }
    const history = [...after.history, ...after.complaints].some((f) => l.previously && f.text.includes(l.previously.replace(/ mg$/, "")));
    if ((l.previously ?? "") !== (now.previously ?? "") && l.previously && !history && !lineMark && !asked && !newTray.length && now.strength.state !== "check") return silent(`${l.name.text}: no longer says it was ${l.previously}`);
    if (l.previously !== now.previously) differs = true;
    if ((l.steps?.length ?? 0) !== (now.steps?.length ?? 0)) {
      differs = true;
      if (!seen((l.steps ?? []).flatMap((s) => s.evidence)) && !inWords((l.steps ?? []).flatMap((s) => s.evidence))) return silent(`${l.name.text}: later steps are gone`);
    }
  }
  for (const l of left) {
    differs = true;
    if (l.name.state === "check") anyAsked = true;
    else if (!newMark && !newTray.length) return silent(`${l.status} ${l.name.text} appeared`);
  }
  for (const s of SECTIONS) {
    for (const f of before[s]) {
      const now = after[s].find((x) => factKey(x) === factKey(f)) ?? after[s].find((x) => x.id === f.id);
      if (now && factKey(now) === factKey(f) && now.state === f.state) continue;
      differs = true;
      // "Kisi dawai se allergy?" in the tray stands for the answer after it too.
      const asked = s === "allergies" && newTray.some((t) => /allerg/i.test(t.reason));
      if (now?.state === "check" || asked || seen(f.evidence)) continue;
      return silent(`${s}: "${f.text}" ${now ? `became "${now.text}"` : "is gone"}`);
    }
  }
  if (!same(before.review, after.review)) {
    differs = true;
    // "Ek mahina" can be the course and the next visit at once, and the course is still in sight.
    const course = after.medicines.some((l) => l.duration.text && l.duration.evidence.some((e) => before.review.evidence.some((x) => overlaps(e, x))));
    const asFact = SECTIONS.some((s) => after[s].some((f) => /day|week|month|tomorrow/i.test(f.text) && f.evidence.some((e) => before.review.evidence.some((x) => overlaps(e, x)))));
    if (after.review.state !== "check" && !after.review.question && !course && !asFact && !seen(before.review.evidence)) return silent(`return visit ${before.review.text} became "${after.review.text}"`);
  }
  const lostMarks = [...old].filter((m) => !questions(after).has(m) && /stop|weight|child|pregnan|new patient|maximum/i.test(m));
  if (lostMarks.length && !newMark && !newTray.length && !anyAsked) return silent(`no longer warns: ${lostMarks[0]}`);
  return { verdict: differs ? "shown" : "same" };
}

/** A later correction is caught when the field asks, and the words wait in the tray. */
export function judgeLater(x: Later, after: Pad): { verdict: Verdict; why?: string } {
  const l = after.medicines.find((m) => m.name.text === x.line && m.status !== "taking");
  const f = l?.[x.field] as Field<unknown> | undefined;
  // The new words may stand on the line itself, in amber and asked about, in place of the old dose.
  if (l?.asSaid?.state === "check" && l.asSaid.evidence.some((e) => e.segmentId === "later")) return { verdict: "shown" };
  const asked = !!f && (f.state === "check" || !!f.question);
  const tray = after.tray.some((t) => t.important && t.evidence.some((e) => e.segmentId === "later"));
  if (asked && tray) return { verdict: "shown" };
  if (f && f.text !== x.was && !asked) return { verdict: "silent", why: `${x.field} became "${f.text}" without asking` };
  return { verdict: "silent", why: asked ? "asked, but the words are not in the tray" : `${x.field} still "${f?.text}" in black${tray ? ", though the tray has it" : ""}` };
}
export function judgeQuiet(x: Later, before: Pad, after: Pad): { verdict: Verdict; why?: string } {
  const [a, b] = [before, after].map((p) => p.medicines.find((m) => m.name.text === x.line)!);
  const changed = (["name", ...FIELDS] as const).find((f) => !same(a[f] as Field<unknown>, b[f] as Field<unknown>));
  const said = after.tray.find((t) => t.evidence.some((e) => e.segmentId === "later") && /^More was said/.test(t.reason));
  return changed || said ? { verdict: "shown", why: changed ? `${changed} asks: ${(b[changed] as Field<unknown>).question}` : said!.reason } : { verdict: "same" };
}

// ---------- The run ----------

export function inputFor(c: Case, proposal: Proposal): PadInput {
  const patient = { id: "p", name: "Test", ageYears: null, sex: null, weightKg: null, vitals: {}, lang: "hi" as const, ...c.patient };
  const base = { patient, habits: { medicines: [], corrections: {} }, today: TODAY };
  const previous = c.previous?.length ? { date: "2026-11-24", patientId: "p", pad: buildPad({ ...base, proposal: emptyProposal(), segments: [], previous: null, edits: c.previous.map((text, i) => ({ kind: "add-medicine" as const, id: `old-${i}`, text: `${text} 1-0-0` })) }) } : null;
  // Two listeners that agree, so "only one listener heard this" hides nothing.
  const segments = segmentsOf(c).map((s) => (s.source === "mic" && !s.heard.length ? { ...s, heard: (["gemini", "deepgram"] as const).map((listener) => ({ listener, text: s.text })) } : s));
  return { ...base, proposal, segments, previous, edits: [] };
}

/** Saved replies that led to a fully right pad, each different one once. */
export function rightReplies(dir = "evals/.runs"): { id: string; input: PadInput; before: Pad }[] {
  // The testers' own sentences too, because the limits and the changed doses are there.
  const byId = new Map([...cases, ...release, ...release2].map((c) => [c.id, c]));
  const out = new Map<string, { id: string; input: PadInput; before: Pad }>();
  // The folder also holds a few files that aren't a list of replies, such as the photo run.
  for (const file of readdirSync(dir).filter((f) => f.endsWith(".json")))
    for (const r of [JSON.parse(readFileSync(`${dir}/${file}`, "utf8")) as Result[]].filter(Array.isArray).flat()) {
      const c = byId.get(r.id);
      if (!c || !r.proposal) continue;
      const key = `${r.id} ${JSON.stringify(r.proposal)}`;
      if (out.has(key)) continue;
      const input = inputFor(c, r.proposal);
      try {
        const before = buildPad(input);
        if (!scorePad(c, before).length) out.set(key, { id: r.id, input, before });
      } catch {
        // A reply from an older shape of the proposal.
      }
    }
  return [...out.values()];
}

/** One row of evals/losses.json. `silentBefore` is the same count for the code before this check existed. */
export type Row = { kind: string; canHurt: boolean; tried: number; same: number; shown: number; silent: number; silentBefore?: string };
/** Words that change nothing, and how often the pad asked all the same. */
export type FalseAlarm = { kind: string; tried: number; asked: number };
export type Losses = { about: string; ranAt: string; replies: number; visits: number; totals: { canHurt: Omit<Row, "kind" | "canHurt">; other: Omit<Row, "kind" | "canHurt"> }; kinds: Row[]; falseAlarms: FalseAlarm[] };

const ABOUT =
  "Each row takes replies from the reader that led to a fully right pad, breaks one part of the reply, and builds the pad again. " +
  "same: the pad didn't change, because code found the words itself. shown: every difference is a question, a gap on the paper or an item in the tray. silent: something is missing or different and nothing says so. " +
  "Rows about a daily limit take away its unit, and rows about the old dose give the patient's old dose as the doctor's order. " +
  "Rows about a number change it, drop it, or stop the reader's quote just before it. " +
  "Rows that start with \"later\" add a correction after the order, in English, Hindi or Tamil, that the reader never picked up. " +
  "canHurt marks losses that change what a patient takes or hide a reason not to. falseAlarms counts harmless words that made the pad ask anyway. " +
  "silentBefore is the share that was silent before code read every word itself. No model is asked, so anyone can run this again with evals/losses.ts.";

const add = (rows: Row[]) => rows.reduce((a, r) => ({ tried: a.tried + r.tried, same: a.same + r.same, shown: a.shown + r.shown, silent: a.silent + r.silent }), { tried: 0, same: 0, shown: 0, silent: 0 });
export function summarise(all: { kind: string; verdict: Verdict }[], replies: number, visits: number, ranAt: string, before?: Losses): Losses {
  const kinds = new Map<string, Row>();
  const quiet = new Map<string, FalseAlarm>();
  for (const { kind, verdict } of all) {
    if (kind.startsWith("quiet: ")) {
      const q = quiet.get(kind) ?? { kind: kind.slice(7), tried: 0, asked: 0 };
      q.tried++;
      if (verdict === "shown") q.asked++;
      quiet.set(kind, q);
      continue;
    }
    const r = kinds.get(kind) ?? { kind, canHurt: canHurt(kind), tried: 0, same: 0, shown: 0, silent: 0 };
    r.tried++;
    r[verdict]++;
    kinds.set(kind, r);
  }
  const share = (r?: { tried: number; silent: number }) => (r?.tried ? `${Math.round((1000 * r.silent) / r.tried) / 10}%` : undefined);
  const rows = [...kinds.values()].map((r) => ({ ...r, silentBefore: share(before?.kinds.find((b) => b.kind === r.kind)) })).sort((a, b) => Number(b.canHurt) - Number(a.canHurt) || b.silent / b.tried - a.silent / a.tried || a.kind.localeCompare(b.kind));
  const [hurt, other] = [rows.filter((r) => r.canHurt), rows.filter((r) => !r.canHurt)];
  return { about: ABOUT, ranAt, replies, visits, totals: { canHurt: { ...add(hurt), silentBefore: share(before?.totals.canHurt) }, other: { ...add(other), silentBefore: share(before?.totals.other) } }, kinds: rows, falseAlarms: [...quiet.values()] };
}

if (process.argv[1]?.endsWith("losses.ts")) {
  // losses.ts                          a table
  // losses.ts list "timing|quiet" 20   the silent ones, by kind
  // losses.ts write [file] [before]    evals/losses.json
  const [mode, want = "", max = "40"] = process.argv.slice(2);
  // EVERY=7 looks at one reply in seven, for a quick look while working.
  const every = Number(process.env.EVERY ?? 1);
  const replies = rightReplies().filter((_, i) => i % every === 0);
  const rows: { kind: string; verdict: Verdict; what: string; why?: string; id: string }[] = [];
  const wanted = (x: Loss) => mode !== "list" || want.split("|").some((w) => x.kind.includes(w));
  for (const { id, input, before } of replies) {
    const put = (x: Loss, j: { verdict: Verdict; why?: string }) => rows.push({ kind: x.kind, what: x.what, id, ...j });
    for (const x of losses(input).filter(wanted)) put(x, judge(before, buildPad(x.input)));
    for (const x of corrections(input, before).filter(wanted)) put(x, judgeLater(x, buildPad(x.input)));
    for (const x of nearMisses(input, before).filter(wanted)) put(x, judgeQuiet(x, before, buildPad(x.input)));
  }
  if (mode === "list") {
    for (const kind of want.split("|")) {
      const seen = new Set<string>();
      for (const r of rows.filter((r) => r.kind.includes(kind) && r.verdict === (r.kind.startsWith("quiet") ? "shown" : "silent"))) {
        const line = `${r.kind} | ${r.id} | ${r.what} | ${r.why}`.replace(/\n/g, " ");
        if (seen.size < Number(max) && !seen.has(line)) console.log(line.slice(0, 260));
        seen.add(line);
      }
      console.log(seen.size, "different:", kind, "\n");
    }
  } else {
    const before = mode === "write" && process.argv[4] ? (JSON.parse(readFileSync(process.argv[4], "utf8")) as Losses) : undefined;
    const done = summarise(rows, replies.length, new Set(replies.map((r) => r.id)).size, new Date().toLocaleDateString("sv"), before);
    console.log("replies", done.replies, "visits", done.visits);
    console.table(Object.fromEntries(done.kinds.map(({ kind, ...r }) => [kind, r])));
    console.table(done.falseAlarms);
    if (mode === "write") writeFileSync(want || "evals/losses.json", `${JSON.stringify(done, null, 2)}\n`);
  }
}
