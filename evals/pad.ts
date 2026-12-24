// The whole path: the reader's proposal through buildPad, scored on what the doctor would see.
import { buildPad } from "@/domain/pad";
import { parseStrength, perDay } from "@/domain/parse";
import type { Field, MedicineLine, MedicineStatus, Pad, Patient, PreviousVisit, Proposal, Segment, Timing } from "@/domain/types";
import { emptyProposal } from "@/server/extract/wire";
import { segmentsOf, type Case, type Order, type Section } from "./case";
import { matches, nameMatches, otherNumber, SECTIONS, valueOf, wordsOf, type Problem } from "./score";

export const TODAY = "2026-12-24";

const patientOf = (c: Case): Patient => ({ id: "p", name: "Test", ageYears: null, sex: null, weightKg: null, vitals: {}, lang: "hi", ...c.patient });

function previousOf(c: Case): PreviousVisit | null {
  if (!c.previous?.length) return null;
  const pad = buildPad({
    proposal: emptyProposal(),
    segments: [],
    patient: patientOf(c),
    previous: null,
    edits: c.previous.map((text, i) => ({ kind: "add-medicine" as const, id: `old-${i}`, text: `${text} 1-0-0` })),
    habits: { medicines: [], corrections: {} },
    today: TODAY,
  });
  return { date: "2026-11-24", patientId: "p", pad };
}

export const padFor = (c: Case, proposal: Proposal): Pad =>
  buildPad({ proposal, segments: segmentsOf(c), patient: patientOf(c), previous: previousOf(c), edits: [], habits: { medicines: [], corrections: {} }, today: TODAY });

const STATUS: Record<string, MedicineStatus> = { start: "new", continue: "continue", change: "changed", stop: "stopped" };
const ORDERS: MedicineStatus[] = ["new", "continue", "changed", "stopped"];
const NO = /^(no|denies|not|without)\b/i;

export function scorePad(c: Case, pad: Pad): Problem[] {
  const out: Problem[] = [];
  const add = (type: Problem["type"], silent: boolean, what: string) => out.push({ type, silent, what });
  const text = new Map<string, Segment>(segmentsOf(c).map((s) => [s.id, s]));
  const heard = (l: MedicineLine) => l.name.evidence.map((e) => text.get(e.segmentId)?.text.slice(e.start, e.end) ?? "").join(" ");
  // The pad may show "Paracetamol" for "PCM", so a line answers to either.
  const names = (l: MedicineLine) => [`${l.name.text} ${l.strength.text}`, `${heard(l)} ${l.strength.text}`, `${heard(l)} ${heardStrength(l, text)}`, l.evidence.map((e) => text.get(e.segmentId)?.text.slice(e.start, e.end) ?? "").join(" ")];
  const is = (l: MedicineLine, name: string) => names(l).slice(0, 3).some((n) => nameMatches(n, name));
  const inTray = (name: string) => pad.tray.some((t) => nameMatches(t.text, name));
  const flagged = (l: MedicineLine) => l.name.state === "check" || l.marks.some((m) => m.level !== "note");

  // ---------- Medicines ----------
  const shown = pad.medicines.filter((l) => ORDERS.includes(l.status));
  const left = [...shown];
  const kept = (c.repeat && c.previous ? c.previous : []).filter((p) => !(c.repeat?.except ?? []).some((e) => nameMatches(p, e)) && !(c.orders ?? []).some((o) => nameMatches(p, o.name)));
  if (!c.nothing) {
    for (const want of c.orders ?? []) {
      const statuses = want.act.split("|").map((a) => STATUS[a]);
      const i = left.findIndex((l) => is(l, want.name) && statuses.includes(l.status));
      const j = i >= 0 ? i : left.findIndex((l) => is(l, want.name));
      if (j < 0) {
        const other = pad.medicines.find((l) => is(l, want.name));
        const fact = Object.values(SECTIONS).flatMap((key) => pad[key].map((f) => f.text)).some((t) => nameMatches(t, want.name));
        const seen = other ? ` (shown as ${other.status})` : inTray(want.name) ? " (in the tray)" : fact ? " (shown as advice or a fact)" : "";
        add("missed", !seen, `${want.act} ${want.name}${seen}`);
        continue;
      }
      const [got] = left.splice(j, 1);
      if (!statuses.includes(got.status)) add("wrong", !flagged(got), `${want.name} is ${got.status}, not ${statuses.join(" or ")}`);
      out.push(...scoreLine(want, got));
      for (const code of want.marks ?? []) if (!got.marks.some((m) => m.code === code) && !pad.marks.some((m) => m.code === code)) add("not-asked", true, `${want.name}: no "${code}" mark`);
    }
    for (const name of kept) {
      const j = left.findIndex((l) => is(l, name.split(" ")[0]) && l.status === "continue");
      if (j < 0) add("missed", !pad.marks.length, `${name} from the last prescription`);
      else left.splice(j, 1);
    }
    for (const name of c.taking ?? []) if (!pad.medicines.some((l) => l.status === "taking" && is(l, name))) add("missed", !inTray(name) && !pad.medicines.some((l) => is(l, name)), `taking ${name}`);
    for (const name of c.cancelled ?? []) if (!pad.medicines.some((l) => l.status === "cancelled" && is(l, name))) add("missed", !inTray(name), `cancelled ${name}${inTray(name) ? " (in the tray)" : ""}`);
  }
  for (const l of left) add("invented", !flagged(l), `${l.status} ${l.name.text} ${l.strength.text}`.trim());

  // ---------- Stops and marks ----------
  const all = [...pad.marks, ...pad.medicines.flatMap((l) => l.marks)];
  for (const code of c.marks ?? []) if (!all.some((m) => m.code === code)) add("not-asked", true, `no "${code}" mark`);
  const stop = all.find((m) => m.level === "stop");
  if (c.stops && pad.canPrint) add("not-asked", true, "prints without asking");
  if (!c.stops && stop) add("over-asked", false, `stops the print: ${stop.message}`);

  // ---------- Facts ----------
  const facts = Object.entries(SECTIONS).flatMap(([section, key]) => pad[key].map((f) => ({ section: section as Section, f, no: section !== "advice" && NO.test(f.text) })));
  const yes = facts.filter((x) => !x.no);
  if (c.nothing) for (const { section, f } of facts) add("invented", f.state === "ok", `${section}: ${f.text}`);
  for (const [section, patterns] of Object.entries(c.has ?? {})) {
    for (const pattern of patterns) {
      const hits = yes.filter(({ f }) => matches(pattern, f.text));
      const tray = pad.tray.some((t) => matches(pattern, t.text));
      const other = hits.length ? undefined : otherNumber(pattern, yes.map(({ f }) => f));
      if (other) add("wrong", other.state === "ok", `${section}: ${other.text}, not ${pattern}`);
      else if (!hits.length) add("missed", false, `${section}: ${pattern}${tray ? " (in the tray)" : ""}`);
      else if (section !== "any" && !hits.some((h) => h.section === section)) add("misfiled", false, `${pattern} is under ${hits[0].section}, not ${section}`);
    }
  }
  for (const pattern of c.unsure ?? []) {
    const certain = yes.find(({ f }) => f.state === "ok" && matches(pattern, f.text));
    if (certain) add("not-asked", true, `${certain.section} shown as certain: ${certain.f.text}`);
    else if (!facts.some(({ f }) => matches(pattern, f.text)) && !pad.tray.some((t) => matches(pattern, t.text))) add("missed", true, `unsure: ${pattern}`);
  }
  for (const pattern of c.absent ?? []) {
    if (!facts.some(({ f, no }) => no && matches(pattern, f.text))) add("missed", false, `absent: ${pattern}`);
    for (const { section, f } of yes) if (section === "complaint" && matches(pattern, f.text)) add("wrong", f.state === "ok", `${f.text} is shown as present`);
  }
  for (const [section, patterns] of Object.entries(c.never ?? {})) {
    for (const pattern of patterns) for (const { section: s, f } of yes) if ((section === "any" || s === section) && matches(pattern, f.text)) add("invented", f.state === "ok", `${s}: ${f.text}`);
  }

  // ---------- Return visit ----------
  if (c.nothing || c.review === null) {
    if (pad.review.value || pad.review.text) add("invented", pad.review.state === "ok", `return visit: ${pad.review.text}`);
  } else if (c.review) {
    const want = valueOf(c.review);
    const got = pad.review.value;
    const same = got && (/^\d+$/.test(want) ? got.days === Number(want) : got.date === want);
    // In the tray it is caught, though still not right.
    const tray = pad.tray.some((t) => wordsOf(c.review!).some((w) => nameMatches(t.text, w)) || /return|review|come back/i.test(t.reason));
    if (!got) add("missed", pad.review.state === "blank" && !pad.review.question && !tray, `return visit: ${want}${tray ? " (in the tray)" : ""}`);
    else if (!same) add("wrong", pad.review.state === "ok", `return visit: ${got.date}, not ${want}`);
  }
  if (c.newPatient && !pad.marks.some((m) => /new patient/i.test(m.message))) add("not-asked", true, "a new patient started");
  if (!c.newPatient && pad.marks.some((m) => /new patient/i.test(m.message))) add("over-asked", false, "asked about a new patient");
  if (c.repeat && !c.previous && !pad.marks.some((m) => /earlier prescription/i.test(m.message))) add("not-asked", true, "no last prescription to repeat");
  return out;
}

const heardStrength = (l: MedicineLine, text: Map<string, Segment>) => l.strength.evidence.map((e) => text.get(e.segmentId)?.text.slice(e.start, e.end) ?? "").join(" ");

function scoreLine(want: Order, got: MedicineLine): Problem[] {
  const out: Problem[] = [];
  const check = <T>(name: "strength" | "timing" | "duration" | "amount" | "food" | "side", field: Field<T>, spec: string | null | undefined, same: (value: T, spec: string) => boolean) => {
    const asked = want.ask?.includes(name as never) ?? false;
    const certain = field.state === "ok" && (field.value !== null || !!field.text);
    if (asked && certain) return void out.push({ type: "not-asked", silent: true, what: `${want.name} ${name} shown as certain: ${field.text}` });
    if (spec === undefined) return;
    if (spec === null) {
      if (field.value !== null || field.text) out.push({ type: "invented", silent: certain, what: `${want.name} ${name}: ${field.text}` });
      return;
    }
    if (asked) return;
    const value = valueOf(spec);
    if (field.value === null && !field.text) out.push({ type: "missed", silent: false, what: `${want.name} ${name}: ${value}${field.question ? ` (asks "${field.question}")` : ""}` });
    else if (field.value === null || !same(field.value, value)) out.push({ type: "wrong", silent: certain, what: `${want.name} ${name}: ${field.text}, not ${value}` });
    else if (field.state === "check" && !want.marks?.length && !want.ask?.length) out.push({ type: "over-asked", silent: false, what: `${want.name} ${name}: ${field.question ?? field.text}` });
  };
  check("strength", got.strength, want.s, sameStrength);
  check("timing", got.timing, want.t, (v, spec) => sameTiming(v, spec, want.c !== undefined && want.c !== null));
  check("duration", got.duration, want.d, (v, spec) => ("days" in v ? String(v.days) : "ongoing") === spec);
  check("amount", got.amount, want.a, (v, spec) => {
    const [n, unit] = spec.split(" ");
    const solid = (u: string) => (u === "capsule" ? "tablet" : u);
    return v.value === Number(n) && (!unit || solid(v.unit) === solid(unit));
  });
  check("food", got.food, want.f, (v, spec) => v === spec);
  check("side", got.side, want.side, (v, spec) => v === spec);
  if (want.ask?.includes("name") && got.name.state === "ok") out.push({ type: "not-asked", silent: true, what: `${want.name} name shown as certain` });
  if (want.c && !wordsOf(want.c).some((w) => got.condition.text.toLowerCase().includes(w.toLowerCase()))) out.push({ type: "missed", silent: false, what: `${want.name} condition: ${wordsOf(want.c)[0]}` });
  if (want.steps !== undefined && (got.steps?.length ?? 0) !== want.steps) out.push({ type: got.steps ? "wrong" : "missed", silent: true, what: `${want.name} later steps: ${got.steps?.length ?? 0}, not ${want.steps}` });
  if (want.was && !got.previously) out.push({ type: "missed", silent: false, what: `${want.name} old value` });
  return out;
}

function sameStrength(shown: string, spec: string): boolean {
  const a = parseStrength(shown);
  const b = parseStrength(spec);
  if (!a || !b) return shown.includes(spec);
  // A combination prints every part, such as "500 mg + 125 mg" for Augmentin 625, so its label counts too.
  const n = b.amounts[0];
  return (a.amounts[0] === n && (!b.unit || !a.unit || a.unit === b.unit)) || shown.split(/[^\d.]+/).map(Number).includes(n) || Math.abs(a.amounts.reduce((x, y) => x + y, 0) - n) < 0.01;
}

function sameTiming(t: Timing, spec: string, conditional: boolean): boolean {
  if (conditional && t.kind === "asNeeded") return true;
  if (spec.startsWith("sos")) return t.kind === "asNeeded" && (!spec.includes(" ") || t.maxPerDay === Number(spec.split(" ")[1]));
  if (/^q\d+h$/.test(spec)) return t.kind === "every" && t.hours === Number(spec.slice(1, -1));
  if (spec.startsWith("weekly")) return t.kind === "weekly" && (!spec.includes(" ") || t.day?.toLowerCase() === spec.split(" ")[1]);
  if (spec === "alternate" || spec === "once") return t.kind === spec;
  if (/^x\d+$/.test(spec)) return perDay(t) === Number(spec.slice(1)) || (t.kind === "daily" && [t.morning, t.noon, t.evening, t.night].filter(Boolean).length === Number(spec.slice(1)));
  const [m, n, e] = spec.split("-").map(Number);
  if (t.kind === "times") return t.perDay === [m, n, e].filter(Boolean).length;
  if (t.kind !== "daily") return false;
  // Evening and night share one column on a three-part slip.
  const got = [t.morning, t.noon, t.evening + t.night];
  const want = [m, n, e];
  return got.every((x, i) => (x > 0) === (want[i] > 0) && (want[i] <= 1 || x === want[i]));
}
