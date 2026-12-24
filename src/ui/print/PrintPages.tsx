"use client";

import { Fragment, useLayoutEffect, useMemo, useRef, useState } from "react";
import { needsAsking, patientLabels, patientReview, patientText } from "@/domain/patient-text";
import type { Field, MedicineLine, Pad, PatientLang, Timing } from "@/domain/types";
import type { Settings } from "@/client/visit/settings";
import type { Visit } from "@/client/visit/visit";
import { ageSex, conditionInEnglish, countedByTime, dayDate, inDays, isDenied, longDate, vitalsLine } from "../format";
import { Evening, Morning, Night, Noon, RxSign } from "../icons";
import { withHeard } from "../Paper";
import { layOut, type Sized } from "./paginate";

/** Said on every sheet in the patient's own language, beside the English. */
const SAMPLE_LINE: Record<PatientLang, string> = {
  en: "Do not buy or take medicine from this page.",
  hi: "केवल नमूना। इस पर्चे से दवा न लें।",
  ta: "மாதிரி மட்டும். இதைக் கொண்டு மருந்து வாங்க வேண்டாம்.",
};

type Block = { key: string; node: React.ReactNode; withNext?: boolean };
type Sheets = ReturnType<typeof layOut>;

/** The sheets exactly as they will be printed. The preview shows these same elements, so what you see is what comes out. */
export function PrintPages({ visit, pad, settings }: { visit: Visit; pad: Pad; settings: Settings }) {
  const chemist = useMemo(() => chemistBlocks(visit, pad), [visit, pad]);
  const patient = useMemo(() => patientBlocks(visit, pad), [visit, pad]);
  const measure = useRef<HTMLDivElement>(null);
  const [sheets, setSheets] = useState<Sheets>([]);
  const { paper, stock, topMarginMm, letterhead } = settings;

  useLayoutEffect(() => {
    const box = measure.current;
    if (!box) return;
    const work = () => {
      const size = (list: Block[], half: string): Sized[] =>
        list.map((b) => ({
          key: b.key,
          withNext: b.withNext,
          height: box.querySelector<HTMLElement>(`[data-half="${half}"] [data-block="${CSS.escape(b.key)}"]`)?.offsetHeight ?? 0,
        }));
      const room = box.querySelector<HTMLElement>("[data-room]")?.offsetHeight ?? 0;
      // The rule that cuts the sheet in two needs a little room of its own.
      const cut = box.querySelector<HTMLElement>("[data-cut]")?.offsetHeight ?? 0;
      if (room > 0) setSheets(layOut(size(chemist, "chemist"), size(patient, "patient"), room - cut));
    };
    work();
    // Heights change once the Hindi and Tamil letters arrive.
    let left = false;
    void document.fonts.ready.then(() => !left && work());
    return () => {
      left = true;
    };
  }, [chemist, patient, paper, stock, topMarginMm, letterhead]);

  const lang = visit.patient.lang;
  const node = (list: Block[], keys: string[]) => keys.map((key) => <div key={key}>{list.find((b) => b.key === key)?.node}</div>);
  const frame = { visit, settings, count: Math.max(1, sheets.length) };

  return (
    <div className={`sheets sheets-${paper}`}>
      <style>{`@page { size: ${paper === "A5" ? "148mm 210mm" : "210mm 297mm"}; margin: 0; }`}</style>
      <div className="measure" ref={measure} aria-hidden="true">
        <Sheet {...frame} number={1}>
          <div data-room className="sheet-room">
            <div data-half="chemist" className="half-chemist">
              {chemist.map((b) => (
                <div key={b.key} data-block={b.key}>
                  {b.node}
                </div>
              ))}
            </div>
            <div data-half="patient" className="half-patient" lang={lang}>
              {patient.map((b) => (
                <div key={b.key} data-block={b.key}>
                  {b.node}
                </div>
              ))}
            </div>
          </div>
          <div data-cut className="cut" />
        </Sheet>
      </div>
      {sheets.map((sheet, i) => (
        <Sheet key={i} {...frame} number={i + 1}>
          {sheet.chemist.length > 0 && <div className="half-chemist">{node(chemist, sheet.chemist)}</div>}
          {sheet.chemist.length > 0 && sheet.patient.length > 0 && <div className="cut" />}
          {sheet.patient.length > 0 && (
            <div className="half-patient" lang={lang}>
              {node(patient, sheet.patient)}
            </div>
          )}
        </Sheet>
      ))}
    </div>
  );
}

function Sheet({
  visit,
  settings,
  number,
  count,
  children,
}: {
  visit: Visit;
  settings: Settings;
  number: number;
  count: number;
  children: React.ReactNode;
}) {
  const { letterhead: l, stock, topMarginMm } = settings;
  const p = withHeard(visit);
  const lang = visit.patient.lang;
  return (
    <section className="sheet" aria-label={`Sheet ${number} of ${count}`}>
      {stock === "preprinted" ? (
        <div className="sheet-margin" style={{ height: `${topMarginMm}mm` }}>
          <span>{topMarginMm} mm left for your letterhead</span>
        </div>
      ) : (
        <header className="sheet-letterhead">
          <div>
            <p className="doctor">{l.doctor}</p>
            <p>{l.degrees}</p>
            <p>{l.regNo}</p>
          </div>
          <div>
            <p className="clinic-name">{l.clinic}</p>
            <p>{l.address}</p>
            <p>{l.phone}</p>
          </div>
        </header>
      )}
      <p className="sheet-patient">
        <b>{p.name || "Name ____________"}</b>
        <span>{ageSex(p) || "Age ____"}</span>
        <span>{p.weightKg === null ? "Weight ____" : `${p.weightKg} kg`}</span>
        <span>{longDate(visit.date)}</span>
      </p>
      <div className="sheet-body">{children}</div>
      <footer className="sheet-foot">
        <p className="sheet-sample">
          <b>SAMPLE ONLY. NOT FOR DISPENSING.</b> <span lang={lang}>{SAMPLE_LINE[lang]}</span>
        </p>
        <p>{stock === "plain" && l.hours}</p>
        <p>
          Sheet {number} of {count}
        </p>
      </footer>
    </section>
  );
}

// ---------- The chemist's half ----------

const isOrder = (m: MedicineLine) => m.status === "new" || m.status === "continue" || m.status === "changed";

/** A value nobody gave prints as a line to write on, never as a guess. */
const Blank = ({ children }: { children: string }) => (
  <span className="blank">
    <small>{children}</small>
  </span>
);

/** An amber value the doctor never answered must not reach the chemist looking certain. */
const said = (f: Field<unknown>, gap?: string) => {
  if (!f.text) return gap ? <Blank>{gap}</Blank> : null;
  return f.state === "check" ? (
    <span className="p-doubt">
      {f.text} <small>to confirm</small>
    </span>
  ) : (
    f.text
  );
};

/**
 * How to take it, in one line. The commas matter.
 * "0-0-1" beside "1 tablet" once printed as "0-0-11 tablet".
 */
function Dose({ line }: { line: MedicineLine }) {
  // Only our own phrases lose their capital. The doctor's words stay as they were said.
  const inLine = <T,>(f: Field<T>): Field<T> => ({ ...f, text: f.text.replace(/^[A-Z](?=[a-z])/, (c) => c.toLowerCase()) });
  const parts = [
    said(conditionInEnglish(line)),
    said(line.condition.text ? inLine(line.timing) : line.timing, "when"),
    line.amount.text && !countedByTime(line) && said(line.amount),
    said(inLine(line.food)),
    said(line.side),
    said(line.route),
  ].filter(Boolean);
  return parts.map((part, i) => (
    <Fragment key={i}>
      {i > 0 && ", "}
      {part}
    </Fragment>
  ));
}

function chemistBlocks(visit: Visit, pad: Pad): Block[] {
  const blocks: Block[] = [];
  const texts = (list: { text: string; note?: string }[]) => list.map((f) => (f.note ? `${f.text} (${f.note})` : f.text)).join(". ");
  const row = (key: string, label: string, text: string) => {
    if (text) {
      blocks.push({
        key,
        node: (
          <p className="p-fact">
            <b>{label}</b> {text}
          </p>
        ),
      });
    }
  };
  const orders = pad.medicines.filter(isOrder);
  const by = (status: MedicineLine["status"]) => pad.medicines.filter((m) => m.status === status);
  const title = (m: MedicineLine) => [m.name.text, m.strength.text].filter(Boolean).join(" ");

  const allergies = pad.allergies.filter((a) => !isDenied(a.text));
  if (allergies.length) blocks.push({ key: "allergy", node: <p className="p-allergy">ALLERGY: {texts(allergies)}</p> });
  row("no-allergy", "Allergy", texts(pad.allergies.filter((a) => isDenied(a.text))));
  row("complaints", "Complaint", texts(pad.complaints));
  row("history", "History", texts(pad.history));
  row("findings", "Examination", [vitalsLine(visit.patient.vitals).join(". "), texts(pad.findings)].filter(Boolean).join(". "));
  row("diagnosis", "Diagnosis", texts(pad.diagnosis));
  row("taking", "Already taking, not ordered today", by("taking").map(title).join(", "));
  if (orders.length) {
    blocks.push({ key: "rx", withNext: true, node: <RxSign className="p-rx" /> });
  }
  orders.forEach((m, i) => {
    const kept = m.marks.filter((mark) => mark.kept && mark.level === "stop");
    blocks.push({
      key: `m-${m.id}`,
      node: (
        <div className="p-med">
          <span className="p-no">{i + 1}</span>
          <div className="p-name">
            <p>
              <b>
                {said(m.name, "name")} {said(m.strength, "strength")}
              </b>{" "}
              {said(m.form)}
              {m.previously && <span className="p-was"> (was {m.previously})</span>}
            </p>
            {m.generic && <p className="p-generic">{m.generic}</p>}
          </div>
          <div className="p-dose">
            <Dose line={m} />
          </div>
          <div className="p-days">{said(m.duration, "days")}</div>
          {(m.steps?.length || kept.length > 0) && (
            <div className="p-more">
              {m.steps?.map((s, n) => (
                <p key={n}>then {s.text}</p>
              ))}
              {kept.map((mark) => (
                <p key={mark.code}>
                  Doctor kept this. {mark.message} Reason: {mark.kept?.reason}
                </p>
              ))}
            </div>
          )}
        </div>
      ),
    });
  });
  row("stopped", "Stop", by("stopped").map(title).join(", "));
  row("tests", "Tests", texts(pad.tests));
  row("advice", "Advice", texts(pad.advice));
  blocks.push({
    key: "sign",
    node: (
      <div className="p-sign">
        <p>
          <b>Come back</b>{" "}
          {pad.review.value
            ? `${inDays(pad.review.value.days)}, ${dayDate(pad.review.value.date)}`
            : pad.review.text || <Blank>date</Blank>}
        </p>
        <p className="p-signature">Signature (sample)</p>
      </div>
    ),
  });
  return blocks;
}

// ---------- The patient's half ----------

const TIMES = [
  { key: "morning", Icon: Morning },
  { key: "noon", Icon: Noon },
  { key: "evening", Icon: Evening },
  { key: "night", Icon: Night },
] as const;

const FRACTION: Record<number, string> = { 0.25: "¼", 0.5: "½", 0.75: "¾" };
const count = (n: number) => (Number.isInteger(n) ? String(n) : `${Math.floor(n) || ""}${FRACTION[n % 1] ?? n}`);

function patientBlocks(visit: Visit, pad: Pad): Block[] {
  const lang: PatientLang = visit.patient.lang;
  const t = patientLabels(lang);
  const orders = pad.medicines.filter(isOrder);
  const stopped = pad.medicines.filter((m) => m.status === "stopped");
  const evening = orders.some((m) => m.timing.value?.kind === "daily" && m.timing.value.evening > 0);
  // With no fixed times of day there is nothing to put under the sun and the moon.
  const fixed = orders.some((m) => m.timing.value?.kind === "daily");
  const times = fixed ? TIMES.filter((time) => time.key !== "evening" || evening) : [];

  /** Tablets and units are counted at each time of day. A syrup or a cream has one amount for every time. */
  const dose = (m: MedicineLine, timing: Extract<Timing, { kind: "daily" }>, key: (typeof TIMES)[number]["key"]) => {
    if (!timing[key]) return <span className="t-none">–</span>;
    const amount = m.amount.value;
    const each = amount && !["tablet", "capsule", "unit", "application"].includes(amount.unit);
    return (
      <span className="t-dose">{each ? `${count(amount.value)} ${amount.unit === "ml" ? "ml" : ""}`.trim() : count(timing[key])}</span>
    );
  };

  const blocks: Block[] = [];
  if (orders.length) {
    blocks.push({
      key: "t-head",
      withNext: true,
      node: (
        <div className="t-row t-head">
          <span className="t-title">{t.titleMedicines}</span>
          <span className="t-times">
            {times.map(({ key, Icon }) => (
              <span key={key}>
                <Icon size={22} />
                {t[key]}
              </span>
            ))}
          </span>
        </div>
      ),
    });
  }
  for (const m of orders) {
    const timing = m.timing.value;
    blocks.push({
      key: `t-${m.id}`,
      node: (
        <div className="t-row">
          <div>
            <p className="t-name" lang="en">
              {[m.name.text, !needsAsking(m) && m.strength.text].filter(Boolean).join(" ")}
            </p>
            <p className="t-how">{patientText(m, lang)}</p>
          </div>
          <span className="t-times">
            {/* A dose the doctor hasn't confirmed must not reach the patient as a number to follow. */}
            {timing?.kind === "daily" && !needsAsking(m) && times.map(({ key }) => <span key={key}>{dose(m, timing, key)}</span>)}
          </span>
        </div>
      ),
    });
  }
  for (const m of stopped) {
    blocks.push({
      key: `t-${m.id}`,
      node: (
        <p className="t-line">
          <b lang="en">{m.name.text}</b> {patientText(m, lang)}
        </p>
      ),
    });
  }
  const line = (key: string, label: string, text: string, textLang?: string) => {
    if (!text) return;
    blocks.push({
      key,
      node: (
        <p className="t-line">
          <b>{label}:</b> <span lang={textLang}>{text}</span>
        </p>
      ),
    });
  };
  // The doctor's own free words stay as they were said. Nothing here is translated by guesswork.
  line("t-tests", t.titleTests, pad.tests.map((f) => f.text).join(", "), "en");
  line("t-advice", t.titleAdvice, pad.advice.map((f) => f.text).join(". "), "en");
  if (pad.review.value) {
    blocks.push({
      key: "t-back",
      node: (
        <p className="t-line">
          <b>{patientReview(pad.review.value.date, lang)}</b>
        </p>
      ),
    });
  }
  return blocks;
}
