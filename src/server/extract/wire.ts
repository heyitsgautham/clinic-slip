// The short JSON the model writes, and the code that turns it into a Proposal.
// Short keys and left-out blanks matter here: every token the model writes is delay the doctor sees.
import { z } from "zod";
import type { MedicineAction, Proposal, ProposedFact, ProposedMedicine, Quote, Segment } from "@/domain/types";
import { plannedPart } from "@/domain/review";
import { ALLERGY_WORDS, NEGATION, numbersIn, parseDuration, parseForm, parseReview, parseStrength, parseTiming, perDay } from "@/domain/parse";
import { conceptsIn } from "@/domain/concepts";
import { find, locate as placesOf, plain } from "@/domain/text";
import { calledAway, doubtOf, gradeIn, greets, hasCondition, isIllness, isSideEffect, lengthOf, lengthSaid, listLabels, namesTest, nextVisit, onlyPosing, resultIn, saysBye, sayTime, sentences, states, triedIt, unsaid } from "./backed";
import { locate, locateMost, pattern, type Line, type Span } from "./locate";
import { ageIn, isTodays, nameSaid, nextHeader, pairIn, personIn, sexIn, sexSaid, weightIn, type Pair } from "./person";
import { alsoIll, bothIll, meToo, namedFor, peopleIn, samePerson, seenToo, sightFor, weBoth, type Person } from "./people";
import { sights, takesIt } from "./sights";
import { about, calledBy, sameKin, goesWithLeft, handsOn, recipients, whose, type For, type Patient } from "./whose";
import { PART_OF_DAY, SOS, asksDose, asksWhatTaken, dayDoses, daysOf, exceptionIn, howLongBefore, isLength, isOn, namesDose, onceOnly, pointsBack, saysTaken, setsDose, twoStrengths } from "./dose";
import { beforeVerb, deniesAllergy, forbidden, isReason, isRemark, limits, lostNo, nameLeft, opensWithIf, refers, tells, unused, vaccineDate } from "./whole";

/** "4|Dolo 650 teen baar": the line number, then the exact words. */
const quote = z.string();
const words = z.string().nullish();

/** Medicines and facts are asked for in two calls at once, so the doctor waits for the longer one, not both. */
export const orders = z.object({
  meds: z.array(
    z.object({
      /** "mention" is a medicine nobody ordered and the patient isn't taking. It gives the model somewhere to put a refused request. */
      act: z.enum(["start", "continue", "change", "stop", "taking", "cancelled", "other", "mention"]),
      by: z.enum(["doctor", "patient", "relative", "unclear"]),
      q: z.array(quote),
      name: z.string(),
      strength: words,
      form: words,
      amount: words,
      timing: words,
      food: words,
      duration: words,
      condition: words,
      route: words,
      side: words,
      /** Every other word of the order that changes something, as said: where, in what, a limit, a later rise, a pause. */
      note: z.array(z.string()).nullish(),
      was: words,
      undo: words,
      steps: z.array(z.object({ q: quote, amount: words, timing: words, duration: words })).nullish(),
    }),
  ),
  told: z.array(z.object({ q: quote, name: z.string(), timing: words, duration: words })).nullish(),
  repeat: z.object({ q: quote, except: z.array(z.string()).nullish() }).nullable(),
});

const fact = z.object({
  q: z.array(quote),
  t: z.string(),
  // Never left out: a "no" that goes missing turns into a symptom.
  absent: z.boolean(),
  who: z.enum(["patient", "other", "unclear"]).nullish(),
  by: z.enum(["doctor", "patient", "relative", "unclear"]),
});
const plan = z.object({ q: z.array(quote), t: z.string() });

/**
 * Every section has its own place and none may be left out. With one shared list, the model
 * sometimes stopped before the advice and the return visit, and nothing showed that they were missing.
 */
export const facts = z.object({
  /**
   * The number of this visit's last line. Asked first and always, so the model settles where the visit ends
   * before it lists anything. "Does a new patient start?" was missed half the time.
   */
  lastLine: z.number().int(),
  /** Age and weight are the words said, such as "8 months" and "22 lbs". Code reads the numbers. */
  patient: z.object({ q: z.array(quote), name: words, sex: z.enum(["F", "M", "other"]).nullish(), age: words, weight: words, pregnant: z.boolean().nullish() }).nullable(),
  complaints: z.array(fact),
  history: z.array(fact),
  allergies: z.array(fact),
  findings: z.array(fact),
  diagnosis: z.array(fact),
  tests: z.array(plan),
  advice: z.array(plan),
  review: z.object({ q: quote, t: z.string() }).nullable(),
});

export type Orders = z.infer<typeof orders>;
export type Facts = z.infer<typeof facts>;
type WireMedicine = Orders["meds"][number];

export const emptyProposal = (): Proposal => ({
  complaints: [],
  history: [],
  allergies: [],
  findings: [],
  diagnosis: [],
  medicines: [],
  tests: [],
  advice: [],
  review: null,
  repeatPrevious: null,
  toldPatient: [],
  patient: { ageYears: null, weightKg: null, pregnant: null, quotes: [] },
  newPatientAt: null,
});

type Section = "complaints" | "history" | "allergies" | "findings" | "diagnosis";
const DECISIONS: MedicineAction[] = ["start", "continue", "change", "stop"];

const letters = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{M}\p{N}]/gu, "");

/** Something the model said that isn't in the text. Counted in the evals, never shown as if it were true. */
export type Dropped = { what: string; words: string };

export function toProposal(reply: Orders & Facts, lines: Line[]): { proposal: Proposal; dropped: Dropped[] } {
  const proposal = emptyProposal();
  // "Thathavukku Telma, paattikku Glycomet": the model sometimes calls every order somebody else's. A page can't be about nobody, so
  // they are read as orders and `forWhom` says whose.
  const given = (m: WireMedicine) => m.act === "other" && m.by !== "patient" && m.q.some((q) => !saysTaken(q) && recipients(q.replace(/^\s*\d+\s*\|/, "")).some((f) => f.kind === "kin" && !f.also && f.kin !== "outsider"));
  if (!reply.meds.some((m) => (DECISIONS as string[]).includes(m.act))) reply = { ...reply, meds: reply.meds.map((m) => (given(m) ? { ...m, act: "start", by: "doctor" } : m)) };
  const dropped: Dropped[] = [];
  const texts = new Map(lines.map((l) => [l.segment.id, l.segment]));

  const slice = (s: Span): Quote => ({ segmentId: s.segmentId, quote: texts.get(s.segmentId)!.text.slice(s.start, s.end), start: s.start });

  const cited = (raw: string): Span | null => {
    const m = /^\s*(\d+)\s*\|(?:\s*\[(?:photo|doctor)\])?([\s\S]*)$/.exec(raw);
    const [words, no] = m ? [m[2], Number(m[1])] : [raw];
    return locate(words, lines, no) ?? locateMost(words, lines, no);
  };
  const cite = (raw: string): Span | null => {
    const hit = cited(raw);
    if (!hit) dropped.push({ what: "quote", words: raw });
    return hit;
  };
  const segmentAt = new Map(lines.map((l) => [l.segment.id, l.no]));
  const lineOf = (s: Span) => lines.find((l) => s.segmentId === l.segment.id && s.start >= l.start && s.start < l.start + l.text.length);
  const whole = (l: Line): Span => ({ segmentId: l.segment.id, start: l.start, end: l.start + l.text.length });
  /** Whether the quote already shows the timing and duration it is evidence for. */
  const hasBoth = (s: Span, ...parts: (string | null)[]) => parts.every((p) => !p || slice(s).quote.includes(p));
  const inOrder = (a: Span, b: Span) => segmentAt.get(a.segmentId)! - segmentAt.get(b.segmentId)! || a.start - b.start;

  /** A list can run over many lines, so its numbers are looked for in the whole text and handed out line by line. */
  const labels = new Map([...texts].map(([id, s]) => [id, listLabels(s.text)]));
  const labelsIn = (l: Line) => labels.get(l.segment.id)!.filter((x) => x.start >= l.start && x.end <= l.start + l.text.length).map((x) => ({ start: x.start - l.start, end: x.end - l.start }));
  const said = lines.filter((l) => l.segment.source !== "photo").flatMap((l) => sentences(l.text, labelsIn(l)).map((x) => ({ line: l, text: x.text, span: { segmentId: l.segment.id, start: l.start + x.start, end: l.start + x.start + x.text.length } })));
  const away = calledAway(said.map((x) => ({ text: x.text, segment: x.span.segmentId })));
  /** Every name in the visit, known before the first line is built. */
  const nameAt = reply.meds.map((m) => m.q.map(cited).filter((s) => s !== null).map((s) => locateIn(m.name, s, texts)).find((s) => s !== null) ?? null);
  const allNames = nameAt.filter((s) => s !== null);
  const people = byPerson();
  if (people?.patient && reply.patient?.name && !samePerson(reply.patient.name, people.patient.name)) reply = { ...reply, patient: null };
  const pair: Pair | null = pairIn(said.map((x) => x.text), (i, at) => allNames.some((n) => n.segmentId === said[i].span.segmentId && Math.abs(n.start - said[i].span.start - at) <= 12 && /^\W*(?:(?:tab|cap|syp|inj|syrup|tablet|capsule|injection)\b\W*)?$/i.test(texts.get(n.segmentId)!.text.slice(said[i].span.start + at, n.start))));
  const next = nextPatientAt();
  if (next) proposal.newPatientAt = slice(onlyPlace(next));
  // "... for three days rohan seven years has cough give ...": the next patient begins inside the sentence, so it is two.
  const shared = next ? said.findIndex((x) => x.span.segmentId === next.segmentId && x.span.start < next.start && next.start < x.span.end) : -1;
  if (next && shared >= 0) {
    const { line, text, span } = said[shared];
    const cut = next.start - span.start;
    said.splice(shared, 1, { line, text: text.slice(0, cut), span: { ...span, end: next.start } }, { line, text: text.slice(cut), span: { ...span, start: next.start } });
    away.splice(shared, 0, away[shared]);
  }
  const isLater = (s: Span) => !!next && inOrder(s, next) >= 0;
  /** This patient's words only. */
  const findAll = (raw: string[]) => raw.map(cite).filter((s): s is Span => s !== null && !isLater(s));
  /**
   * What the next patient said is passed on and not dropped. The pad keeps it off the page and in the tray,
   * and it comes back with one tap when the doctor answers that it is still the same patient.
   */
  const findSome = (raw: string[]) => {
    const all = raw.map(cite).filter((s): s is Span => s !== null);
    const mine = all.filter((s) => !isLater(s));
    return mine.length ? mine : all;
  };

  function nextPatientAt(): Span | null {
    // "Patient 2:", "Next:" or a second age and sex at the start of a line.
    const headed = nextHeader(said.map((s) => ({ text: s.text, opensLine: /(?:^|\n)\s*$/.test(s.line.segment.text.slice(0, s.span.start)) })));
    if (headed !== null) return said[headed].span;
    if (people?.next) return people.next;
    if (pair) return said[pair.second].span;
    const ordered = reply.meds.filter((m) => (DECISIONS as string[]).includes(m.act)).flatMap((m) => m.q.map((q) => cite(q)));
    const byCode = nextVisit(said.map((s) => s.text), (i) => !!returnVisit([{ ...said[i].line, start: said[i].span.start, text: said[i].text }]), (i) => ordered.some((s) => s && inOrder(s, said[i].span) < 0));
    if (byCode !== null) return said[byCode].span;
    // The model may see one that code can't. A visit can't be over before the doctor has decided anything, and a new one
    // opens with a greeting or a question. Without both, a wrong guess would cut off the rest of the plan.
    const decided = reply.meds.some((m) => (DECISIONS as string[]).includes(m.act) && m.q.some((q) => Number(/^\s*(\d+)\s*\|/.exec(q)?.[1] ?? Infinity) <= reply.lastLine));
    const closed = decided || !!returnVisit(lines.filter((l) => l.no <= reply.lastLine));
    const opens = lines.some((l) => l.no > reply.lastLine && l.no <= reply.lastLine + 2 && OPENING.test(l.text) && !saysBye(l.text) && (!greets(l.text) || lines.length - l.no >= 2));
    const after = closed && opens ? lines.find((l) => l.no === reply.lastLine + 1) : undefined;
    return after ? whole(after) : null;
  }
  /**
   * "Hema, you take cetirizine. Prabhu, you take amoxicillin." Once two people are named, an order is for the one it names,
   * and one that names nobody goes with the order before it. When the second person's orders all come after the first's,
   * that is where the next visit starts. When they are mixed, or it isn't sure who is who, each one says whose it is.
   * `loose` is the sentence after which an order that names nobody may be either one's, and `they` the one after which "inko" may be the other.
   */
  function byPerson(): { patient: Person | null; next: Span | null; whose: Map<number, "patient" | "other" | "unclear">; loose: number; they: number; you: number } | null {
    const texted = said.map((x) => x.text);
    const inMeds = (w: string) => reply.meds.some((m) => letters(m.name) === letters(w) || letters(m.name).startsWith(letters(w)));
    const shown = texted.map((s) => sights(s, inMeds));
    const all = peopleIn(texted, inMeds, reply.patient?.name ?? null, shown);
    const [both, too] = [bothIll(texted), seenToo(texted)];
    const speaks = speaksForSelf() || weBoth(texted);
    const mother = meToo(texted);
    const you = mother < 0 ? Infinity : mother;
    const homeOf = (s: Span) => said.findIndex((x) => x.span.segmentId === s.segmentId && x.span.start <= s.start && s.start < x.span.end);
    const orders = reply.meds
      .map((m, n) => ({ m, n, at: nameAt[n] }))
      .filter((o): o is typeof o & { at: Span } => !!o.at && homeOf(o.at) >= 0 && ((DECISIONS as string[]).includes(o.m.act) || o.m.act === "other" || o.m.act === "taking") && o.m.by !== "patient" && o.m.by !== "relative")
      .sort((a, b) => inOrder(a.at, b.at));
    // "Choti behen ko bhi hai doctor", said after the first order or by the patient: "usko" from there on may be the sister.
    const late = alsoIll(texted).find((i) => speaks || orders.some((o) => homeOf(o.at) < i)) ?? Infinity;
    const [loose, they] = [both ? -1 : too >= 0 ? too : Infinity, too >= 0 ? Math.min(too, late) : late];
    const toYou = new Set<number>();
    const settled: { n: number; at: Span; person: Person | null; from: Span | null }[] = [];
    for (const o of orders) {
      const home = said[homeOf(o.at)];
      const [start, end] = [o.at.start - home.span.start, o.at.end - home.span.start];
      const i = homeOf(o.at);
      const others = (p: Person) => settled.some((x) => x.person && x.person !== p);
      const asked = recipients(home.text);
      const kin = asked.filter((f) => f.kind === "kin" && f.end <= start).at(-1);
      const seen = [namedFor(home.text, { start, end }, all), sightFor(home.text, { start, end }, shown[i], all, others)].filter((h) => h !== null).sort((a, b) => Number(b.start < start) - Number(a.start < start) || b.start - a.start)[0];
      // "Riya ko khaansi hai, uski maa ko Shelcal": the nearer one counts. "Bade bete ko" is one person said twice.
      const hit = seen && kin && seen.start < kin.start && !shown[i].some((s) => s.start < kin.end && kin.start < s.end) && kin.start < start ? null : (seen ?? null);
      // "And your husband, ..." is Prabhu once he has a name.
      const byKin = !hit && kin ? all.find((p) => p.kin === kin.kin) : undefined;
      // "For him" and "for yourself" say something this can't settle.
      const open = !hit && !byKin && (asked.some((f) => f.end <= start || f.after) || (i > you && YOU_TAKE.test(home.text.slice(0, start))));
      // "Riya, six years, twenty kilos." and then her medicines.
      const heading = hit || byKin || open ? null : headingFor(i, others);
      const from = hit?.start ?? (byKin ? kin!.start : undefined);
      const span = from === undefined ? (heading?.span ?? null) : { segmentId: home.span.segmentId, start: home.span.start + from, end: home.span.end };
      if (!hit && !byKin && TO_YOU.test(home.text.slice(Math.max(0, ...orders.filter((x) => homeOf(x.at) === i && x.at.end <= o.at.start).map((x) => x.at.end - home.span.start)), start))) toYou.add(o.n);
      settled.push({ n: o.n, at: o.at, person: hit?.person ?? byKin ?? heading?.person ?? (open ? null : settled.at(-1)?.person) ?? null, from: span });
    }
    // "Aapko Dolo. Reena ko Cetzine.": one is spoken to and one is spoken of, so they are two.
    const spokenOf = toYou.size > 0 && settled.some((s) => s.from && !toYou.has(s.n) && SPOKEN_OF.test(texts.get(s.from.segmentId)!.text.slice(s.from.start, s.at.start)));
    if (spokenOf) for (const s of settled) if (toYou.has(s.n)) s.person = null;
    const named = new Set(settled.map((s) => s.person).filter((p) => p !== null));
    if (!named.size) {
      const second = (both ? youAndYou() : null) ?? turn();
      return second || loose < Infinity || they < Infinity || you < Infinity ? { patient: null, next: second, whose: new Map(), loose: second ? Infinity : loose, they, you } : null;
    }
    const model = reply.patient?.name ? all.find((p) => samePerson(p.name, reply.patient!.name!) && !(p.sex && reply.patient!.sex && p.sex !== reply.patient!.sex)) : undefined;
    // "Mujhe khaansi hai, aur meri biwi Fatima ko bhi": the one who speaks is the patient, by name or without one.
    const mine = !model && speaks;
    // "Glycomet chalu rakho." "Inko bhi dekh lo." "Ramesh ji ko Ascoril.": he came in after hers was ordered.
    const joined = Math.min(too < 0 ? Infinity : too, late);
    const cameLater = !model && settled.some((s) => !s.person && homeOf(s.at) < joined) && [...named].every((p) => p.first >= joined);
    // "I am Sunita, brought my son Aarav": who was brought is the patient, even when the parent is named first and gets a tablet too.
    const brought = model && model.kin && named.has(model) && said.some((x) => BROUGHT.test(x.text)) ? model : null;
    const patient = brought ?? (cameLater || (mine && [...named].every((p) => p.kin && !p.self) && !all.some((p) => p.self)) ? null : (all.find((p) => (named.has(p) && p.name !== "second") || p === model || (!model && p.self && p.seen)) ?? null));
    // "Riya ko khaansi hai, Rahul ko bukhar. Ascoril 5 ml. Rahul ko Calpol.": two are ill, and the first order names neither.
    const open = settled.some((s) => !s.person) && (both || all.filter((p) => p.seen && !p.minder).length > 1);
    if ([...named].every((p) => p === patient)) return open || spokenOf || loose < Infinity || they < Infinity || you < Infinity ? { patient, next: null, whose: new Map([...settled.filter((s) => s.person).map((s) => [s.n, "patient"] as const), ...(spokenOf ? [...toYou].map((n) => [n, "unclear"] as const) : [])]), loose: open ? -1 : loose, they, you } : null;
    const isOther = (p: Person | null) => p !== null && p !== patient;
    const whose = new Map(settled.filter((s) => s.person).map((s) => [s.n, isOther(s.person) ? (s.person!.known ? "other" : "unclear") : "patient"] as const));
    const first = settled.findIndex((s) => isOther(s.person));
    const apart = settled.slice(first).every((s) => isOther(s.person) && s.person!.known);
    const at = settled[first];
    const home = said[homeOf(at.at)].span;
    // Two orders in one sentence are cut where the second person is named.
    const shared = settled.slice(0, first).some((s) => homeOf(s.at) === homeOf(at.at));
    const opens = at.from && (shared ? at.from : inOrder(at.from, home) < 0 ? at.from : home);
    return { patient, next: apart ? opens : null, whose, loose: open ? -1 : loose, they, you };

    /** The one person the sentences since the last order are about. */
    function headingFor(i: number, others: (p: Person) => boolean): { person: Person; span: Span } | null {
      for (let j = i - 1; j >= Math.max(0, i - 3) && !orders.some((o) => homeOf(o.at) === j); j--) {
        const end = texted[j].length;
        // "Meri biwi Fatima ko bhi" hands her nothing, and "Riya ke liye." alone opens her list.
        const own = shown[j].filter((s) => !s.call && !s.intro && (s.ill || s.age !== null || s.kg !== null || (s.to && !s.also && !/[\p{L}\p{N}]/u.test(texted[j].slice(s.end)))));
        const hits = own.map((s) => sightFor(texted[j], { start: end, end }, [s], all, others)).filter((h) => h !== null);
        const one = new Set(hits.map((h) => h.person));
        if (one.size === 1 && hits[0].person.known) return { person: hits[0].person, span: said[j].span };
        if (one.size) return null;
      }
      return null;
    }
    /** "Aap dono baithiye. Pehle aap." Then an order, and "ab aap bataiye": the other one's turn. */
    function turn(): Span | null {
      const pair = texted.findIndex((s) => DUO.test(s));
      const i = pair < 0 ? -1 : texted.findIndex((s, j) => j > pair && YOUR_TURN.test(s) && orders.some((o) => homeOf(o.at) < j) && orders.some((o) => homeOf(o.at) >= j));
      return i < 0 ? null : said[i].span;
    }
    /** "Aap Cetzine lijiye. Aur aap Azithral lijiye.", said to two people who are both ill. */
    function youAndYou(): Span | null {
      const told = orders.map((o) => ({ i: homeOf(o.at), at: o.at })).filter(({ i, at }) => YOU_TAKE.test(texted[i].slice(0, at.start - said[i].span.start)) && takesIt(texted[i]) === "takes");
      const second = told.find(({ i }) => i !== told[0].i);
      return second ? said[second.i].span : null;
    }
  }

  /** "Mujhe khaansi hai", with no question mark: the one who speaks is the one who is ill. */
  function speaksForSelf(): boolean {
    return said.some(({ text: s }) => !/[?？]\s*$/.test(s) && meToo([s]) < 0 && !!find(plain(s), "mujhe|mujhko|मुझे|मुझको|enakku|எனக்கு|i have|i've|i am having|i'm having") && conceptsIn(s).length > 0);
  }
  /** Makes a quote long enough to be found in one place only, because two visits can open with the same "good morning". */
  function onlyPlace(s: Span): Span {
    const text = texts.get(s.segmentId)!.text;
    const ends = said.filter((x) => x.span.segmentId === s.segmentId && x.span.end > s.end).map((x) => x.span.end);
    let end = s.end;
    while (placesOf(text, text.slice(s.start, end)).length > 1 && ends.length) end = ends.shift()!;
    return { ...s, end };
  }

  const repeated = reply.repeat ? (findAll([reply.repeat.q])[0] ?? null) : null;

  /** The words each medicine line has used, and where every medicine is named, for finding the words nothing used. */
  const taken = new Map<ProposedMedicine, Span[]>();
  const namedAt: Span[] = [];
  /** "For the knee pain". It stays on the line only when no complaint shows it. */
  const reasons = new Map<ProposedMedicine, Span[]>();
  /** Orders that name the patient, so nothing else can make them somebody else's. */
  const theirs = new Set<ProposedMedicine>();
  /** Exceptions and second strengths. They stay on the line whatever the advice says, because the line is wrong without them. */
  const vital = new Map<ProposedMedicine, Span[]>();
  const medicines = reply.meds.map(toMedicine).filter((m) => m !== null);
  const label = (m: ProposedMedicine) => letters(`${m.name} ${m.strength ?? ""}`);
  /** A cream and a mouth paint of one brand are two orders, though the name is the same. */
  const oneForm = (a: ProposedMedicine, b: ProposedMedicine) => !a.form || !b.form || (parseForm(a.form) ?? letters(a.form)) === (parseForm(b.form) ?? letters(b.form));
  /** "Aarav ko 5 ml. Diya ko 2.5 ml.": another amount is another order, and never the first one told again. */
  const anotherAmount = (a: ProposedMedicine, b: ProposedMedicine) => { const [x, y] = [a, b].map((m) => /\d+(?:\.\d+)?/.exec(m.amount ?? "")?.[0]); return !!x && !!y && Number(x) !== Number(y); };
  const isNext = (m: ProposedMedicine) => m.quotes.every((q) => isLater({ segmentId: q.segmentId, start: q.start!, end: q.start! }));
  ownWords();
  lengthAfter();
  const handedOn = forWhom();
  for (const [i, m] of medicines.entries()) {
    const others = medicines.filter((o) => o !== m && isNext(o) === isNext(m) && letters(o.name) === letters(m.name) && (o.about === "other") === (m.about === "other"));
    // "I take Telma 40" and "keep taking it" are one line, and the doctor's decision is the one that counts.
    if (m.action === "taking" && others.some((o) => DECISIONS.includes(o.action))) continue;
    // "You keep taking your own Telma", to the mother-in-law who said she takes it, stays hers.
    if (m.action === "continue" && !m.about && medicines.some((o) => o.about === "other" && letters(o.name) === letters(m.name) && o.quotes.some((q) => m.quotes.some((x) => q.segmentId === x.segmentId && q.start! < x.start! + x.quote.length && x.start! < q.start! + q.quote.length)))) Object.assign(m, { about: "other", action: "taking" });
    // The same order said again is the doctor telling the patient, so code compares the two instead of printing both.
    const first = m.action === "start" && others.find((o) => medicines.indexOf(o) < i && o.action === "start" && label(o) === label(m) && oneForm(o, m) && !o.steps && !m.steps && !anotherAmount(o, m));
    if (first) {
      if (m.timing || m.duration) proposal.toldPatient.push({ quotes: m.quotes, medicineName: m.name, timing: m.timing, duration: m.duration });
      continue;
    }
    // A second entry for a name already ordered, with nothing but a remark in it, is a remark about that order.
    const same = m.action === "start" && others.find((o) => o.action === "start" && medicines.indexOf(o) < i && taken.get(o)![0].start === taken.get(m)![0].start && taken.get(o)![0].segmentId === taken.get(m)![0].segmentId);
    if (same && ![m.strength, m.amount, m.timing, m.food, m.duration, m.condition].some(Boolean)) {
      const line = proposal.medicines.find((x) => taken.get(x) === taken.get(same));
      if (line && m.instructions) line.instructions = [...(line.instructions ?? []), ...m.instructions.filter((n) => !line.instructions?.includes(n))];
      continue;
    }
    const line = newValue(m, others.find((o) => o.action === "taking"));
    taken.set(line, taken.get(m)!);
    if (reasons.has(m)) reasons.set(line, reasons.get(m)!);
    if (vital.has(m)) vital.set(line, vital.get(m)!);
    proposal.medicines.push(line);
  }
  // "Keep taking the BP medicines" about ones named in this visit is a line for each of those, not the last prescription again.
  const group = repeated && slice(repeated).quote;
  const named =
    repeated &&
    !SAME_AS_LAST.test(group!) &&
    medicines.some((m) => m.action === "continue" && !letters(group!).includes(letters(m.name)) && m.quotes.some((q) => q.segmentId === repeated.segmentId && q.start! < repeated.end && repeated.start < q.start! + q.quote.length));
  if (repeated && !named) proposal.repeatPrevious = { quotes: [slice(repeated)], exceptNames: reply.repeat?.except ?? [] };

  /**
   * "ORS, Zinconia 5 ml OD 14 days" quoted whole for ORS lets the page read the zinc's timing as its own. A quote that runs
   * into another medicine is cut back to this one's words.
   */
  function ownWords() {
    for (const m of medicines) {
      const mine = taken.get(m) ?? [];
      const name = mine[0];
      m.quotes = m.quotes.map((q) => {
        const [start, end] = [q.start!, q.start! + q.quote.length];
        if (!name || name.segmentId !== q.segmentId || name.start < start || name.end > end) return q;
        const others = namedAt.filter((n) => n.segmentId === q.segmentId && n.start >= start && n.end <= end && (n.start >= name.end || n.end <= name.start));
        if (!others.length) return q;
        const used = mine.filter((s) => s.segmentId === q.segmentId && s.start < end && start < s.end);
        const after = others.filter((n) => n.start >= name.end).sort(inOrder)[0];
        const text = texts.get(q.segmentId)!.text;
        // What stands before the name stays, because "for the fever" and "subah" may.
        const stop = after ? Math.max(beforeVerb(text, name.end, after.start), ...used.map((s) => s.end)) : end;
        return slice({ segmentId: q.segmentId, start, end: Math.max(name.end, start + text.slice(start, Math.min(stop, end)).replace(/(?:[\s,;+&]|(?<!\p{L})(?:and|aur|tab|cap|syp|syrup|inj)\.?(?=[\s,;]*$))+$/iu, "").length) });
      });
    }
  }

  /**
   * "Olmin 20 daily. Cilacar 10 daily. Two months.": the length is for every medicine in the list that has none. A short
   * one goes only on the last, because "Telma daily. Azithral daily. 3 days." is not three days of Telma.
   */
  function lengthAfter() {
    const LONG = 14;
    for (const [i, x] of said.entries()) {
      if (isLater(x.span) || !isLength(x.text)) continue;
      const inside = (j: number) => medicines.filter((m) => ["start", "continue", "change"].includes(m.action) && !m.about && taken.get(m)![0].segmentId === said[j].span.segmentId && taken.get(m)![0].start >= said[j].span.start && taken.get(m)![0].start < said[j].span.end);
      const list: ProposedMedicine[] = [];
      for (let j = i - 1; j >= 0 && (inside(j).length || BETWEEN.test(said[j].text) || TOGETHER.test(said[j].text)); j--) list.unshift(...inside(j));
      const days = daysOf(x.text);
      const words = slice(x.span).quote.replace(/[\s.।]+$/u, "");
      for (const m of days !== null && days >= LONG ? list : list.slice(-1)) {
        const regular = m.timing ? !SOS.test(m.timing) && !parseTiming(m.timing).value?.kind.match(/once|asNeeded/) : !!m.food;
        if (m.duration || m.steps?.length || m.condition || !regular) continue;
        m.duration = words;
        taken.get(m)!.push(x.span);
        if (!m.quotes.some((q) => q.segmentId === x.span.segmentId && q.start! <= x.span.start && x.span.end <= q.start! + q.quote.length + 1)) m.quotes.push(slice({ ...x.span, end: x.span.start + words.length }));
      }
    }
  }

  /** Who the visit is about, from the words about the patient. */
  function patientIs(): Patient {
    const p = reply.patient;
    const facts = [...reply.complaints, ...reply.allergies, ...reply.findings].filter((f) => f.who !== "other");
    const words = [...(p?.q ?? []), ...facts.flatMap((f) => f.q)];
    const seen = findAll(words).map((s) => {
      const quoted = about(slice(s).quote);
      const sentence = wholeWords(slice(s));
      // "Swollen feet" was cut from "Mummy ko pair mein sujan hai". When the speaker also talks of themselves, or an order stands
      // in the same breath, only the quote counts.
      const ordered = namedAt.some((n) => n.segmentId === s.segmentId && sentence.includes(slice(n).quote));
      return quoted.kin.length || ordered || find(plain(sentence), "i|i've|i'm|me|main|mujhe|mujhko|मुझे|मैं|naan|enakku|ennakku|எனக்கு|நான்") ? quoted : about(sentence);
    });
    const kin = new Set(seen.flatMap((x) => x.kin));
    const age = (p?.age ? ageIn(p.age) : null) ?? personIn(said.filter((x) => !isLater(x.span)).map((x) => x.text)).age;
    const child = age !== null && age < 13;
    const third = seen.some((x) => x.third) || reply.complaints.some((f) => f.by === "relative" && f.who !== "other");
    return { kin, third, child, self: !third && !child && !kin.size && (age !== null || speaksForSelf() || reply.complaints.some((f) => f.by === "patient" && f.who !== "other")) };
  }

  /**
   * "Bete ko Crocin, aur mummy aap khud ke liye Shelcal": the second is somebody else's, whatever the model said.
   * "Aap dono lena" is the patient's too, so the order stays and the words go on the line.
   */
  function forWhom(): { m: ProposedMedicine; at: Span }[] {
    const handedOn: { m: ProposedMedicine; at: Span }[] = [];
    const patient = patientIs();
    const homeOf = (s: Span) => said.findIndex((x) => x.span.segmentId === s.segmentId && x.span.start <= s.start && s.start < x.span.end);
    const inOne = (i: number) => namedAt.filter((n) => homeOf(n) === i).sort(inOrder);
    type At = For & { span: Span; words: Span; /** Said after the medicine as an extra person: "husband ko bhi de dena". */ handedOn: boolean };
    /** Everybody named in a stretch of sentence `i`, with the words up to the end of what is said about them. The whole sentence is read, because the verb may stand far off. */
    const inside = (i: number, from: number, to: number): At[] => {
      const { segmentId, start, end } = said[i].span;
      const text = texts.get(segmentId)!.text;
      return recipients(text.slice(start, end))
        .map((f) => ({ ...f, span: { segmentId, start: start + f.start, end: start + f.end } }))
        .filter(({ span }) => span.start >= from && span.end <= to)
        .map((f) => {
          const rest = /^[^.;!?।,]*/u.exec(text.slice(f.span.end, to))![0].replace(/\s+(?:aur|and|phir|then|lekin|but)(?:\s.*)?$/iu, "").trimEnd();
          return { ...f, words: { segmentId, start: f.span.start, end: f.span.end + rest.length }, handedOn: false };
        });
    };
    const pregnant = reply.patient?.pregnant === true;
    const usable = (f: For) => !(pregnant && f.kind === "kin" && f.kin === "child");
    const nearest = (list: At[]) => list.find((f) => f.kind === "both") ?? list.find((f) => f.kind !== "them") ?? list[0] ?? null;
    const find1 = (m: ProposedMedicine, n: number): At | null => {
      const name = taken.get(m)![0];
      const i = homeOf(name);
      if (i < 0) return null;
      // The model copied the name for "husband ko bhi de dena", so the words that count are the ones it quoted.
      if (medicines.slice(0, n).some((o) => taken.get(o)![0].segmentId === name.segmentId && taken.get(o)![0].start === name.start)) {
        const own = m.quotes.filter((q) => q.segmentId !== name.segmentId || q.start! >= name.end || q.start! + q.quote.length <= name.start);
        return nearest(own.flatMap((q) => { const j = homeOf({ segmentId: q.segmentId, start: q.start!, end: q.start! }); return j < 0 ? [] : inside(j, j === i ? q.start! : said[j].span.start, j === i ? q.start! + q.quote.length : said[j].span.end); }).filter(usable));
      }
      const { segmentId, start, end } = said[i].span;
      const text = texts.get(segmentId)!.text;
      const names = inOne(i);
      const before = names.filter((x) => x.end <= name.start).at(-1);
      const after = names.find((x) => x.start >= name.end);
      const [from, to] = [before?.end ?? start, after?.start ?? end];
      const left = inside(i, from, name.start).filter((f) => usable(f) && !(before && goesWithLeft(text.slice(from, f.span.start), f, text.slice(f.span.end, name.start))));
      const right = inside(i, name.end, to)
        .filter((f) => usable(f) && (after ? goesWithLeft(text.slice(name.end, f.span.start), f, text.slice(f.span.end, to)) : f.after || f.kind !== "kin" || handsOn(slice(f.words).quote) || f.words.end === f.span.end))
        .map((f) => ({ ...f, handedOn: f.also && f.kind !== "both" }));
      const here = nearest([...left].reverse()) ?? nearest(right);
      if (here || i === 0 || inOne(i - 1).length) return here;
      // "Aur mummy ke liye." and then the medicine, with a pause between.
      const lead = nearest(inside(i - 1, said[i - 1].span.start, said[i - 1].span.end).filter(usable).reverse());
      return lead && said[i - 1].text.split(/\s+/).length <= 7 && said[i - 1].span.end - lead.span.end <= 2 ? lead : null;
    };
    const orders = medicines.map((m, n) => ({ m, n })).filter(({ m }) => DECISIONS.includes(m.action) && !m.about && !isNext(m) && !theirs.has(m));
    const named = orders.map(({ m, n }) => find1(m, n));
    const answers = whose(named.map((f) => (f?.handedOn ? null : f)), patient, theirs.size > 0);
    const isOther = (f: For) => whose([f, null], patient)[0] !== "patient";
    for (const [k, { m }] of orders.entries()) {
      const f = named[k];
      const name = taken.get(m)![0];
      // "Aap dono lena, Candid subah shaam": words that stand apart from the order go beside the advice, where nothing reads them as part of a dose.
      const apart = f && f.words.segmentId === name.segmentId && f.words.end < name.start && /[,;:]/.test(texts.get(name.segmentId)!.text.slice(f.words.end, name.start));
      if (f && ((f.handedOn && isOther(f)) || (answers[k] === "both" && apart))) handedOn.push({ m, at: f.words });
      else if (f && answers[k] === "both") showWords(m, f);
      else if (answers[k] === "other" || answers[k] === "unclear") {
        Object.assign(m, answers[k] === "other" ? { about: "other", action: "taking" } : { about: "unclear" });
        if (!f) continue;
        taken.get(m)!.push(f.span);
        // The tray shows the first quote, so it starts with who it is for.
        const first = m.quotes[0];
        if (first.segmentId === f.span.segmentId && f.span.start < first.start! && homeOf(f.span) === homeOf({ ...f.span, start: first.start! })) m.quotes[0] = slice({ segmentId: first.segmentId, start: f.span.start, end: first.start! + first.quote.length });
      } else if (!f) {
        // "Mummy ko Shelcal aur Becosules": nobody new is named, so the second may be hers as well.
        const prior = orders.findIndex(({ m: o }) => o !== m && inOne(homeOf(name)).filter((x) => x.end <= name.start).at(-1)?.start === taken.get(o)![0].start && taken.get(o)![0].segmentId === name.segmentId);
        if (prior >= 0 && orders[prior].m.about) m.about = "unclear";
      }
    }
    // Two people are ill and nobody has said whose this is.
    const after = (m: ProposedMedicine, i: number) => homeOf(taken.get(m)![0]) > i;
    // "Behen ji, aap Montair lena" is not Mohan's when Mohan has his own.
    const hers = (f: For | null) => f?.kind === "listener" && !!f.kin && theirs.size > 0;
    if (people) for (const [k, { m }] of orders.entries()) if (after(m, people.loose) && (!named[k] || hers(named[k])) && !m.about && !handedOn.some((h) => h.m === m)) m.about = "unclear";
    // "Bataiye bhabhi ji" and her tablet, then "bhai sahab, aap Telma lijiye": two were spoken to, and each got something.
    const calls = said.map((x) => calledBy(x.text));
    for (const [k, { m }] of orders.entries()) {
      const i = homeOf(taken.get(m)![0]);
      if (i < 0) continue;
      const before = calls.slice(0, i).flat();
      if (k > 0 && !m.about && calls[i].some((c) => before.length > 0 && before.every((b) => !sameKin(b, c))) && takesIt(said[i].text) === "takes") m.about = "unclear";
    }
    // "Inko bhi dekh lijiye. Beti ko Ascoril. Inke liye Myospaz.": the last may be for the one who came along.
    const others = (k: number) => named.some((f, j) => j < k && f?.kind !== "them") || theirs.size > 0;
    for (const [k, { m }] of orders.entries()) if (named[k]?.kind === "them" && !m.about && others(k) && THIS_ONE_TOO.test(texts.get(named[k]!.span.segmentId)!.text.slice(named[k]!.span.start))) m.about = "unclear";
    // "Beti ko Calpol. Aur aap Ascoril lijiye.", said to a mother who has it too.
    const lead = (m: ProposedMedicine) => {
      const [name, home] = [taken.get(m)![0], said[homeOf(taken.get(m)![0])]];
      // A photo is nobody's speech.
      if (!home) return "";
      return texts.get(name.segmentId)!.text.slice(Math.max(home.span.start, ...namedAt.filter((n) => n.segmentId === name.segmentId && n.end <= name.start).map((n) => n.end)), name.start);
    };
    const toYou = (m: ProposedMedicine) => YOU_TAKE.test(lead(m)) && takesIt(said[homeOf(taken.get(m)![0])].text) !== "gives";
    if (people && (theirs.size || named.some((f) => f?.kind === "kin"))) for (const [k, { m }] of orders.entries()) if (after(m, people.you) && named[k]?.kind !== "kin" && !m.about && toYou(m)) m.about = "unclear";
    // Both are ill, and "ungalukku Dolo, avarukku Azithral" gives each their own, or "aapko Dolo, Reena ko Cetzine" does.
    const two = named.some((f) => f?.kind === "them") && orders.some(({ m }) => toYou(m));
    for (const [k, { m }] of orders.entries()) if (m.about !== "unclear" && (people?.loose === -1 && two && (named[k]?.kind === "them" || (toYou(m) && !named[k]?.kin)))) Object.assign(m, { about: "unclear", action: m.action === "taking" ? "start" : m.action });
    if (people) for (const [k, { m }] of orders.entries()) if (after(m, people.they) && named[k]?.kind === "them" && !m.about) m.about = "unclear";
    // "Husband ko bhi de dena", in a sentence of its own, belongs to the order before it.
    for (const [i, x] of said.entries()) {
      if (isLater(x.span) || inOne(i).length || /[?？]\s*$/.test(x.text) || medicines.some((m) => m.about && !again(m) && m.quotes.some((q) => within(q, x.span)))) continue;
      const f = nearest(inside(i, x.span.start, x.span.end).filter((g) => usable(g) && (g.also || g.kind === "both") && (handsOnly(g) || g.words.end === g.span.end)));
      const last = f && isOther(f) ? orders.filter(({ m }) => !m.about && [i - 1, i - 2].includes(homeOf(taken.get(m)![0]))).at(-1) : undefined;
      if (last) handedOn.push({ m: last.m, at: { segmentId: x.span.segmentId, start: f!.span.start, end: x.span.end } });
    }
    // Sometimes the model writes the husband's as an order of its own. The words are on the slip already, with the medicine they are about.
    for (const m of [...medicines]) if (m.about === "other" && again(m) && handedOn.some((h) => letters(h.m.name) === letters(m.name) && m.quotes.some((q) => within(q, h.at)))) medicines.splice(medicines.indexOf(m), 1);
    // The tray shows the first quote, so it says who the medicine is for and not only its name.
    for (const m of medicines) if (m.about === "other") m.quotes.sort((a, b) => Number(names(b)) - Number(names(a)));
    return handedOn;
    /** The same medicine as one ordered for the patient. */
    function again(m: ProposedMedicine) {
      return orders.some((o) => o.m !== m && !o.m.about && letters(o.m.name) === letters(m.name));
    }
    function within(q: Quote, s: Span) {
      return q.segmentId === s.segmentId && q.start! < s.end && s.start < q.start! + q.quote.length;
    }
    function names(q: Quote) {
      return recipients(q.quote).some((f) => f.kind !== "them");
    }
    function handsOnly(g: At) {
      const rest = slice(g.words).quote.slice(g.span.end - g.span.start);
      return handsOn(rest) || /^\s*(?:too|also|as well)\s*$/i.test(rest);
    }
    function showWords(m: ProposedMedicine, { words: s, span }: At) {
      // "Aap dono" is two people and never both sides.
      const side = m.side && taken.get(m)!.find((x) => slice(x).quote === m.side);
      if (side && side.segmentId === span.segmentId && side.start >= span.start && side.end <= span.end) m.side = null;
      const words = slice(s).quote.replace(/[\s.,;!।]+$/u, "");
      if ((m.instructions ?? []).some((n) => letters(n).includes(letters(words)))) return;
      const at = { ...s, end: s.start + words.length };
      m.instructions = [...(m.instructions ?? []).filter((n) => !letters(words).includes(letters(n))), words];
      taken.get(m)!.push(at);
      if (!m.quotes.some((q) => q.segmentId === at.segmentId && q.start! <= at.start && at.end <= q.start! + q.quote.length)) m.quotes.push(slice(at));
    }
  }

  function toMedicine(given: WireMedicine, index: number): ProposedMedicine | null {
    const spans = findSome(given.q);
    if (!spans.length) return null;
    // "Ascoril 10 ml" with the 10 ml as its strength: a spoonful is an amount.
    const spoon = /^ (\d+(?:\.\d+)?) ml $/.exec(plain(given.strength ?? ""));
    if (spoon && !given.amount && Number(spoon[1]) <= 30) given = { ...given, amount: given.strength, strength: null };
    const answer = newDose(given, spans);
    const m = answer ? { ...given, act: "change" as const, was: answer.was ?? given.was, ...answer.now } : retimed(given, [...spans].sort(inOrder).map((s) => slice(s).quote));

    /**
     * A field must be in the order's own words, or at least on the same line, which then joins the evidence.
     * Only a name may come from further away. A number from another line could belong to another medicine.
     */
    const place = (value: string | null | undefined, what: string): Span | null => {
      if (!value?.trim()) return null;
      // A changed medicine quotes the old value and the new one, and the later is the one that counts.
      const from = m.act === "change" && what !== "previously" ? [...spans].sort((a, b) => inOrder(b, a)) : spans;
      const inside = from.map((s) => locateIn(value, s, texts)).find((s) => s !== null) ?? from.map((s) => sameWords(value, s, texts)).find((s) => s !== null);
      if (inside) return m.act === "change" && what === "timing" ? apartFrom(inside, from) : inside;
      // The model often skips a number in the middle: "roz raat ko" for "roz ek raat ko", "Augmentin Duo" for "Augmentin 625 Duo".
      const loose = (what === "timing" || what === "name") && spans.map((s) => locateIn(value, s, texts, 1)).find((s) => s !== null);
      if (loose) return loose;
      // A strip prints the name, the ingredient and the strength on lines of their own.
      const near = (l: Line, s: Span) => l === lineOf(s) || (l.segment.source === "photo" && l.segment.id === s.segmentId && Math.abs(l.no - (lineOf(s)?.no ?? -9)) <= 2);
      const own = lines.filter((l) => spans.some((s) => near(l, s)));
      const alone = what === "form" ? lines.find((l) => spans.some((s) => (lineOf(s)?.no ?? -9) - l.no === 1) && letters(l.text) === letters(value)) : undefined;
      const outside = own.map((l) => lineSpan(value, l)).find((s) => s !== null) ?? (alone ? whole(alone) : null) ?? (what === "name" ? locate(value, lines, own[0]?.no) : null);
      // The next patient's "syrup" is not borrowed from this one's.
      if (outside && isLater(outside) !== isLater(spans[0])) return null;
      if (outside) spans.push(outside);
      else dropped.push({ what, words: value });
      return outside;
    };
    /** "Subah" also stands inside the old "subah shaam", so it grows to "sirf subah", which can only be the new one. */
    const apartFrom = (at: Span, all: Span[]): Span => {
      const said = slice(at).quote;
      if (all.every((s) => readTiming(slice(s).quote) === readTiming(said))) return at;
      const home = all.find((s) => s.segmentId === at.segmentId && s.start <= at.start && at.end <= s.end);
      const text = texts.get(at.segmentId)!.text;
      const elsewhere = (s: Span) => all.some((o) => o !== home && locateIn(slice(s).quote, o, texts));
      let wide = at;
      while (home && elsewhere(wide) && wide.start > home.start) wide = { ...wide, start: home.start + text.slice(home.start, wide.start).trimEnd().search(/\S+$/) };
      // "Kar do raat ko" must not turn into two at night.
      const added = plain(slice(wide).quote).replace(plain(said).trim(), "");
      return elsewhere(wide) || /\d/.test(added) ? at : wide;
    };
    const field = (value: string | null | undefined, what: string) => {
      const at = place(value, what);
      if (!at) return null;
      // "Khaali pet mat lena" is the opposite of "khaali pet", so it is kept whole and never as the value.
      const no = what === "food" || what === "timing" ? forbidden(texts.get(at.segmentId)!.text, at) : null;
      if (no) notes.push({ ...at, ...no });
      else used.push(at);
      return no ? null : slice(at).quote;
    };

    /** The model tidied the name into one nobody said. The order stays, under the words that were said. */
    function nameless(): Span | null {
      if (!["start", "continue", "change", "stop"].includes(m.act) || !(m.strength || m.timing || m.duration) || (repeated && spans.some((s) => s.segmentId === repeated.segmentId && s.start < repeated.end && repeated.start < s.end))) return null;
      const known = [m.strength, m.form, m.amount, m.timing, m.food, m.duration, m.condition].flatMap((v) => (v ? spans.map((s) => locateIn(v, s, texts)) : [])).filter((s) => s !== null);
      for (const s of [...spans].sort(inOrder)) {
        const at = nameLeft(texts.get(s.segmentId)!.text, s, known.filter((k) => k.segmentId === s.segmentId));
        if (at) return { segmentId: s.segmentId, ...at };
      }
      return null;
    }
    const named = place(m.name, "name") ?? nameless();
    if (!named) return null;
    namedAt.push(named);
    const used: Span[] = [named];
    const notes: Span[] = [];
    const order = [...spans].sort(inOrder)[0];
    const [strengthAt, timingAt] = [place(m.strength, "strength"), place(m.timing, "timing")];
    const noTiming = timingAt && forbidden(texts.get(timingAt.segmentId)!.text, timingAt);
    if (noTiming) notes.push({ ...timingAt, ...noTiming });
    used.push(...[strengthAt, noTiming ? null : timingAt].filter((s) => s !== null));
    const tidy = tidyName(named, strengthAt, noTiming ? null : timingAt, texts);
    const { name, strength } = tidy;
    let { timing } = tidy;
    const fields = {
      strength,
      form: field(m.form, "form"),
      amount: field(m.amount, "amount"),
      timing,
      food: field(m.food, "food"),
      duration: field(m.duration, "duration"),
      condition: field(m.condition, "condition"),
      route: field(m.route, "route"),
      side: field(m.side, "side"),
      previously: field(m.was, "previously"),
    };
    const steps = (m.steps ?? []).flatMap((s) => {
      const span = cite(s.q);
      if (!span) return [];
      const part = (v: string | null | undefined) => {
        const hit = v?.trim() ? locateIn(v, span, texts) : null;
        return hit && slice(hit).quote;
      };
      const step = { amount: part(s.amount), timing: part(s.timing), duration: part(s.duration), quote: slice(span) };
      // "Hafte mein" and "ek" are once a week together, and nothing apart.
      const often = step.amount && step.timing && !readTiming(step.timing) && [`${step.timing} ${step.amount}`, `${step.amount} ${step.timing}`].map((w) => locateIn(w, span, texts)).find((x) => x !== null);
      if (often && readTiming(slice(often).quote)) Object.assign(step, { timing: slice(often).quote, amount: null });
      // "Then stop" is the end of the course, not a step in it.
      return step.amount || step.timing ? [step] : [];
    });

    if (m.act === "mention") return null;
    // "Then weekly four" and "one BD day 3 and 4" hold a length no field can read, so the whole of the later part is shown as said.
    if (steps.some((s) => s.duration && !readDuration(s.duration))) {
      const at = steps.map((s): Span => ({ segmentId: s.quote.segmentId, start: s.quote.start!, end: s.quote.start! + s.quote.quote.length }));
      if (at.every((s) => s.segmentId === at[0].segmentId)) notes.push({ segmentId: at[0].segmentId, start: Math.min(...at.map((s) => s.start)), end: Math.max(...at.map((s) => s.end)) });
      else notes.push(...at);
      steps.length = 0;
    }
    const course = courseIn(spans);
    if (course.length > steps.length) steps.splice(0, steps.length, ...course);
    // "For the shoulder pain" is why, not "only if needed".
    const why: Span[] = [];
    if (fields.condition && isReason(fields.condition, timing)) {
      const at = place(m.condition, "condition");
      if (at) why.push(at);
      fields.condition = null;
    }
    for (const n of m.note ?? []) {
      const at = place(n, "note") ?? locate(n, lines.filter((l) => spans.some((s) => Math.abs((lineOf(s)?.no ?? -9) - l.no) <= 2)));
      if (!at || !(tells(slice(at).quote) || readTiming(slice(at).quote) || pointsBack(slice(at).quote)) || used.some((u) => u.segmentId === at.segmentId && u.start <= at.start && at.end <= u.end)) continue;
      // "Once." and then "At bedtime." is one time a day, at bedtime.
      if (timing && ONCE.test(plain(timing)) && readTiming(slice(at).quote)) {
        timing = fields.timing = slice(at).quote;
        used.push(at);
      } else (isReason(slice(at).quote, timing) ? why : notes).push(at);
      if (!spans.some((s) => s.segmentId === at.segmentId && s.start <= at.start && at.end <= s.end)) spans.push(at);
    }
    const must: Span[] = [];
    // "5 days before that" points at the operation in the sentence before, and means nothing without it.
    for (const at of [...notes, ...spans]) {
      const i = said.findIndex((x) => x.span.segmentId === at.segmentId && x.span.start <= at.start && at.start < x.span.end);
      const before = said[i - 1];
      if (i < 1 || !pointsBack(slice(at).quote) || pointsBack(before.text) || /[?？]\s*$/.test(before.text) || isLater(before.span) || !/(?<!\p{L})(?:that|it|this|same|then|usse|us ?se|uske|us din|adhukku|athukku|the day)(?!\p{L})|उस|அத/iu.test(slice(at).quote)) continue;
      const names = allNames.some((n) => n.segmentId === before.span.segmentId && n.start >= before.span.start && n.start < before.span.end);
      if (names || must.some((x) => x.segmentId === before.span.segmentId && x.start === before.span.start)) continue;
      const event = { ...before.span, start: before.span.start + (/^\s*(?:doctor|dr)\s*:\s*/i.exec(before.text)?.[0].length ?? 0), end: before.span.start + before.text.replace(/[\s.।]+$/u, "").length };
      notes.push(event);
      must.push(event);
      if (!spans.some((x) => x.segmentId === event.segmentId && x.start <= event.start && event.end <= x.end)) spans.push(event);
      break;
    }
    // The model says "taking" of half the orders in a dictated note, and those need every check below as well.
    const ordered = m.act === "taking" && isOrdered(m, named, spans);
    const over = exception();
    const second = over ? null : otherStrength();
    // "Telma 40 every morning. If BP goes above 160, take one more": the "if" belongs to the extra one, not to every morning.
    if (fields.condition && m.act !== "stop") {
      const at = place(m.condition, "condition");
      const home = at && said.find((x) => x.span.segmentId === at.segmentId && x.span.start <= at.start && at.start < x.span.end);
      const text = texts.get(at?.segmentId ?? "")?.text ?? "";
      const rest = home && text.slice(at.end, home.span.end);
      const main = noTiming ? null : timingAt;
      const later = rest && (find(plain(rest), "extra|another|ek aur|1 aur|1 more|double|also take|then|phir|to|toh") || THEN.test(rest)) && (numbersIn(rest).length > 0 || readTiming(rest));
      const extra = later && main && !SOS.test(slice(main).quote) && inOrder(main, at) < 0 && !(main.segmentId === at.segmentId && main.end > at.start);
      // "Skip the dose if you skip the meal" must never read as "take it if you skip the meal".
      const clause = at && home ? Math.max(home.span.start, home.span.start + text.slice(home.span.start, at.start).search(/[^,;]*$/)) : 0;
      const not = at && home && LEAVE_OUT.test(text.slice(clause, at.end) + rest);
      // "Add a third dose if BP stays high" and "reduce to BD if he feels sleepy" are later steps as well.
      const step = at && home && main && inOrder(main, at) < 0 && !(main.segmentId === at.segmentId && main.end > clause) && STEP.test(text.slice(clause, at.start));
      if (at && home && (extra || not || step)) {
        fields.condition = null;
        used.splice(used.findIndex((u) => u.segmentId === at.segmentId && u.start === at.start && u.end === at.end), 1);
        const from = (not || step) && !(main && main.segmentId === at.segmentId && main.end > clause) ? clause + (/^\s*/.exec(text.slice(clause))?.[0].length ?? 0) : at.start;
        notes.push({ segmentId: at.segmentId, start: from, end: at.end + rest!.replace(/[\s.।]+$/, "").length });
      }
    }
    /** "Single dose at night" is once, and "at night" alone would be every night with no end. */
    function once() {
      const own = behindName();
      const at = own && onceOnly(slice(own).quote);
      const many = fields.duration ? daysOf(fields.duration) : null;
      if (!own || !at || steps.length || (many !== null && many > 1)) return;
      const words: Span = { segmentId: own.segmentId, start: own.start + at.start, end: own.start + at.end };
      const old = timing ? locateIn(timing, own, texts) : null;
      // Said side by side, the two are one timing.
      const both = old && { segmentId: own.segmentId, start: Math.min(old.start, words.start), end: Math.max(old.end, words.end) };
      const joins = both && both.end - both.start <= old.end - old.start + (words.end - words.start) + 4 && parseTiming(slice(both).quote).value?.kind === "once";
      timing = fields.timing = slice(joins ? both : words).quote;
      notes.splice(0, notes.length, ...notes.filter((n) => !inside(n, words)));
      if (old && !joins && !inside(old, words)) notes.push(old);
      for (const f of ["amount", "duration"] as const) if (fields[f] && onceOnly(fields[f]!)) fields[f] = null;
      used.push(joins ? both : words);
    }
    /** Words that hold a dose of their own go whole to the instructions, and no field may be filled from inside them. */
    function setApart(at: Span, before: Span): void {
      const within = (x: Span | null) => !!x && x.segmentId === at.segmentId && x.start < at.end && at.start < x.end;
      const text = slice(before).quote;
      if (within(timingAt)) timing = fields.timing = null;
      if (within(strengthAt)) fields.strength = null;
      // The strength stands right behind the name, whatever the model took it from.
      fields.strength ??= /^[\s,-]*(\d+(?:\.\d+)?\s*(?:mg|mcg|gm?)?)(?=\s|$)(?!\s*(?:units?|ml|drops?|tabs?|goli))/iu.exec(text)?.[1].trim() ?? null;
      for (const f of ["amount", "food", "duration", "condition", "side", "route", "form"] as const) if (fields[f] && within(place(m[f], f))) fields[f] = null;
      if (!timing) timing = fields.timing = wordsFor(text, readTiming);
      for (const list of [notes, why, used]) list.splice(0, list.length, ...list.filter((x) => x === named || !within(x)));
      steps.splice(0, steps.length, ...steps.filter((x) => !within({ segmentId: x.quote.segmentId, start: x.quote.start!, end: x.quote.start! + x.quote.quote.length })));
      if (timing) {
        const t = locateIn(timing, before, texts);
        if (t) used.push(t);
      }
      notes.push(at);
      must.push(at);
      if (!spans.some((x) => x.segmentId === at.segmentId && x.start <= at.start && at.end <= x.end)) spans.push(at);
    }
    /** From this medicine's name to the next one or the end of the sentence. */
    function behindName(): Span | null {
      const home = said.find((x) => x.span.segmentId === named!.segmentId && x.span.start <= named!.start && named!.start < x.span.end);
      if (!home || m.act === "stop" || (m.act === "taking" && !ordered)) return null;
      // The patient's sentence holds the old dose, so what follows the name there is no part of the order.
      if (answer) return answer.order;
      const follows = allNames.filter((x) => x.segmentId === named!.segmentId && x.start >= named!.end && x.start < home.span.end).sort(inOrder)[0];
      const text = texts.get(named!.segmentId)!.text;
      return { segmentId: named!.segmentId, start: named!.end, end: follows ? beforeVerb(text, named!.end, follows.start) : home.span.end };
    }
    /** "20 units at bedtime, but if the sugar is under 100 take only 14", also when it comes in the next sentence. */
    function exception(): boolean {
      const own = behindName();
      if (!own) return false;
      const words = slice(own).quote;
      const here = exceptionIn(words);
      if (here) {
        setApart({ segmentId: own.segmentId, start: own.start + here.start, end: own.start + here.end }, { ...own, end: own.start + here.start });
        return true;
      }
      const main = !!readTiming(words) && !SOS.test(words);
      const i = said.findIndex((x) => x.span.segmentId === own.segmentId && x.span.start <= own.start && own.start <= x.span.end);
      const last = !allNames.some((x) => x.segmentId === own.segmentId && x.start >= own.end && x.start < said[i].span.end);
      let any = false;
      // "Check your sugar daily" may stand between the order and its exceptions, and there may be two of them.
      for (const after of main && last ? said.slice(i + 1, i + 5) : []) {
        if (isLater(after.span) || allNames.some((x) => x.segmentId === after.span.segmentId && x.start >= after.span.start && x.start < after.span.end)) break;
        // Only words the model took for this medicine, or ones that speak of a dose. "If the swelling grows, stop and come" may be about anything.
        const mine = spans.some((x) => x.segmentId === after.span.segmentId && x.start < after.span.end && after.span.start < x.end) || namesDose(after.text);
        const there = mine && !/[?？]\s*$/.test(after.text) ? exceptionIn(after.text, true) : null;
        if (there) setApart({ segmentId: after.span.segmentId, start: after.span.start + there.start, end: after.span.start + there.end }, own);
        any ||= !!there;
      }
      return any;
    }
    /** "Lamitor 50 morning, 100 night": the second strength is shown as said, because one line holds one strength. */
    function otherStrength(): boolean {
      // "Mixtard 20 in the morning and 14 at night" is units, and the page reads both from the timing.
      const own = INSULIN.test(m.name) || /inj|इंजे/i.test(m.form ?? "") ? null : behindName();
      const from = own && strengthAt && inside(strengthAt, { ...own, start: named!.start }) && strengthAt.start < own.start ? { ...own, start: strengthAt.start } : own;
      const two = from && twoStrengths(slice(from).quote);
      if (!two) return false;
      const day: Span = { segmentId: from.segmentId, start: from.start + two.day.start, end: from.start + two.day.end };
      setApart({ segmentId: from.segmentId, start: from.start + two.second.start, end: from.start + two.second.end }, { ...from, end: from.start + two.second.start });
      if (readTiming(slice(day).quote)) timing = fields.timing = slice(day).quote;
      if (fields.food && inside(day, { ...day }) && slice(day).quote.includes(fields.food)) fields.food = null;
      used.push(day);
      return true;
    }
    // "Subah ek, dopahar aadhi, raat ko dedh" is one timing, however the model cut it up. With a part of it in another field, a dose goes missing.
    once();
    // "ORS after every loose stool" is how often to take it, not only if needed.
    if (fields.condition && !timing && /^\s*(?:after (?:every|each)|har|every|each)\s/i.test(fields.condition) && !hasCondition(fields.condition)) {
      timing = fields.timing = fields.condition;
      fields.condition = null;
    }
    // With no timing at all, the model may have put the whole day in the amount.
    if (!timing && !noTiming && fields.amount && PART_OF_DAY.test(fields.amount) && readTiming(fields.amount)) {
      timing = fields.timing = fields.amount;
      fields.amount = null;
    }
    if (timingAt && !noTiming && !steps.length && !over && !second) {
      const amountAt = m.amount ? place(m.amount, "amount") : null;
      const all = wholeDay(timingAt, [...(amountAt ? [amountAt] : []), ...notes], [named, strengthAt]);
      if (all) {
        timing = fields.timing = slice(all).quote;
        // "Do puff subah, do puff raat" is still two puffs each time.
        if (inside(amountAt, all) && !PER_DOSE.test(fields.amount ?? "")) fields.amount = null;
        notes.splice(0, notes.length, ...notes.filter((n) => !inside(n, all)));
        used.push(all);
      }
    }
    // "Twenty minutes before dinner" is more than "before food".
    for (const f of ["timing", "food"] as const) {
      const words = fields[f] && howLongBefore(fields[f]!);
      const at = words ? spans.map((s) => locateIn(words, s, texts)).find((s) => s !== null) : null;
      if (at && !notes.some((n) => inside(at, n))) notes.push(at);
    }
    used.push(...steps.map((s) => ({ segmentId: s.quote.segmentId, start: s.quote.start!, end: s.quote.start! + s.quote.quote.length })));
    if (m.act === "start" && !steps.length) {
      // "BD for seven days", then to the patient "for five days". Models like to keep the later one, which hides the slip.
      const said = { timing: earlierWords(slice(order).quote, timing, readTiming), duration: earlierWords(slice(order).quote, fields.duration, readDuration) };
      const later = spans.find((s) => s !== order && [said.timing && timing, said.duration && fields.duration].some((w) => w && locateIn(w, s, texts)));
      if (later && !CORRECTION.test(between(order, later))) {
        proposal.toldPatient.push({ quotes: [slice(later)], medicineName: name, timing: said.timing && timing, duration: said.duration && fields.duration });
        timing = fields.timing = said.timing ?? timing;
        fields.duration = said.duration ?? fields.duration;
      }
    }
    const addressed = people?.whose.get(index);
    let action: MedicineAction = m.act === "other" && !((pair || people?.next || addressed === "patient") && m.by !== "patient") ? "taking" : m.act === "other" || ordered ? "start" : m.act === "continue" && onlyAnswered(spans) ? "taking" : m.act;
    // The patient's old times and doses are `previously`. In the quotes they would read as part of what the doctor says now.
    // An old strength stays, because the page looks there for "was 10 mg".
    if (answer && (PART_OF_DAY.test(slice(answer.old).quote) || !m.strength)) {
      const kept = spans.flatMap((s) => {
        if (s.segmentId !== answer.old.segmentId || s.end <= answer.old.start || s.start >= answer.old.end) return [s];
        const end = s.start + slice({ ...s, end: Math.max(s.start, answer.old.start) }).quote.replace(/[\s,;:-]+$/u, "").length;
        // "Lantus 18 at night", now 14: the night still holds.
        const tail = slice({ ...s, start: Math.min(s.end, answer.old.end) }).quote;
        const start = s.end - tail.replace(/^[\s,;:-]+/u, "").length;
        return [...(end > s.start ? [{ ...s, end }] : []), ...(/\p{L}/u.test(tail) ? [{ ...s, start }] : [])];
      });
      spans.splice(0, spans.length, ...kept);
    }
    // "Telma chaalis chalu rakhiye" goes on with it, whatever the model called it.
    if (action === "start" && !over && KEEP_ON.test(behindName() ? slice(behindName()!).quote : "")) action = "continue";
    // Two rules the model doesn't get to break: only a doctor orders, and a photo never does.
    const photoOnly = spans.every((s) => texts.get(s.segmentId)!.source === "photo");
    const notDoctor = m.by === "patient" || m.by === "relative";
    if ((DECISIONS.includes(action) || action === "cancelled") && (photoOnly || (notDoctor && m.act !== "taking"))) action = "taking";

    const undo = m.undo ? cite(m.undo) : null;
    const line: ProposedMedicine = {
      quotes: merged(spans).map(slice),
      action,
      name,
      ...(m.act === "other" && action === "taking" ? { about: "other" as const } : addressed && addressed !== "patient" && !isLater(named) ? { about: addressed } : said.some((x, i) => away[i] && x.span.segmentId === named.segmentId && x.span.start <= named.start && named.start < x.span.end) ? { about: "unclear" as const } : {}),
      ...fields,
      ...(steps.length ? { steps } : {}),
      ...(undo ? { cancelledBy: slice(undo) } : {}),
      ...(notes.length ? { instructions: joined(notes) } : {}),
    };
    if (addressed === "patient") theirs.add(line);
    if (line.about === "other") line.action = "taking";
    taken.set(line, [...used, ...notes, ...why, ...(undo ? [undo] : [])]);
    if (why.length) reasons.set(line, why);
    if (must.length) vital.set(line, must);
    return line;
  }
  /**
   * "Olmin 20 daily" in a doctor's note is an order. It is an old medicine only when the words say so, or when it answers
   * "what do you take?". The model often calls it "taking" when no other word of an order stands beside it.
   */
  function isOrdered(m: WireMedicine, named: Span, spans: Span[]): boolean {
    if (!(m.timing || (m.amount && (m.strength || m.duration)) || (m.strength && m.duration)) || spans.some((s) => texts.get(s.segmentId)!.source === "photo")) return false;
    const i = said.findIndex((x) => x.span.segmentId === named.segmentId && x.span.start <= named.start && named.start < x.span.end);
    if (i < 0) return false;
    // Somebody other than the doctor may be talking.
    const spoken = m.by === "patient" || m.by === "relative";
    if (spoken && said.some((x) => /[?？]\s*$/.test(x.text) || find(plain(x.text), `${FIRST_PERSON}|doctor|sir|madam`))) return false;
    if (/^\s*(?!doctor|dr\b)\p{L}[\p{L} .'-]{1,24}:/iu.test(said[i].text) || said[i].text.endsWith("?")) return false;
    const text = texts.get(named.segmentId)!.text;
    if ([named, ...allNames.filter((n) => n.segmentId === named.segmentId && n.start >= said[i].span.start && n.start < named.start)].some((n) => isOn(text.slice(said[i].span.start, n.start)))) return false;
    for (let j = i; j >= Math.max(0, i - 4); j--) {
      // "Takes no medicines", or "no" to the question.
      if (j < i && find(plain(said[j].text), `${NEGATION}|none|nothing`) && !allNames.some((n) => n.segmentId === said[j].span.segmentId && n.start >= said[j].span.start && n.start < said[j].span.end)) break;
      if (saysTaken(said[j].text) || (j < i && asksWhatTaken(said[j].text))) return false;
      // Back over the medicines listed just before this one, and over a short answer.
      const listed = allNames.some((n) => n.segmentId === said[j].span.segmentId && n.start >= said[j].span.start && n.start < said[j].span.end);
      if (j < i && !listed && said[j].text.split(/\s+/).length > 4) break;
    }
    return true;
  }
  /**
   * "How much are you taking?" "Mixtard 20 in the morning and 14 at night." "Make it 20 morning and 10 night."
   * The last sentence is the order. The one with the name in it is only what it was.
   */
  function newDose(m: WireMedicine, spans: Span[]): { old: Span; order: Span; was: string | null; now: Partial<WireMedicine> } | null {
    if (m.act === "stop" || m.act === "cancelled" || m.act === "other" || m.act === "mention") return null;
    const homeOf = (s: Span) => said.findIndex((x) => x.span.segmentId === s.segmentId && x.span.start <= s.start && s.start < x.span.end);
    // Somebody answers what they take, and it isn't the doctor. The name may be in the question or in the answer.
    const answers = (i: number) => i > 0 && !!said[i] && speaker(i) !== "doctor" && speaker(i - 1) !== "other" && !GOES_ON.test(said[i].text) && (asksDose(said[i - 1].text) || asksWhatTaken(said[i - 1].text) || (/^\s*(?!doctor|dr\b)\p{L}[\p{L} .'-]{1,24}:/iu.test(said[i].text) && saysTaken(said[i].text)));
    const names = spans.map((s) => locateIn(m.name, s, texts)).filter((s) => s !== null);
    const name = names.find((s) => answers(homeOf(s))) ?? names.find((s) => asksDose(said[homeOf(s)]?.text ?? "") && answers(homeOf(s) + 1));
    if (!name) return null;
    const i = answers(homeOf(name)) ? homeOf(name) : homeOf(name) + 1;
    const home = said[i];
    if (setsDose(home.text)) return null;
    const later = said.slice(i + 1, i + 4).find((x) => !isLater(x.span) && speaker(said.indexOf(x)) !== "other" && setsDose(x.text) && !allNames.some((n) => n.segmentId === x.span.segmentId && n.start >= x.span.start && n.start < x.span.end) && !/^\s*(?!doctor|dr\b)\p{L}[\p{L} .'-]{1,24}:/iu.test(x.text));
    if (!later) return null;
    const rest: Span = homeOf(name) === i ? { segmentId: name.segmentId, start: name.end, end: home.span.end } : home.span;
    const before = dayDoses(slice(rest).quote);
    const fresh = dayDoses(later.text);
    // What the model filed as the old dose, or else the doses said there, or the old strength and time.
    const wasAt = (m.was ? locateIn(m.was, rest, texts) : null) ?? (before ? { segmentId: rest.segmentId, start: rest.start + before.start, end: rest.start + before.end } : null);
    if (!wasAt) return null;
    const order: Span = { segmentId: later.span.segmentId, start: later.span.start, end: later.span.end };
    const now: Partial<WireMedicine> = {};
    if (fresh) {
      const words = later.text.slice(fresh.start, fresh.end);
      // The model may have only half of it, or the old one. The whole of the new one stands in the doctor's sentence.
      Object.assign(now, { timing: words, amount: null });
    }
    return { old: wasAt, order, was: slice(wasAt).quote, now };
  }

  /** Who a sentence belongs to, from the last label before it in the same text. Null when nobody is labelled. */
  function speaker(i: number): "doctor" | "other" | null {
    for (let j = i; j >= 0 && said[j].span.segmentId === said[i].span.segmentId; j--) {
      const label = /^\s*(\p{L}[\p{L} .'-]{0,24}):/u.exec(said[j].text)?.[1];
      if (label && !/^(?:rx|adv|advice|imp|dx|hx|c\/o|o\/e|bp|plan|medicines?|medications?|current \p{L}+|eye drops)$/iu.test(label)) return /^(?:doctor|dr|doc)\b/i.test(label) ? "doctor" : "other";
    }
    return null;
  }
  /** "Kaunsi dawai?" "Stamlo 5 roz." "Achha." Nobody has said to go on with it. */
  function onlyAnswered(all: Span[]): boolean {
    // "Achha" and "okay" only say it was heard.
    const spans = all.filter((s) => slice(s).quote.trim().split(/\s+/).length > 2 || GOES_ON.test(slice(s).quote));
    return spans.length > 0 && spans.every((s) => {
      const i = said.findIndex((x) => x.span.segmentId === s.segmentId && x.span.start <= s.start && s.start < x.span.end);
      return i > 0 && asksWhatTaken(said[i - 1].text) && !GOES_ON.test(said[i].text) && !(said[i + 1] && said[i + 1].text.split(/\s+/).length <= 8 && GOES_ON.test(said[i + 1].text));
    });
  }
  /** The timing together with the parts of the day that ended up in other fields. Null when it already has them all. */
  function wholeDay(timing: Span, others: Span[], apart: (Span | null)[]): Span | null {
    const pieces = others.filter((x) => x.segmentId === timing.segmentId && PART_OF_DAY.test(slice(timing).quote) && (PART_OF_DAY.test(slice(x).quote) || inside(x, timing) || Math.abs(x.start - timing.end) < 3 || Math.abs(timing.start - x.end) < 3));
    const all = pieces.reduce((w, x) => ({ ...w, start: Math.min(w.start, x.start), end: Math.max(w.end, x.end) }), timing);
    const words = slice(all).quote;
    const parts = (w: string) => (w.match(new RegExp(PART_OF_DAY, "giu")) ?? []).length;
    const grows = parts(words) > parts(slice(timing).quote) || (parts(words) > 1 && all.end > timing.end);
    return grows && words.length <= 80 && !/[.;!?।]\s/u.test(words) && !LEAVE_OUT.test(words) && !THEN.test(words) && !hasCondition(words) && !apart.some((x) => inside(x, all)) && readTiming(words) ? all : null;
  }
  function inside(x: Span | null, all: Span): boolean {
    return !!x && x.segmentId === all.segmentId && x.start < all.end && all.start < x.end;
  }
  /**
   * The later steps of a course, read from the words: "phir 20 paanch din, phir 10 paanch din". Each length of time ends one.
   * The model sometimes stops after the second.
   */
  function courseIn(spans: Span[]): NonNullable<ProposedMedicine["steps"]> {
    const out: NonNullable<ProposedMedicine["steps"]> = [];
    let begun = false;
    for (const s of said.filter((x) => spans.some((q) => q.segmentId === x.span.segmentId && q.start < x.span.end && x.span.start < q.end))) {
      let from = 0;
      for (const n of numbersIn(s.text).filter((n) => n.kind === "days")) {
        const part = s.text.slice(from, n.end);
        const lead = part.length - part.replace(/^[\s,;]+/, "").length;
        const words = part.slice(lead);
        const dose = numbersIn(words).find((x) => x.kind === "strength" || x.kind === "bare" || x.kind === "amount");
        const timing = wordsFor(words, readTiming);
        const next = THEN.test(words) || /\d\s*(?:mg|mcg|ml|units?|tabs?)\b/i.test(words);
        if (begun && next && (dose || timing) && !COMING.test(words) && !isLater({ ...s.span, start: s.span.start + from }) && !allNames.some((x) => x.segmentId === s.span.segmentId && x.start >= s.span.start + from && x.start < s.span.start + n.end))
          out.push({ amount: dose ? words.slice(dose.start, dose.end) : null, timing, duration: words.slice(n.start - from - lead, n.end - from - lead), quote: { segmentId: s.span.segmentId, quote: words, start: s.span.start + from + lead } });
        begun = true;
        from = n.end;
      }
    }
    return out;
  }
  /** Each stretch once, in the order said, with overlapping ones joined. */
  function merged(at: Span[]): Span[] {
    const out: Span[] = [];
    for (const s of [...at].sort(inOrder)) {
      const last = out.at(-1);
      if (last && last.segmentId === s.segmentId && s.start <= last.end) last.end = Math.max(last.end, s.end);
      else out.push({ ...s });
    }
    return out;
  }
  function joined(at: Span[]): string[] {
    return merged(at).map((s) => slice(s).quote);
  }

  /**
   * "Keep taking it, but 80" is a change, whatever the model called it. Compares today's value with the one said earlier
   * for the same medicine. `taken` is the patient's own line for it, when there is one.
   */
  function newValue(m: ProposedMedicine, taken?: ProposedMedicine): ProposedMedicine {
    if (!["continue", "change", "start"].includes(m.action) || m.previously) return m.previously && m.action === "continue" && differs(m, m.previously) ? { ...m, action: "change" } : m;
    const now = m.quotes.at(-1)!;
    const earlier = m.quotes.slice(0, -1).map((q) => q.quote);
    const instead = /(?:instead of|in place of|rather than)\s+([^,.;]+)/i.exec(now.quote)?.[1].trim();
    const was =
      earlierStrength(m) ??
      (taken?.strength && differs(m, taken.strength) ? taken.strength : null) ??
      // "Metformin kitni?" "500 do baar." The number stands without the name.
      earlier.filter((q) => !pattern(m.name)?.test(q)).map((q) => /^\s*(\d+(?:\.\d+)?(?:\s*(?:mg|mcg))?)\b/i.exec(q)?.[1]).find((n) => n && Number.parseFloat(n) >= 5 && differs(m, n)) ??
      (m.amount && /\d/.test(plain(m.amount)) ? earlier.map((q) => earlierNumber(q, m.amount!)).find((n) => n !== null) : null) ??
      (instead && m.timing && readTiming(instead) && instead !== m.timing ? instead : null);
    const fromTo = /\bfrom\s+(\d+(?:\.\d+)?\s*(?:mg|mcg|units?|ml)?)\s+to\s+\d/i.exec(now.quote)?.[1].trim();
    // "Usko 1000 kar dete hain" is a change even when nobody can say from what.
    if (m.action === "continue" && !was && CHANGED.test(now.quote) && !SAME.test(now.quote)) return { ...m, action: "change", previously: fromTo ?? null };
    // A start is only a change when the patient was already on it.
    if (!was || (m.action === "start" && !taken)) return m;
    return { ...m, action: "change", previously: was };
  }
  /** The strength said right after this name before today's one was, or "instead of 25" right after it. */
  function earlierStrength(m: ProposedMedicine): string | null {
    if (!m.strength) return null;
    const now = m.quotes.at(-1)!;
    const re = pattern(m.name);
    for (const l of lines) {
      if (l.segment.source === "photo" || isLater(whole(l)) !== isNext(m)) continue;
      const hit = re?.exec(l.text);
      if (!hit) continue;
      const rest = l.text.slice(hit.index + hit[0].length);
      const number = numbersIn(rest).find((n) => n.kind === "strength" || n.kind === "bare" || n.kind === "amount");
      // The whole number as said, so "five hundred" is never an earlier "five". "One drop" and "0.5%" are no strength in mg at all.
      const said = number && number.start <= 4 ? rest.slice(number.start, number.end).trim() : "";
      const counts = number && (number.kind === "amount" || /^\s*(?:%|percent|drops?|puffs?|tablets?|tabs?|caps?\p{L}*|times|goli\p{L}*|spoons?|years?|saal|din|days?|weeks?|months?|kg|kilo\p{L}*)(?!\p{L})/iu.test(rest.slice(number.end)));
      const words = said && !counts && !/%|percent/i.test(`${said}${m.strength}`) ? said : undefined;
      const instead = /(?:instead of|ki jagah|in place of|not)\s+(\d+(?:\.\d+)?\s*(?:mg|mcg)?)/i.exec(rest)?.[1].trim();
      for (const w of [words, instead]) if (w && differs(m, w) && (w === instead || l.segment.id !== now.segmentId || l.start + hit.index <= now.start!)) return w;
    }
    return null;
  }
  /** "Subah shaam leta hoon", then "ab sirf subah": fewer times a day is a change too, even when the model says "continue". */
  function retimed(m: WireMedicine, quotes: string[]): WireMedicine {
    if (m.act !== "continue" || quotes.length < 2) return m;
    const [was, now] = [wordsFor(quotes[0], readTiming), wordsFor(quotes.at(-1)!, readTiming)];
    // More than six a day is a number of units or drops, which the amount covers.
    const often = (w: string) => Number(readTiming(w));
    return was && now && often(was) <= 6 && often(now) <= 6 && often(was) !== often(now) ? { ...m, act: "change", was: m.was ?? was, timing: now } : m;
  }
  function differs(m: ProposedMedicine, was: string): boolean {
    const [a, b] = [parseStrength(m.strength ?? ""), parseStrength(was)];
    return !!a && !!b && a.amounts[0] !== b.amounts[0];
  }

  /** Everything said after the order up to the end of the line that seems to change it. */
  function between(order: Span, later: Span): string {
    const from = lines.findIndex((l) => l === lineOf(order));
    const to = lines.findIndex((l) => l === lineOf(later));
    return lines.slice(from, to + 1).map((l, i) => (i === 0 ? l.text.slice(order.end - l.start) : l.text)).join("\n");
  }

  // "No smoking, no oily food" is one piece of advice, so half of it can't be filed as "doesn't smoke".
  for (const f of reply.history.filter((h) => h.absent && h.by === "doctor")) {
    const [at] = findAll(f.q).map((s) => said.find((x) => x.span.segmentId === s.segmentId && x.span.start <= s.start && s.start < x.span.end));
    const told = at && reply.advice.some((a) => findAll(a.q).some((s) => s.segmentId === at.span.segmentId && at.span.start <= s.start && s.start < at.span.end));
    if (!told) continue;
    reply = { ...reply, history: reply.history.filter((h) => h !== f), advice: [...reply.advice, { q: f.q, t: `No ${f.t[0].toLowerCase()}${f.t.slice(1)}` }] };
  }
  const overlaps = (a: Quote, b: Quote) => a.segmentId === b.segmentId && a.start! < b.start! + b.quote.length && b.start! < a.start! + a.quote.length;
  const current = proposal.medicines.filter((m) => m.action === "taking" || m.action === "continue" || m.action === "change");

  // "She has fever for three days", with nobody but the doctor talking, was not said by a relative.
  const alone = !said.some((x) => /[?？]\s*$/.test(x.text) || find(plain(x.text), `${FIRST_PERSON}|${RELATIONS}|doctor|doctor saab|dr|sir|madam|namaste|hello|vanakkam|டாக்டர்|डॉक्टर|he's|she's|he was|she was|husband|wife|son|daughter|unko|inko|isko|usko|unhe|inhe|ise|use|उनको|इनको|इसको|उसको|उन्हें|इन्हें`));
  for (const section of ["complaints", "history", "allergies", "findings", "diagnosis"] as const) {
    for (const f of reply[section]) {
      const quotes = findSome(f.q).map(slice);
      if (!quotes.length || !f.t.trim()) continue;
      const spoken = quotes.map((q) => wholeWords(q));
      if (onlyPosing(spoken)) {
        dropped.push({ what: section, words: f.t });
        continue;
      }
      // "On Telma 40" is already a medicine line.
      if (section === "history" && /^(on|taking|takes|currently)\b/i.test(f.t.trim()) && current.some((m) => m.quotes.some((q) => quotes.some((x) => overlaps(q, x))))) continue;
      // "2 months" on its own is the length of the problem before it.
      const before = proposal[section].at(-1);
      if (section === "complaints" && before?.present && /^(?:for |since )?\d+ (?:day|week|month|year)s?$/i.test(f.t.trim())) {
        if (lengthOf(before.text) === null) Object.assign(before, { text: `${before.text}, ${f.t.trim()}`, quotes: [...before.quotes, ...quotes] });
        continue;
      }
      const fact: ProposedFact = { quotes, text: sayTime(f.t.trim(), quotes.map((q) => q.quote)), present: !f.absent, about: f.who ?? "patient", saidBy: alone && f.by === "relative" ? "doctor" : f.by };
      let place: Section = section;
      if (section === "findings" || section === "diagnosis") {
        // Only the doctor examines and diagnoses, and only by saying so. "Does it hurt here?" and "yes" are the patient's story.
        const photo = quotes.every((q) => texts.get(q.segmentId)!.source === "photo");
        const theirs = f.by === "patient" || f.by === "relative" || photo;
        // "Ringworm hai", said after a look, names the illness.
        if (section === "findings" && isIllness(fact.text)) place = "diagnosis";
        if (theirs || !states(spoken)) place = section === "findings" && !photo && !/\d/.test(fact.text) ? "complaints" : "history";
      }
      // A clinical word nobody said is taken out. The doctor's own words take its place, and a yes or no has none.
      if (unsaid(fact.text, spoken)) {
        dropped.push({ what: section, words: f.t });
        if (!states(spoken)) continue;
        fact.text = quotes.map((q) => q.quote.trim()).join(". ");
      }
      if (place === "complaints" && section === "findings" && proposal.complaints.some((c) => c.present && /pain|ache|hurt|sore/i.test(c.text)) && /pain|ache|hurt|sore/i.test(fact.text)) continue;
      if (place === "complaints" && fact.present) fact.text = bothLengths(notTheCourse(fact));
      // The wife says sulfa gave a rash, the husband says no. That is a question for the doctor, never "no allergy".
      // "Woh allergy nahi hoti", says the doctor, so it is something that happened and not an allergy.
      if (section === "allergies" && fact.present && (deniedAfter(quotes) || isSideEffect(spoken.join(" . ")))) place = "history";
      // The daughter says "Mummy ko", and Mummy is the one the medicine is for.
      if (section === "allergies" && fact.about === "other" && isPatients(spoken.join(" "))) fact.about = "patient";
      const reaction = section === "allergies" && f.absent && quotes.find((q) => saysReaction(q, lines));
      if (reaction) Object.assign(fact, { text: reaction.quote, present: true, about: "unclear" });
      // The tray shows the first quote, which should be what was claimed and not the question before it.
      if (fact.about === "unclear") fact.quotes = [...quotes].sort((a, b) => Number(!saysReaction(a, lines)) - Number(!saysReaction(b, lines)));
      proposal[place].push(fact);
    }
    // "I have asthma, Papa doesn't" read as both yes and no. The yes belongs to whoever said "I".
    for (const f of proposal[section]) {
      if (!f.present || f.about !== "patient" || !proposal[section].some((o) => !o.present && letters(o.text) === letters(f.text))) continue;
      f.about = f.quotes.some((q) => find(plain(q.quote), FIRST_PERSON)) ? "other" : "unclear";
    }
  }
  for (const f of reply.tests) {
    const quotes = findSome(f.q).map(slice);
    if (!quotes.length || !f.t.trim()) continue;
    const test: ProposedFact = { quotes, text: f.t.trim(), present: true, about: "patient", saidBy: "doctor" };
    const spoken = quotes.map((q) => wholeWords(q)).join(" ");
    if (!namesTest(spoken)) {
      dropped.push({ what: "tests", words: f.t });
      // "Rule out dengue" names an illness the doctor has in mind, not a test.
      const doubt = doubtOf(test.text, spoken);
      if (doubt) {
        const illness = letters(doubt.replace(/^(Rule out|Possible) /, ""));
        if (!proposal.diagnosis.some((d) => letters(d.text).includes(illness))) proposal.diagnosis.push({ ...test, text: doubt });
        continue;
      }
      test.text = quotes.map((q) => q.quote.trim()).join(". ");
    }
    proposal.tests.push(test);
  }
  for (const f of reply.advice) {
    const quotes = findSome(f.q).map(slice);
    if (!quotes.length || !f.t.trim()) continue;
    // "Keep taking the BP medicines" and "stop Brufen" are already medicine lines too.
    const lineFor = (action: MedicineAction) => proposal.medicines.filter((m) => m.action === action).flatMap((m) => m.quotes);
    const kept = [...lineFor("continue"), ...(repeated ? [slice(repeated)] : [])];
    const repeats = (words: RegExp, from: Quote[]) => words.test(f.t) && quotes.every((x) => from.some((q) => overlaps(q, x)));
    if (repeats(KEEP_TAKING, kept) || repeats(STOP_TAKING, lineFor("stop"))) continue;
    const spoken = quotes.map((q) => withSign(q).trim());
    // "No beer" may not become "Beer", so when the English lost a "no", the doctor's own words stand.
    const plainWords = lostNo(f.t, spoken.join(" ")) ? spoken.join(". ") : f.t.trim();
    const text = withoutMedicines(plainWords, quotes);
    if (text) proposal.advice.push({ quotes, text, present: true, about: "patient", saidBy: "doctor" });
  }

  // "Husband ko bhi de dena" is on the slip as something to do, with the medicine it is about.
  for (const { m, at } of handedOn) {
    const q = slice({ ...at, end: at.start + slice(at).quote.replace(/[\s.,;!।]+$/u, "").length });
    if (!proposal.advice.some((f) => f.quotes.some((x) => overlaps(x, q)))) proposal.advice.push({ quotes: [q], text: `${m.name}: ${q.quote}`, present: true, about: "patient", saidBy: "doctor" });
    // Not on the line as well, if the model had already put it there.
    const line = proposal.medicines.find((x) => taken.get(x) === taken.get(m));
    const rest = (line?.instructions ?? []).filter((n) => !letters(q.quote).includes(letters(n)) && !letters(n).includes(letters(q.quote)));
    if (line) line.instructions = rest.length ? rest : undefined;
  }

  // Someone sent to a surgeon or for admission must see that first, and it may not depend on the model.
  for (const x of said) {
    if (isLater(x.span) || /[?？]\s*$/.test(x.text) || !(refers(x.text) || comesBackSooner(x.text))) continue;
    const covered = [...proposal.advice, ...proposal.tests, ...proposal.history].some((f) => f.quotes.some((q) => overlaps(q, slice(x.span))) && (!refers(x.text) || refers(f.text) || refers(f.quotes.map((q) => q.quote).join(" "))));
    if (!covered) proposal.advice.push({ quotes: [slice(x.span)], text: x.text.replace(/^(?:doctor|dr)\s*:\s*/i, "").replace(/[.।]+$/, ""), present: true, about: "patient", saidBy: "doctor" });
  }
  proposal.advice.sort((a, b) => Number(refers(b.quotes.map((q) => wholeWords(q)).join(" "))) - Number(refers(a.quotes.map((q) => wholeWords(q)).join(" "))));

  /** The doctor calls it no allergy within the next three sentences. */
  function deniedAfter(quotes: Quote[]): boolean {
    const i = said.findLastIndex((x) => quotes.some((q) => overlaps(q, slice(x.span))));
    return said.slice(i, i + 4).some((x) => deniesAllergy(x.text));
  }
  /** Whether the relation named in these words is the one being treated: "Mummy ke liye", or only ever spoken about as "Mummy ko". */
  function isPatients(words: string): boolean {
    const who = find(plain(words), RELATIONS)?.[0];
    if (!who || find(plain(words), FIRST_PERSON)) return false;
    return said.some((x) => !quotesOnly(x.text, words) && find(plain(x.text), `${who} (?:ke liye|ko|ki|ka|ke|के लिए|को)|for ${who}|${who}'s`));
  }

  /** "🚫 mutton" quoted as "mutton" gets its sign back. */
  function withSign(q: Quote): string {
    return `${/(?:🚫|❌|⛔|✖|🙅)\uFE0F?\s*$/u.exec(texts.get(q.segmentId)!.text.slice(0, q.start))?.[0] ?? ""}${q.quote}`;
  }

  /** The words of a quote, out to the ends of the sentence it was cut from. */
  function wholeWords(q: Quote): string {
    const text = texts.get(q.segmentId)!.text;
    const parts = said.filter((x) => x.span.segmentId === q.segmentId && x.span.start < q.start! + q.quote.length && q.start! < x.span.end);
    return parts.length ? text.slice(Math.min(q.start!, parts[0].span.start), Math.max(q.start! + q.quote.length, parts.at(-1)!.span.end)) : q.quote;
  }

  /** "Small sips of ORS" is how to take a medicine that already has its line. A warning about one stays as advice. */
  function withoutMedicines(text: string, quotes: Quote[]): string {
    // "If sugar is above 150, increase Lantus by 2 units" says nothing once its second half is gone.
    if (/\b(?:if|when|unless)\b/i.test(text)) return text;
    // "Do not take iron and calcium together" with the calcium taken out says not to take iron.
    if (/\b(?:not|never|no|avoid|don't|without)\b/i.test(text) && (TOGETHER.test(text) || BETWEEN.test(text) || quotes.some((q) => TOGETHER.test(wholeWords(q))))) return text;
    const parts = text.split(/\s*[,;+]\s*|\s+and\s+/i);
    const rest = parts.filter((part) => {
      if (/\b(avoid|not|no|never|don't|without|instead|unless|until|only|before|with|teacher|school|store|carry|shake|rinse|minutes?|hours?|keep(?! taking))\b/i.test(part)) return true;
      const line = proposal.medicines.find((m) => (m.action === "start" || m.action === "continue" || m.action === "change") && letters(m.name).length > 2 && letters(part).includes(letters(m.name)));
      // Its words join the line, so anything the line didn't take from them is still in sight.
      if (line) line.quotes.push(...quotes.filter((q) => !line.quotes.some((x) => overlaps(x, q))));
      return !line;
    }).filter((part, _, all) => all.length === parts.length || !readTiming(part) || conceptsIn(part).length > 0);
    const left = rest.join(", ");
    return rest.length === parts.length ? text : left && left[0].toUpperCase() + left.slice(1);
  }

  /** "Emeset TDS for vomiting 2 days": the two days are how long to take it, not how long the vomiting has lasted. */
  function notTheCourse(f: ProposedFact): ProposedFact {
    const course = [...taken.values()].flat().filter((s) => f.quotes.some((q) => overlaps(q, slice(s))) && readDuration(slice(s).quote) && Number(readDuration(slice(s).quote)) === lengthOf(f.text));
    const said = f.quotes.map((q) => q.quote).join(" ");
    return course.length && !/(?<!\p{L})(?:since|se|past|last|ago|से)(?!\p{L})/iu.test(said) ? { ...f, text: f.text.replace(/,?\s*(?:for |since )?\d+(?:\.\d+)? (?:day|week|month|year)s?\b/i, "") } : f;
  }
  /**
   * "Four days", says the patient. "Two", says the son. "Fever four days", says the doctor. When the last sentence that
   * names the problem gives another length than the one the model picked, the page shows both.
   */
  function bothLengths(f: ProposedFact): string {
    const days = lengthOf(f.text);
    const about = conceptsIn(f.text).filter((x) => x.concept.kind === "symptom");
    if (days === null || !about.length) return f.text;
    const others = said.filter(
      (x) =>
        !isLater(x.span) &&
        about.some(({ concept }) => find(plain(x.text), concept.words)) &&
        !/\?\s*$/.test(x.text) &&
        !hasCondition(x.text) &&
        !COMING.test(x.text) &&
        !proposal.medicines.some((m) => m.quotes.some((q) => overlaps(q, slice(x.span)))),
    );
    const last = others.map((x) => ({ ...x, days: lengthSaid(x.text) })).filter((x) => x.days !== null).at(-1);
    if (!last || last.days === days || f.quotes.some((q) => overlaps(q, slice(last.span)))) return f.text;
    return `${f.text} (also heard "${last.text.replace(/[.,?!।]+$/, "")}")`;
  }

  for (const t of reply.told ?? []) {
    const [span] = findAll([t.q]);
    if (!span) continue;
    const line = lineOf(span);
    const part = (v: string | null | undefined) => {
      const hit = v?.trim() ? (locateIn(v, span, texts) ?? locateIn(v, span, texts, 1) ?? (line && lineSpan(v, line))) : null;
      return hit ? slice(hit).quote : null;
    };
    const timing = part(t.timing);
    const duration = part(t.duration);
    if (timing || duration) proposal.toldPatient.push({ quotes: [slice(line && !hasBoth(span, timing, duration) ? whole(line) : span)], medicineName: t.name, timing, duration });
  }

  if (reply.review) {
    const [span] = findAll([reply.review.q]);
    // "Telma 80, one month" is how long to take it. A return visit needs words about coming back.
    const line = span && lineOf(span);
    const inOrderWords = span && proposal.medicines.some((m) => m.quotes.some((q) => overlaps(q, slice(span))));
    const comesBack = span && (COME_BACK.test(slice(span).quote) || (!inOrderWords && !!line && COME_BACK.test(line.text)));
    // The next vaccine is due on its own date, whatever this illness does.
    if (span && vaccineDate(wholeWords(slice(span)))) proposal.advice.push({ quotes: [slice(span)], text: wholeWords(slice(span)).replace(/[.।]+$/, ""), present: true, about: "patient", saidBy: "doctor" });
    // "Repeat TSH after two months" is when to do the test. Nobody asked them to come.
    else if (comesBack && !COMING.test(slice(span).quote) && !SEE_AGAIN.test(slice(span).quote) && namesTest(slice(span).quote)) {
      if (!proposal.tests.some((f) => f.quotes.some((q) => overlaps(q, slice(span))))) proposal.tests.push({ quotes: [slice(span)], text: slice(span).quote.trim(), present: true, about: "patient", saidBy: "doctor" });
    } else if (comesBack && !hasDate(wholeWords(slice(span))) && !hasDate(slice(span).quote)) {
      if (!proposal.advice.some((f) => f.quotes.some((q) => overlaps(q, slice(span))))) proposal.advice.push({ quotes: [slice(span)], text: wholeWords(slice(span)), present: true, about: "patient", saidBy: "doctor" });
    } else if (comesBack) proposal.review = withCondition(slice(span), reply.review.t.trim());
    else if (span) dropped.push({ what: "return visit", words: reply.review.q });
  }
  proposal.review ??= returnVisit(next ? lines.filter((l) => inOrder({ segmentId: l.segment.id, start: l.start, end: l.start }, next) < 0) : lines);

  /** A quote with a few words on each side of it, inside its sentence. */
  function nearWords(q: Quote, n: number): string {
    const whole = wholeWords(q);
    const at = whole.indexOf(q.quote);
    if (at < 0) return whole;
    return [...whole.slice(0, at).trim().split(/\s+/).slice(-n), q.quote, ...whole.slice(at + q.quote.length).trim().split(/\s+/).slice(0, n)].join(" ");
  }
  /** "Come back in 5 days if the fever stays" must never turn into "come back in 5 days". */
  function withCondition(q: Quote, text: string): NonNullable<Proposal["review"]> {
    const whole = wholeWords(q);
    // "Come in a week with the X-ray" is no good without the X-ray.
    const bring = /(?<!\p{L})with\s+(?:the\s+|your\s+|all\s+)?[^.,;?!]{2,40}$/iu.exec(whole.replace(/[\s.।]+$/u, ""))?.[0];
    const brought = bring && !new RegExp(`\\b${bring.split(/\s+/).at(-1)!.replace(/[^\p{L}\p{N}-]/gu, "")}`, "iu").test(text) ? `${text}, ${bring}` : text;
    // Dictated without a full stop, an "if" ten words away belongs to something else.
    const near = nearWords(q, 6);
    // "Do not stop it if you feel tired echo review after six months": in one breath with a test, the "if" is not about coming.
    if (!hasCondition(near) || (namesTest(q.quote) && !hasCondition(q.quote) && !/[,;]/.test(whole) && whole.split(/\s+/).length > 14) || !hasCondition(whole) || whole.split(/\s+/).length > 30) return { quotes: [q], text: brought };
    const start = texts.get(q.segmentId)!.text.indexOf(whole, Math.max(0, q.start! - whole.length));
    const quotes = [start < 0 ? q : { segmentId: q.segmentId, quote: whole, start }];
    // The model left it out, so the doctor's own words say it.
    return { quotes, text: /\b(if|unless|in case)\b/i.test(text) ? text : `${text}, "${whole.replace(/[.।]+$/, "")}"` };
  }
  if (reply.patient) {
    const { name, sex, age, weight, pregnant } = reply.patient;
    const at = findAll(reply.patient.q);
    /** Words that were said, in the quotes or anywhere before the next patient. */
    const spoken = (w: string | null | undefined): Span | null => {
      const hit = w?.trim() ? (at.map((s) => locateIn(w, s, texts) ?? sameWords(w, s, texts)).find((s) => s !== null) ?? locate(w, lines.filter((l) => !isLater(whole(l))))) : null;
      return hit && !isLater(hit) ? hit : null;
    };
    const [nameAt, ageAt, weightAt] = [spoken(name), spoken(age), spoken(weight)];
    const spans = [...at, ...[nameAt, ageAt, weightAt].filter((s): s is Span => s !== null && !at.some((q) => q.segmentId === s.segmentId && q.start <= s.start && s.end <= q.end))].sort(inOrder);
    const quotes = spans.map(slice);
    if (quotes.length) {
      const around = quotes.map((q) => wholeWords(q)).join(" . ");
      proposal.patient = {
        ageYears: ageAt && ageIn(slice(ageAt).quote),
        weightKg: weightAt && isTodays(wholeWords(slice(weightAt)), Math.max(0, wholeWords(slice(weightAt)).indexOf(slice(weightAt).quote))) ? weightIn(slice(weightAt).quote) : null,
        pregnant: pregnant ?? null,
        name: nameAt && nameSaid(slice(nameAt).quote, texts.get(nameAt.segmentId)!.text.slice(0, nameAt.start)),
        sex: sexSaid(sex, around, said.filter((x) => !isLater(x.span)).map((x) => x.text).join(" . ")) ?? (sex ? null : sexIn(around)),
        quotes,
      };
    }
  }
  const ours = said.filter((x) => !isLater(x.span));
  const seen = personIn(ours.map((x) => x.text));
  const who = proposal.patient;
  const gaps = { ...(who.name || !seen.name ? {} : { name: seen.name }), ...(who.sex || !seen.sex ? {} : { sex: seen.sex }), ...(who.ageYears !== null || seen.age === null ? {} : { ageYears: seen.age }), ...(who.weightKg !== null || seen.weight === null ? {} : { weightKg: seen.weight }) };
  if (Object.keys(gaps).length) {
    const from = ours.filter((x) => seen.from.includes(x.text)).map((x) => slice(x.span));
    proposal.patient = { ...who, ...gaps, quotes: [...who.quotes, ...from.filter((q) => !who.quotes.some((x) => overlaps(x, q)))] };
  }
  // "Teesra mahina chal raha hai" filed only as history still has to reach the checks for medicines in pregnancy.
  const expecting = [...proposal.history, ...proposal.complaints].find((f) => f.present && f.about === "patient" && /^(?:she is )?(?:pregnan|\d+ (?:weeks|months) pregnan|currently pregnan)/i.test(f.text));
  if (expecting && proposal.patient.pregnant === null) Object.assign(proposal.patient, { pregnant: true, quotes: [...proposal.patient.quotes, ...expecting.quotes] });
  const first = pair?.person ?? (people?.patient ? { ...people.patient, name: people.patient.label || !people.patient.known ? null : people.patient.name } : null);
  if (first) {
    const { name, age, sex } = first;
    const kg: number | null = "kg" in first ? (first as Person).kg : null;
    const who = proposal.patient;
    const more = { ...(!who.name && name ? { name } : {}), ...(who.ageYears === null && age ? { ageYears: age } : {}), ...(!who.sex && sex ? { sex } : {}), ...(who.weightKg === null && kg ? { weightKg: kg } : {}) };
    const spoken = said.filter((x) => (name && x.text.includes(name)) || (pair && x === said[pair.first])).slice(0, 3).map((x) => slice(x.span));
    if (Object.keys(more).length) proposal.patient = { ...who, ...more, quotes: [...who.quotes, ...spoken.filter((q) => !who.quotes.some((x) => overlaps(x, q)))] };
  }
  leftovers();
  unheard();
  smallFacts();
  return { proposal, dropped };

  /** Puts a leftover in the field it plainly belongs to when that field is empty: "das din", or "ek" beside "roz". */
  function fills(m: ProposedMedicine, at: Span): boolean {
    const words = slice(at).quote;
    const whole = (read: (w: string) => string | null) => read(words) !== null && wordsFor(words, read)!.replace(/[^\p{L}\p{N}]/gu, "").length >= words.replace(/[^\p{L}\p{N}]/gu, "").length - 2;
    if (m.action === "stop" || m.steps) return false;
    // "Raat ko do, subah ek": the night belongs to the timing too.
    const timing = m.timing ? taken.get(m)?.find((s) => slice(s).quote === m.timing) : undefined;
    const amount = m.amount ? taken.get(m)?.find((s) => slice(s).quote === m.amount) : undefined;
    const all = timing && PART_OF_DAY.test(words) ? wholeDay(timing, [at, ...(amount ? [amount] : [])], [taken.get(m)![0]]) : null;
    if (all) {
      m.timing = slice(all).quote;
      if (amount && inside(amount, all) && !PER_DOSE.test(m.amount!)) m.amount = null;
      return true;
    }
    if (!m.duration && whole(readDuration)) return ((m.duration = words), true);
    if (!m.timing && !m.condition && whole(readTiming)) return ((m.timing = words), true);
    if (m.timing && ONCE.test(plain(m.timing)) && whole(readTiming)) return ((m.timing = words), true);
    if (!m.amount && m.timing && /^ (?:0\.5|1|1\.5|2|3) $/.test(plain(words))) return ((m.amount = words), true);
    return false;
  }
  /** A value the line already shows, one that was corrected, or the order said over again. */
  function knownAlready(m: ProposedMedicine, words: string): boolean {
    if (medicines.some((x) => pattern(x.name)?.test(words))) return true;
    const shown = plain([m.strength, m.amount, m.timing, m.duration, m.previously, m.condition, m.side].filter(Boolean).join(" . "));
    const numbers = plain(words).match(/\d+(?:\.\d+)?/g) ?? [];
    if (/^ \d+(?:\.\d+)? $/.test(plain(words))) return true;
    if (numbers.length && numbers.every((n) => find(shown, n)) && !/\b(?:after|baad|pehle|before|max|not|mat|nahi)\b/i.test(words)) return true;
    // "Teen din, nahi paanch din": the first length was taken back.
    const corrected = m.quotes.some((q) => CORRECTION.test(wholeWords(q)));
    if (corrected && ((m.duration && readDuration(words)) || (m.timing && readTiming(words)) || (m.strength && /^ \d+(?:\.\d+)?(?: mg| nahi| not)* $/.test(plain(words))))) return true;
    return /^(?:aankh(?:on)?|eyes?|आँख|கண்)$/iu.test(words) && /eye|drop|aankh/i.test(`${m.form} ${m.side}`);
  }

  /**
   * What the doctor tells somebody to do has to be on the page, even when it is about no medicine line: "wait ten minutes
   * between the two", "the teacher should keep one at school", "wazan kam karna hai".
   */
  function unheard() {
    const facts = () => [...proposal.complaints, ...proposal.allergies, ...proposal.findings, ...proposal.diagnosis, ...proposal.tests, ...proposal.advice];
    for (const x of said) {
      const goal = WEIGHT_GOAL.test(x.text);
      const both = BETWEEN.test(x.text) || (TOGETHER.test(x.text) && !!find(plain(x.text), NEGATION));
      if (isLater(x.span) || /[?？]\s*$/.test(x.text) || !(goal || both || TOLD.test(x.text)) || /^\s*(?!doctor|dr\b)\p{L}[\p{L} .'-]{1,24}:/iu.test(x.text) || (!goal && find(plain(x.text), FIRST_PERSON))) continue;
      const q = slice({ ...x.span, end: x.span.start + x.text.replace(/[\s.।]+$/u, "").length });
      const at = { segmentId: x.span.segmentId, start: x.span.start, end: x.span.end };
      // On each of the two lines it would read as part of a dose.
      if (both) for (const m of proposal.medicines) {
        const rest = (m.instructions ?? []).filter((n) => !letters(q.quote).includes(letters(n)));
        if (rest.length === (m.instructions ?? []).length) continue;
        m.instructions = rest.length ? rest : undefined;
        letGo(m, q);
      }
      // An English version that lost the "together" says the opposite, so the doctor's own words stand.
      if (both) proposal.advice = proposal.advice.filter((f) => !f.quotes.some((y) => overlaps(y, q)) || BETWEEN.test(f.text) || TOGETHER.test(f.text));
      const clause = goal ? WEIGHT_GOAL.exec(x.text)! : null;
      const part = clause ? slice({ segmentId: at.segmentId, start: at.start + clause.index, end: at.start + clause.index + clause[0].length }) : q;
      const covers = (y: Quote) => overlaps(y, part);
      // "Wants to lose weight" is neither a complaint nor history when the doctor is the one who says it.
      if (goal) for (const k of ["complaints", "history"] as const) proposal[k] = proposal[k].filter((f) => !f.quotes.some(covers));
      if (facts().some((f) => f.quotes.some(covers)) || proposal.review?.quotes.some(covers) || (!both && proposal.medicines.some((m) => m.quotes.some(covers)))) continue;
      proposal.advice.push({ quotes: [part], text: part.quote, present: true, about: "patient", saidBy: "doctor" });
    }
  }
  /** What was tried, what a test showed and how bad it is: said in passing, and easy for the model to leave out. */
  function smallFacts() {
    const sections = ["complaints", "diagnosis", "findings", "history", "allergies", "tests", "advice"] as const;
    const home = (x: (typeof said)[number]) => slice({ ...x.span, end: x.span.start + x.text.replace(/[\s.।]+$/u, "").length });
    for (const x of said) {
      if (isLater(x.span) || /[?？]\s*$/.test(x.text)) continue;
      const at = (r: { start: number; end: number }) => slice({ segmentId: x.span.segmentId, start: x.span.start + r.start, end: x.span.start + r.end });
      const patient = /^\s*(?!doctor|dr\b)\p{L}[\p{L} .'-]{1,24}:/iu.test(x.text) || !!find(plain(x.text), FIRST_PERSON);
      const heard = (q: Quote) => sections.some((k) => proposal[k].some((f) => f.quotes.some((y) => overlaps(y, q))));
      const grade = gradeIn(x.text);
      if (grade && !heard(at(grade))) {
        const near = sections.slice(0, 4).flatMap((k) => proposal[k]).find((f) => f.present && f.quotes.some((y) => overlaps(y, home(x))));
        if (near) Object.assign(near, { text: `${near.text}, ${at(grade).quote.toLowerCase()}`, quotes: [...near.quotes, at(grade)] });
        else proposal.history.push({ quotes: [at(grade)], text: at(grade).quote, present: true, about: "patient", saidBy: "doctor" });
      }
      const result = resultIn(x.text);
      if (result && !heard(at(result))) proposal[patient ? "history" : "findings"].push({ quotes: [at(result)], text: at(result).quote.replace(/^\p{Ll}/u, (c) => c.toUpperCase()), present: true, about: "patient", saidBy: patient ? "patient" : "doctor" });
      // "PEFR next visit."
      if (!patient && !result && x.text.split(/\s+/).length <= 6 && SHORT_TEST.test(x.text) && !heard(home(x)) && !proposal.review?.quotes.some((q) => overlaps(q, home(x))) && !proposal.medicines.some((m) => m.quotes.some((q) => overlaps(q, home(x)))))
        proposal.tests.push({ quotes: [home(x)], text: home(x).quote, present: true, about: "patient", saidBy: "doctor" });
      const tried = reply.meds.filter((m) => m.act === "mention" && (m.by === "patient" || m.by === "relative")).flatMap((m) => m.q.map(cited)).find((s) => !!s && s.segmentId === x.span.segmentId && s.start < x.span.end && x.span.start < s.end);
      if (tried && triedIt(x.text) && !heard(slice(tried))) proposal.history.push({ quotes: [slice(tried)], text: slice(tried).quote.replace(/^\s*\p{L}[\p{L} .'-]{1,24}:\s*/u, "").replace(/^\p{Ll}/u, (c) => c.toUpperCase()), present: true, about: "patient", saidBy: "patient" });
    }
  }
  /** "No contact lens till it is better" is advice and no part of the drops, so it stops being evidence for them. */
  function letGo(m: ProposedMedicine, q: Quote) {
    if (m.quotes.length > 1) m.quotes = m.quotes.filter((x) => x.segmentId !== q.segmentId || x.start !== q.start || x.quote !== q.quote);
  }
  /**
   * The model is told to keep every word of an order. When it forgets, this puts the words nothing used on the line,
   * so "after the test dose" is never just gone.
   */
  function leftovers() {
    const facts = [...proposal.complaints, ...proposal.history, ...proposal.allergies, ...proposal.findings, ...proposal.diagnosis, ...proposal.tests, ...proposal.advice];
    const spanOf = (q: Quote): Span => ({ segmentId: q.segmentId, start: q.start!, end: q.start! + q.quote.length });
    const elsewhere = [...facts.flatMap((f) => f.quotes), ...(proposal.review?.quotes ?? []), ...proposal.toldPatient.flatMap((t) => t.quotes), ...proposal.patient.quotes, ...(repeated ? [slice(repeated)] : [])].map(spanOf);
    for (const m of proposal.medicines) {
      if (m.action === "taking" || m.action === "cancelled") continue;
      // Advice that already says it doesn't need saying twice, and "it may make you sleepy" is advice.
      const kept = (m.instructions ?? []).filter((note) => {
        const mine = taken.get(m) ?? [];
        const at = mine.find((s) => slice(s).quote === note) ?? mine.find((s) => slice(s).quote.includes(note) || note.includes(slice(s).quote));
        const q = at && slice(at);
        if (at && (vital.get(m) ?? []).some((v) => v.segmentId === at.segmentId && v.start < at.end && at.start < v.end)) {
          // The same words are not said a second time as advice, where they would name no medicine.
          proposal.advice = proposal.advice.filter((f) => !f.quotes.every((x) => x.segmentId === at.segmentId && x.start! >= at.start && x.start! + x.quote.length <= at.end));
          return true;
        }
        // "Only after the TSH report" stays on the line, even with "TSH" among the tests.
        if (proposal.tests.some((f) => q && f.quotes.some((x) => overlaps(x, q) && x.quote.includes(note))) || proposal.advice.some((f) => q && f.quotes.some((x) => overlaps(x, q) && (note.includes(x.quote) || x.quote.length < note.length * 1.5)))) {
          letGo(m, q!);
          return false;
        }
        if (!isRemark(note) || !q) return true;
        proposal.advice.push({ quotes: [q], text: note, present: true, about: "patient", saidBy: "doctor" });
        return false;
      });
      m.instructions = kept.length ? kept : undefined;
      const why = (reasons.get(m) ?? []).filter((s) => {
        const shown = facts.some((f) => f.quotes.some((q) => overlaps(q, slice(s))));
        if (shown) letGo(m, slice(s));
        return !shown;
      });
      if (m.action === "stop") {
        const pause = (m.instructions ?? []).filter((n) => limits(n) || (vital.get(m) ?? []).some((v) => n.includes(slice(v).quote)));
        m.instructions = pause.length ? pause : undefined;
      } else if (why.length) m.instructions = [...(m.instructions ?? []), ...why.map((s) => slice(s).quote)];
      const mine = taken.get(m) ?? [];
      const name = mine[0];
      // For a medicine that goes on or stops, the patient's own sentence about it is not part of the order.
      const quotes = m.action === "start" ? m.quotes : m.quotes.slice(-1);
      const found: Span[] = [];
      for (const s of said) {
        if (isLater(s.span) || /[?？]\s*$/.test(s.text) || !quotes.some((q) => overlaps(q, slice(s.span)))) continue;
        const inside = (x: Span) => x.segmentId === s.span.segmentId && x.start < s.span.end && s.span.start < x.end;
        const names = namedAt.filter(inside);
        const own = name && inside(name) ? name : null;
        // From this name to the next one. Only the first medicine of a sentence owns the words before it.
        const start = own ? (names.some((n) => n.start < own.start) ? own.start : s.span.start) : names.length ? null : s.span.start;
        if (start === null) continue;
        const after = Math.min(...names.filter((n) => own && n.start > own.start).map((n) => n.start));
        const end = after < s.span.end ? beforeVerb(texts.get(s.span.segmentId)!.text, start, after) : s.span.end;
        const busy = [...proposal.medicines.flatMap((x) => taken.get(x) ?? []), ...elsewhere].filter(inside);
        for (const r of unused(texts.get(s.span.segmentId)!.text, { start, end }, busy, m.action === "start" || m.action === "stop" ? m.action : "other")) {
          const at = { segmentId: s.span.segmentId, ...r };
          if (fills(m, at)) taken.set(m, [...(taken.get(m) ?? []), at]);
          else if (!knownAlready(m, slice(at).quote)) found.push(at);
        }
      }
      if (m.action === "stop") found.splice(0, found.length, ...found.filter((f) => limits(slice(f).quote)));
      if (!found.length) continue;
      taken.set(m, [...mine, ...found]);
      const first = found.find((f) => opensWithIf(slice(f).quote));
      if (first && !m.condition) m.condition = slice(first).quote;
      const rest = found.filter((f) => f !== first || m.condition !== slice(f).quote).map((f) => slice(f).quote);
      for (const r of rest) {
        if (isReason(r, m.timing) && facts.some((f) => f.text && find(plain(f.text), plain(r).trim()))) continue;
        m.instructions = [...(m.instructions ?? []), r];
      }
      for (const f of found) if (!m.quotes.some((q) => overlaps(q, slice(f)))) m.quotes.push(slice(f));
    }
  }
}

const lineSpan = (value: string, line: Line) => {
  const hit = locate(value, [line]);
  return hit && hit.start >= line.start && hit.end <= line.start + line.text.length ? hit : null;
};

/**
 * Models split "Telma 40", "Septran DS" and "Nucoril OD 5" differently from one run to the next.
 * This settles it by where the words sit, so the same order always reads the same way.
 */
function tidyName(name: Span, strength: Span | null, timing: Span | null, texts: Map<string, Segment>) {
  const text = texts.get(name.segmentId)!.text;
  const words = (s: Span | null) => s && texts.get(s.segmentId)!.text.slice(s.start, s.end);
  const follows = (a: Span, b: Span | null) => !!b && a.segmentId === b.segmentId && b.start >= a.end && /^[\s-]*$/.test(text.slice(a.end, b.start));
  let whole = name;
  // "Septran" with strength "DS": letters after a brand are part of its name.
  if (strength && follows(whole, strength) && /^[a-z]{1,5}\d?$/i.test(words(strength)!) && !NUMBER_WORD.test(words(strength)!)) {
    whole = { ...whole, end: strength.end };
    strength = null;
  }
  // "Nucoril OD 5": a code between the brand and its number is usually part of the name, so the timing is left to ask.
  if (timing && strength && follows(whole, timing) && follows(timing, strength) && /^(od|bd)$/i.test(words(timing)!)) {
    whole = { ...whole, end: timing.end };
    timing = null;
  }
  // "Telma 40" as the name: the number at the end is the strength. "Vitamin B 12" is not.
  const tail = !strength && /^(.*\p{L}.*?)\s+(\d+(?:\.\d+)?\s*(?:mg|mcg|g|iu|k|%)?)$/iu.exec(words(whole)!);
  if (tail && !/\bvitamin\b|\bb$/i.test(tail[1])) return { name: tail[1], strength: tail[2], timing: words(timing) };
  return { name: words(whole)!, strength: words(strength), timing: words(timing) };
}

/** "Beti ko Ascoril do. Inko bhi Ascoril do." "Isko bhi lagana" may be about a cream, so it isn't here. */
const THIS_ONE_TOO = /^(?:(?:inko|unko|inhe|unhe|इनको|उनको|इन्हें|उन्हें|(?:give )?(?:him|her))\s+(?:bhi|भी|too|also)|(?:அவருக்கும்|இவருக்கும்|அவங்களுக்கும்|இவங்களுக்கும்))(?![\p{L}\p{M}])/iu;
const TO_YOU = /^\W*(?:aapko|आपको|ungalukku|உங்களுக்கு|for you)(?![\p{L}\p{M}])/iu;
/** "Reena ko ...", "ரீனாவுக்கு ...": spoken of, and not spoken to. */
const SPOKEN_OF = /(?<![\p{L}\p{M}])(?:ko|को|ke liye|के लिए)(?![\p{L}\p{M}])|க்கு(?![\p{L}\p{M}])/iu;
const DUO = /(?<![\p{L}\p{M}])(?:(?:aap|tum) dono|both of you|you both|आप दोनों|तुम दोनों|neenga rendu per\p{L}*|(?:நீங்க )?ரெண்டு பேரும்)(?![\p{L}\p{M}])/iu;
const YOUR_TURN = /(?<![\p{L}\p{M}])(?:(?:ab|haan|अब|हां|हाँ|ippo|இப்போ) (?:aap|आप|neenga|நீங்க) (?:bata\p{L}*|bol\p{L}*|बता[\p{L}\p{M}]*|बोल[\p{L}\p{M}]*|sollunga|சொல்லுங்க)|(?:now|and) (?:you|what about you|your turn)(?: tell me)?(?=\s*[?.!]|$))/iu;
/** "You", "aap", with nobody else named before the medicine. */
const YOU_TAKE = /(?<![\p{L}\p{M}])(?:aap|aapko|tum|tumko|you|neenga|ungalukku|आप|आपको|तुम|நீங்க|நீங்கள்|உங்களுக்கு)(?![\p{L}\p{M}])/iu;

/** "Same", "the rest", "the old ones": these point at the last prescription even when some medicines were named today. */
const SAME_AS_LAST = /(?<!\p{L})(same|baa?ki|wahi|purani|previous|last|all|sab|cst|pichhl\p{L}*)(?!\p{L})|बाकी|वही|पुरानी|पिछल|அதே|பழைய/iu;
const BROUGHT = /(?<!\p{L})(?:brought|bringing|la(?:a)?y[aei]+|le ?(?:kar|ke) aa?y[aei]+|leka?r aa?y[aei]+|kootti\p{L}*|koottit\p{L}*)(?!\p{L})|लाया|लाई|लाए|लायी|लेकर आ|கூட்டி|அழைச்சு/iu;
/** "Sooner if your lips swell": a sign to come back for, that the return date alone would hide. */
const comesBackSooner = (s: string) => /(?<!\p{L})(if|agar|toh?|unless)(?!\p{L})|अगर|तो/iu.test(s) && /(?<!\p{L})(sooner|earlier|before that|immediately|at once|right away|straight away|emergency|hospital|108|turant|pehle hi|(?:pehle|pahle|jaldi) (?:hi )?(?:aa|aana|aaiye|aaiyega|aao|dikhana|dikhaiye|le aana)|seedha|wapas le aana)(?!\p{L})|तुरंत|अस्पताल|(?:पहले|जल्दी) (?:ही )?(?:आ|दिखा)/iu.test(s)
  // "Review after 5 days or SOS": the date is the visit, and this is what else brings them back.
  || (/(?<!\p{L})(?:review|r\/?v|come|see me|follow ?up|aana|aa jana|aaiye|dikhana)(?!\p{L})/iu.test(s) && !!parseReview(s, "2026-01-01").value && plannedPart(s) !== s);
const quotesOnly = (sentence: string, words: string) => words.includes(sentence);
const RELATIONS = "mummy|mamma|maa|mataji|papa|pitaji|dadi|dada|dadaji|nani|nana|beta|bete|beti|bachche|bachchi|baby|मम्मी|माँ|मां|पापा|पिताजी|बेटे|बेटी|amma|appa|paatti|thatha|அம்மா|அப்பா|mother|father|mom|dad|grandmother|grandfather";
const FIRST_PERSON = "mujhe|mujhko|main|mera|meri|mere|i|i've|my|मुझे|मेरा|मेरी|enakku|ennakku|naan|எனக்கு";
const THEN = /(?<!\p{L})(then|phir|fir|uske baad|followed by|after that|next|pinna|apram|appuram)(?!\p{L})|फिर|उसके बाद|அப்புறம்|பிறகு/iu;
const KEEP_TAKING = /\b(continu|keep|same|carry on)/i;
const STOP_TAKING = /^(stop|hold|avoid|discontinue|do not take|don't take)\b/i;

/** Words about coming back, in the three languages. Without one, a length of time belongs to a medicine. */
const COME_BACK =
  /(?<!\p{L})(baad|bad|after|review|rev|rv|r\/?[wv]|follow|f\/?u|come|back|see|visit|return|again|meet|call|phone|within|next|tomorrow|kal|agl[aei]|aa+na|aa?iye(?:ga)?|aa?yiye|aao|aaja\p{L}*|jaana|lekar|leke|la+na|dikh\p{L}*|mil(?:na|te|iye|o|enge)|kaliche?u|kazhichu|vaa?nga|varanum)(?!\p{L})|बाद|आना|आइए|आइये|आओ|आ जा|दिखा|मिल|लेके|लेकर|कल|अगले|கழி|வாங்க|வரணும்|பிறகு|பார்க்க/iu;

/** Someone states a reaction, without a "no" and not as a question. */
function saysReaction(q: Quote, lines: Line[]): boolean {
  const after = lines.find((l) => l.segment.id === q.segmentId)!.segment.text.slice(q.start! + q.quote.length);
  const words = plain(q.quote);
  return !/\?/.test(q.quote) && !/^\s*\?/.test(after) && !!find(words, ALLERGY_WORDS) && !find(words, NEGATION);
}

const COMING = /(?<!\p{L})(aa+na|aa?iye(?:ga)?|aa?yiye|aao|aa jaana|dikhana|dikhaiye(?:ga)?|dikha dena|mil(?:na|te|iye|o)|come back|review|follow.?up|r\/?[wv]|rv|see (?:you|me)|lao|vaa?nga|varanum)(?!\p{L})|आना|आइए|आइये|आओ|आ जा|दिखा|मिल|வாங்க|வரணும்/iu;
const SEE_AGAIN = /(?<!\p{L})(?:check in|report\p{L}* (?:ke saath|leke|lekar)|with (?:the |your )?reports?|come|back|see|visit|meet|show|appointment|return|bring|call|jaana|lekar|leke|dikh\p{L}*|mil\p{L}*)(?!\p{L})|दिखा|मिल|लेकर|பார்க்க/iu;
/** "Rev sos" says to come back and not when. */
const hasDate = (words: string) => !!parseReview(words, "2026-01-01").value || BARE_SPAN.test(words) || /\d|date|agl|next|tomorrow/i.test(words);
const BARE_SPAN = /(?<!\p{L})(haft\p{L}*|mahin\p{L}*|week|month|vaaram|maasam)(?!\p{L})|हफ्त|महीन|வாரம்|மாசம்/iu;
const AFTER = /(?<!\p{L})(baad|bad|after|in|within|mein|kazhichu|kaliche?u|r\/?[wv]|rv|review)(?!\p{L})|बाद|में|கழி/iu;

/**
 * The model sometimes leaves the return visit out, mostly when the same words also ask for a test, and then nothing shows it.
 * So code looks too: the last sentence with a time, "after" and a word for coming. Never a question, never a photo.
 */
function returnVisit(lines: Line[]): Proposal["review"] {
  for (const line of [...lines].reverse()) {
    if (line.segment.source === "photo") continue;
    for (const s of [...line.text.matchAll(/[^.?!।]+(?:\.(?=\d)[^.?!।]*)*[.?!।]?/gu)].reverse()) {
      const words = s[0].trim();
      // "Hafte baad dikhana" gives no number, so the pad asks for the date.
      if (words.endsWith("?") || vaccineDate(words) || !COMING.test(words) || !AFTER.test(words) || !(parseReview(words, "2026-01-01").value || BARE_SPAN.test(words))) continue;
      // In a line dictated without a full stop, "follow up" and "after two months" may be about different things.
      const time = /(?<!\p{L})(?:(?:after|in|within)\s+\S+\s+(?:days?|weeks?|months?)|\S+\s+(?:din|hafte|mahine)\s+(?:baad|mein))(?!\p{L})/iu.exec(words);
      if (time && words.split(/\s+/).length > 14) {
        const around = [...words.slice(0, time.index).trim().split(/\s+/).slice(-6), time[0], ...words.slice(time.index + time[0].length).trim().split(/\s+/).slice(0, 6)].join(" ");
        if (!COMING.test(around)) continue;
      }
      const start = line.start + s.index + (s[0].length - s[0].trimStart().length);
      return { quotes: [{ segmentId: line.segment.id, quote: words, start }], text: words.replace(/[.।]+$/, "") };
    }
  }
  return null;
}

/** Looser, and only used when the model also says the visit ended here. */
const OPENING =
  /(?<!\p{L})(next|token|namaste|namaskar|vanakkam|hello|hi|good (?:morning|afternoon|evening)|aaiye|aao|baith\p{L}*|come|sit|seat|naam|name|kya (?:hua|takleef|problem|dikkat)|bata\p{L}*|bol(?:o|iye)|what (?:brings|happened|is)|sollunga|vaanga|enna)(?!\p{L})|नमस्ते|आइए|बैठिए|बताइए|बोलिए|नाम|क्या हुआ|வணக்கம்|வாங்க|சொல்லுங்க/iu;

/** Words that make a later value a correction and not a slip. */
const CORRECTION = /(?<!\p{L})(no|not|sorry|instead|actually|change|make it|cancel|i mean|scratch|nahi|nahin|matlab|galti|badal\p{L}*|kar (?:do|dete|dijiye|de)|illa|illai|venda|vendam)(?!\p{L})|नहीं|मत|बदल|कर दो|இல்ல|வேண்டாம்/iu;

/** Words that turn a condition round: the medicine is left out when it holds. */
const LEAVE_OUT = /(?<!\p{L})(?:skip|omit|hold|stop|do not (?:take|give|use)|don['’]?t (?:take|give|use)|not to be taken|mat (?:lena|lo|lein|dena|do|khana)|nahi(?:n)? (?:lena|leni|dena|khana)|band (?:kar|kr)\p{L}*)(?!\p{L})|मत (?:लेना|लो|देना)|नहीं (?:लेना|लेनी)|बंद कर|saapidadhinga|vendam|வேண்டாம்|நிறுத்த/iu;
const INSULIN = /insulin|mixtard|lantus|basalog|basaglar|novomix|humalog|actrapid|novorapid|toujeo|tresiba|ryzodeg|levemir|apidra|insugen|humulin|wosulin|glaritus|basugine|insuman|fiasp|insulatard|lispro|aspart|glargine|degludec|इंसुलिन|மிக்ஸ்டார்ட்|இன்சுலின்/iu;
const PER_DOSE = /puff|ml|drop|boond|spoon|chammach|sachet|ड्रॉप|बूंद|चम्मच|पफ/iu;
const WEIGHT_GOAL = /(?<!\p{L})(?:(?:weight|wazan|vajan|vazan)\s+(?:thoda\s+)?(?:kam|ghata\p{L}*)\s+(?:kar|kr)\p{L}*(?:\s+hai)?|(?:reduce|lose)\s+(?:some\s+|your\s+)?weight)(?!\p{L})|(?:वज़न|वजन)\s+(?:थोड़ा\s+)?(?:कम|घटा[\p{L}\p{M}]*)\s+कर[\p{L}\p{M}]*(?:\s+है)?/iu;
/** Names of tests that are never anything else. */
const SHORT_TEST = /(?<!\p{L})(?:pefr|peak flow|iop|spirometry|pft|ecg|echo|cbc|x-?ray|mri|ct scan|usg|ultrasound|tsh|hba1c|lipid profile|lft|kft|rft|creatinine|crp|esr|inr|audiometry|mammogra\p{L}*|endoscopy|pap smear)(?!\p{L})/iu;
const TOGETHER = /(?<!\p{L})(?:together|at (?:the )?same time|with each other|ek ?saath|saath saath|saath mein|onna|sernthu|senthu)(?!\p{L})|एक साथ|साथ में|ஒண்ணா|சேர்த்து|ஒன்றாக/iu;
const BETWEEN = /(?<!\p{L})(?:between (?:the )?(?:two|both|them)|gap (?:of|between)|dono ke beech|beech mein)(?!\p{L})|दोनों के बीच/iu;
/** Somebody is told to do something. */
const TOLD = /(?<!\p{L})(?:should|must|make sure|remember to|be sure to|don['’]t forget|bhoolna mat|bhulna mat|dhyan rakh\p{L}*|chahiye)(?!\p{L})|चाहिए|ध्यान रख/iu;
const KEEP_ON = /(?<!\p{L})(?:chalu|jaari|jari) (?:rakh\p{L}*|rehne|hi)|(?<!\p{L})(?:lete|leti) rah\p{L}*|चालू रख|जारी रख|लेते रह|लेती रह/iu;
const GOES_ON = /(?<!\p{L})(?:continue|carry on|keep|same|chal\p{L}*|jaari|chalu|rakh\p{L}*|waise hi|lete raho|leti raho|lete rah\p{L}*|leti rah\p{L}*|theek chal|thodarnthu|thodarunga)(?!\p{L})|जारी|चलने|चालू|வைங்க|தொடர/iu;
const STEP = /(?<!\p{L})(?:add|extra|another|increase|raise|step up|reduce|decrease|cut|double|switch|change|shift|go up|come down|badha\p{L}*|ghata\p{L}*|kam kar\p{L}*)(?!\p{L})|बढ़ा|घटा|कम कर/iu;
const CHANGED = /(?<!\p{L})(?:increase|reduce|raise|lower|step up|cut down|change to|change it to|switch to|badha\p{L}*|ghata\p{L}*|(?:\d+(?:\.\d+)?|aadh[ai]|dugn[ai])\s*(?:mg|mcg|units?)?\s*(?:kar|kr)\s+(?:do|de|dete|lo|dijiye|diya|rah[ae]))(?!\p{L})|बढ़ा|घटा|\d\s*कर\s*(?:दो|देते|दीजिए|लो)/iu;
const SAME = /(?<!\p{L})(?:no change|don['’]?t (?:change|increase|reduce)|not (?:change|increase|reduce)|do not (?:change|increase|reduce)|mat|nahi|same|waise hi|before (?:you|we)|if|agar)(?!\p{L})|मत|नहीं|वैसे ही/iu;
const ONCE = /^ (?:once|1 time|1 baar|1) $/;
const readTiming = (words: string) => {
  const t = parseTiming(words).value;
  return t && (perDay(t)?.toString() ?? t.kind);
};
const readDuration = (words: string) => {
  const d = parseDuration(words).value;
  return d && ("days" in d ? String(d.days) : "ongoing");
};

/** The order's own words for a value, when the order gave a different one from `later`. Null when they agree or it gave none. */
function earlierWords(order: string, later: string | null, read: (words: string) => string | null): string | null {
  if (!later || pattern(later)?.test(order)) return null;
  const said = read(order);
  if (!said || !read(later) || said === read(later)) return null;
  return wordsFor(order, read);
}
/** The fewest words that read the same as the whole. */
function wordsFor(order: string, read: (words: string) => string | null): string | null {
  const said = read(order);
  if (!said) return null;
  const words = [...order.matchAll(/\S+/g)];
  for (let size = 1; size <= words.length; size++) {
    // From the end, so "x 7 days" gives "7 days" and not "x 7".
    for (let i = words.length - size; i >= 0; i--) {
      const last = words[i + size - 1];
      const part = order.slice(words[i].index, last.index + last[0].length);
      if (read(part) === said) return part.replace(/[,.;]+$/, "");
    }
  }
  return null;
}

/** Finds "ek mg" when the model wrote "1 mg". The words that come back are still the text's own. */
function sameWords(value: string, span: Span, texts: Map<string, Segment>): Span | null {
  const want = plain(value);
  if (!/\d/.test(want)) return null;
  const words = [...texts.get(span.segmentId)!.text.slice(span.start, span.end).matchAll(/\S+/g)];
  for (let i = 0; i < words.length; i++) {
    for (let n = 1; n <= 4 && i + n <= words.length; n++) {
      const last = words[i + n - 1];
      const text = words.slice(i, i + n).map((w) => w[0]).join(" ").replace(/[,.;]+$/, "");
      if (plain(text) === want) return { segmentId: span.segmentId, start: span.start + words[i].index, end: span.start + last.index + last[0].replace(/[,.;]+$/, "").length };
    }
  }
  return null;
}

/** A number with the same unit as `now` but another value, such as "barah unit" when it is now sixteen. */
function earlierNumber(words: string, now: string): string | null {
  const unit = numbersIn(now).find((n) => n.kind === "amount");
  const old = unit && numbersIn(words).find((n) => n.kind === "amount" && n.unit === unit.unit && n.n !== unit.n);
  return old ? words.slice(old.start, old.end) : null;
}

const NUMBER_WORD = /^(one|two|three|four|five|six|seven|eight|nine|ten|forty|fifty|sixty|half|ek|do|teen|char|chaar|paanch|panch|che|chhe|saat|aath|nau|das|dus|bees|tees|pachas|sau|dedh|dhai)$/i;

/** Finds words inside one span only. */
function locateIn(value: string, span: Span, texts: Map<string, Segment>, gap = 0): Span | null {
  const segment = texts.get(span.segmentId)!;
  const text = segment.text.slice(span.start, span.end);
  const hit = locate(value, [{ no: 1, segment: { ...segment, text }, start: 0, text }], undefined, gap);
  return hit && { segmentId: span.segmentId, start: span.start + hit.start, end: span.start + hit.end };
}
