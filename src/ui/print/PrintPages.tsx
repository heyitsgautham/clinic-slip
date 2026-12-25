"use client";

import { Fragment, useLayoutEffect, useMemo, useRef, useState } from "react";
import { patientFact, readToYou } from "@/domain/patient-fact";
import { half } from "@/domain/parse";
import { amountAt, amountUnit, inOwnWords, patientLabels, patientReview } from "@/domain/patient-text";
import { reasonText } from "@/domain/review";
import type { FactLine, Field, MedicineLine, Pad, PatientLang, Timing } from "@/domain/types";
import type { Settings } from "@/client/visit/settings";
import { isOffPaper, saysItAll, type Visit } from "@/client/visit/visit";
import { whoIs } from "@/client/visit/who";
import { chemistDoubts, isUnsettled, patientLine, printedNote, reviewWords, somethingOpen } from "../doubt";
import {
  ageText,
  conditionInEnglish,
  dayDate,
  fromDate,
  howMuch,
  inDays,
  isDenied,
  longDate,
  midLine,
  needsStrength,
  sexText,
  vitalsLine,
} from "../format";
import { Evening, Morning, Night, Noon, RxSign } from "../icons";
import { layOut, type Sized } from "./paginate";

/** Said on every sheet in the patient's own language, beside the English. */
const SAMPLE_LINE: Record<PatientLang, string> = {
  en: "Do not buy or take medicine from this page.",
  hi: "केवल नमूना। इस पर्चे से दवा न लें।",
  ta: "மாதிரி மட்டும். இதைக் கொண்டு மருந்து வாங்க வேண்டாம்.",
};

/** On both halves when something is open that no single line can carry. */
const CONFIRM_LINE: Record<PatientLang, string> = {
  en: "The doctor has something to confirm.",
  hi: "डॉक्टर को एक बात पक्की करनी है।",
  ta: "டாக்டர் ஒரு விஷயத்தை உறுதி செய்ய வேண்டும்.",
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
  const frame = { visit, pad, settings, count: Math.max(1, sheets.length) };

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
  pad,
  settings,
  number,
  count,
  children,
}: {
  visit: Visit;
  pad: Pad;
  settings: Settings;
  number: number;
  count: number;
  children: React.ReactNode;
}) {
  const { letterhead: l, stock, topMarginMm } = settings;
  const p = whoIs(visit, pad);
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
        <b>{p.name ? <Said text={p.name} doubt={p.doubt.name} /> : "Name ____________"}</b>
        <span>
          {p.ageYears === null ? "Age ____" : <Said text={ageText(p.ageYears)} doubt={p.doubt.ageYears} />} /{" "}
          {p.sex ? <Said text={sexText(p.sex)} doubt={p.doubt.sex} /> : "Sex ____"}
        </span>
        <span>
          {p.weightKg === null ? (
            "Weight ____"
          ) : (
            <Said text={`${p.weightKg} kg${p.weightSince ? `, ${fromDate(p.weightSince)}` : ""}`} doubt={p.doubt.weightKg} />
          )}
        </span>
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

/** Whatever is still a question on the screen is still a question on the paper. */
const Said = ({ text, doubt, ask = "to confirm" }: { text: string; doubt?: boolean; ask?: string }) =>
  doubt ? (
    <span className="p-doubt">
      {text}
      {text && " "}
      <small>{ask}</small>
    </span>
  ) : (
    text
  );

/** An amber value the doctor never answered must not reach the chemist looking certain. */
const said = (f: Field<unknown>, gap?: string) => {
  if (f.text) return <Said text={f.text} doubt={f.state === "check"} />;
  if (f.state === "check") return <Said text="" doubt />;
  return gap ? <Blank>{gap}</Blank> : null;
};

/**
 * How to take it, in one line. The commas matter.
 * "0-0-1" beside "1 tablet" once printed as "0-0-11 tablet".
 */
function Dose({ line }: { line: MedicineLine }) {
  // Only our own phrases lose their capital. The doctor's words stay as they were said.
  const inLine = <T,>(f: Field<T>): Field<T> => ({ ...f, text: midLine(f.text) });
  const { timing, amount } = howMuch(line);
  // Only an order needs a gap for what nobody said. Its length has a column of its own.
  const order = isOrder(line) && !saysItAll(line);
  const parts = [
    said(conditionInEnglish(line)),
    said(line.condition.text ? inLine(timing) : timing, order ? "when" : undefined),
    amount && said(amount),
    said(inLine(line.food)),
    said(line.side),
    said(line.route),
    !isOrder(line) && said(line.duration),
    line.asSaid?.text && said({ ...line.asSaid, text: `“${line.asSaid.text}”` }),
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
  const texts = (list: FactLine[]) =>
    list
      .filter((f) => !isOffPaper(visit, f))
      .map((f, i) => (
        <Fragment key={f.id}>
          {i > 0 && ". "}
          <Said
            text={[f.text, f.since && fromDate(f.since), printedNote(f) && `(${printedNote(f)})`].filter(Boolean).join(" ")}
            doubt={f.state === "check"}
          />
        </Fragment>
      ));
  const row = (key: string, label: string, content: React.ReactNode[]) => {
    const shown = content.filter(Boolean);
    if (!shown.length) return;
    blocks.push({
      key,
      node: (
        <p className="p-fact">
          <b>{label}</b> {shown}
        </p>
      ),
    });
  };
  const orders = pad.medicines.filter(isOrder);
  const by = (status: MedicineLine["status"]) => pad.medicines.filter((m) => m.status === status);
  /** A medicine that isn't ordered today, in one run of words, with everything known and everything in doubt. */
  const whole = (m: MedicineLine) => (
    <Fragment key={m.id}>
      {said(m.name)} {said(m.strength)} <Dose line={m} />
      {chemistDoubts(pad, m).map((text) => (
        <Fragment key={text}>
          {" "}
          <Said text={text} doubt />
        </Fragment>
      ))}
    </Fragment>
  );

  const allergies = pad.allergies.filter((a) => !isDenied(a.text));
  if (allergies.length) blocks.push({ key: "allergy", node: <p className="p-allergy">ALLERGY: {texts(allergies)}</p> });
  row("no-allergy", "Allergy", texts(pad.allergies.filter((a) => isDenied(a.text))));
  // Silence here would read as "none". Nobody asked is a different thing, and the chemist can still ask.
  if (!pad.allergies.length) row("no-allergy", "Allergy", ["not asked"]);
  row("complaints", "Complaint", texts(pad.complaints));
  row("history", "History", texts(pad.history));
  const readings = vitalsLine(visit.patient.vitals).join(". ");
  const findings = texts(pad.findings);
  row("findings", "Examination", [readings, readings && findings.length > 0 && ". ", ...findings]);
  row("diagnosis", "Diagnosis", texts(pad.diagnosis));
  row(
    "taking",
    "Already taking, not ordered today",
    by("taking").map((m, i) => (
      <Fragment key={m.id}>
        {i > 0 && "; "}
        {whole(m)}
      </Fragment>
    )),
  );
  if (somethingOpen(pad)) blocks.push({ key: "confirm", node: <p className="p-fact p-confirm">{CONFIRM_LINE.en}</p> });
  if (orders.length) {
    blocks.push({ key: "rx", withNext: true, node: <RxSign className="p-rx" /> });
  }
  orders.forEach((m, i) => {
    const kept = [...m.marks, ...pad.marks.filter((mark) => mark.lineIds.includes(m.id))].filter(
      (mark, n, all) => mark.kept && mark.level === "stop" && all.findIndex((x) => x.message === mark.message) === n,
    );
    const doubts = chemistDoubts(pad, m);
    blocks.push({
      key: `m-${m.id}`,
      node: (
        <div className="p-med">
          <span className="p-no">{i + 1}</span>
          <div className="p-name">
            <p>
              <b>
                {said(m.name, "name")} {said(m.strength, !saysItAll(m) && needsStrength(m) ? "strength" : undefined)}
              </b>{" "}
              {said(m.form)}
              {m.previously && <span className="p-was"> (was {m.previously})</span>}
            </p>
            {m.generic && <p className="p-generic">{m.generic}</p>}
          </div>
          <div className="p-dose">
            <Dose line={m} />
          </div>
          <div className="p-days">{said(m.duration, saysItAll(m) ? undefined : "days")}</div>
          {(m.steps?.length || kept.length > 0 || doubts.length > 0) && (
            <div className="p-more">
              {m.steps?.map((s, n) => (
                <p key={n}>then {s.text}</p>
              ))}
              {doubts.map((text) => (
                <p key={text}>
                  <Said text={text} doubt />
                </p>
              ))}
              {kept.map((mark) => (
                <p key={mark.code + mark.message}>
                  Doctor kept this. {mark.message} Reason: {mark.kept?.reason}
                </p>
              ))}
            </div>
          )}
        </div>
      ),
    });
  });
  // "Stop five days before the operation" once printed as "Stop", so everything said about it goes with it.
  for (const m of by("stopped")) row(`s-${m.id}`, "Stop", [whole(m)]);
  row("tests", "Tests", texts(pad.tests));
  row("advice", "Advice", texts(pad.advice));
  const review = pad.review.value;
  blocks.push({
    key: "sign",
    node: (
      <div className="p-sign">
        <p>
          <b>Come back</b>{" "}
          {review ? (
            <Said
              text={[inDays(review.days), dayDate(review.date), review.reason && midLine(reasonText(review.reason, "en"))]
                .filter(Boolean)
                .join(", ")}
              doubt={pad.review.state === "check"}
            />
          ) : (
            said(pad.review, "date")
          )}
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


/** "Telma 40 mg" to stop and "Telma 80 mg" to take are two lines, and only the strength tells them apart. */
const medicineName = (m: MedicineLine) => [m.name.text, m.strength.state !== "check" && m.strength.text].filter(Boolean).join(" ");

/** The doctor's own words, exactly as said, for whatever the checked phrases can't say. */
const Words = ({ list }: { list: string[] }) => list.map((words) => <span key={words}>“{words}” </span>);

function patientBlocks(visit: Visit, pad: Pad): Block[] {
  const lang: PatientLang = visit.patient.lang;
  const t = patientLabels(lang);
  const orders = pad.medicines.filter(isOrder);
  const stopped = pad.medicines.filter((m) => m.status === "stopped");
  // With no fixed times of day to print, there is nothing to put under the sun and the moon.
  const daily = orders.flatMap((m) => (m.timing.value?.kind === "daily" && patientLine(pad, m, lang).settled && !inOwnWords(m) ? [m.timing.value] : []));
  const evening = daily.some((timing) => timing.evening > 0);
  const times = daily.length ? TIMES.filter((time) => time.key !== "evening" || evening) : [];

  /** Tablets and units are counted at each time of day. A syrup or a cream has one amount for every time. */
  const dose = (m: MedicineLine, timing: Extract<Timing, { kind: "daily" }>, key: (typeof TIMES)[number]["key"]) => {
    if (!timing[key]) return <span className="t-none">–</span>;
    const amount = m.amount.value;
    const unit = amountUnit(m);
    // A cream is put on, and a number under the sun would read as a count of something.
    const much = unit === "application" ? null : amountAt(timing, amount, unit, key);
    // When, but not how much. The words beside it say to ask.
    if (much === null) return <span className="t-dose">{unit || m.amount.text ? "✓" : half(timing[key])}</span>;
    return <span className="t-dose">{unit === "ml" ? `${much} ml` : half(much)}</span>;
  };

  const blocks: Block[] = [];
  if (somethingOpen(pad)) blocks.push({ key: "t-confirm", node: <p className="t-line t-confirm">{CONFIRM_LINE[lang]}</p> });
  // Some words stay in the doctor's English. Someone has to read them out to a patient who doesn't.
  const helper = readToYou(pad, lang, visit.segments);
  if (helper) blocks.push({ key: "t-helper", node: <p className="t-line">{helper}</p> });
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
    const how = patientLine(pad, m, lang);
    blocks.push({
      key: `t-${m.id}`,
      node: (
        <div className="t-row">
          <div>
            <p className="t-name" lang="en">
              {[m.name.text, how.settled && m.strength.text].filter(Boolean).join(" ")}
            </p>
            <p className="t-how">
              {how.text} <Words list={how.words} />
            </p>
          </div>
          <span className="t-times">
            {/* A dose the doctor hasn't confirmed must not reach the patient as a number to follow. */}
            {timing?.kind === "daily" && how.settled && !inOwnWords(m) && times.map(({ key }) => <span key={key}>{dose(m, timing, key)}</span>)}
          </span>
        </div>
      ),
    });
  }
  for (const m of stopped) {
    const how = patientLine(pad, m, lang);
    blocks.push({
      key: `t-${m.id}`,
      node: (
        <p className="t-line">
          <b lang="en">{medicineName(m)}</b> {how.text} {!how.settled && how.words.length > 0 && <span lang="en">Stop </span>}
          <Words list={how.words} />
        </p>
      ),
    });
  }
  // Today's paper has nothing to say about what is already taken, unless there is a doubt about it.
  for (const m of pad.medicines.filter((x) => x.status === "taking" && isUnsettled(pad, x))) {
    const how = patientLine(pad, m, lang);
    blocks.push({
      key: `t-${m.id}`,
      node: (
        <p className="t-line">
          <b lang="en">{medicineName(m)}</b> {how.text} <Words list={how.words} />
        </p>
      ),
    });
  }
  const line = (key: string, label: string, list: FactLine[], between: string) => {
    if (!list.length) return;
    blocks.push({
      key,
      node: (
        <p className="t-line">
          <b>{label}:</b>{" "}
          <span>
            {list.map((f, i) => (
              <Fragment key={f.id}>
                {i > 0 && between}
                <Said text={patientFact(f, lang, visit.segments)} doubt={f.state === "check"} ask={t.toConfirm} />
              </Fragment>
            ))}
          </span>
        </p>
      ),
    });
  };
  // Common advice has a checked phrase in each language. Everything else stays as it was said, because a guess could be wrong.
  line("t-tests", t.titleTests, pad.tests, ", ");
  line("t-advice", t.titleAdvice, pad.advice, lang === "hi" ? "। " : ". ");
  const { review } = pad;
  // Typed by hand and more than a date, it stands here as it does on the chemist's half.
  if (!review.value && review.state === "doctor" && review.text) blocks.push({ key: "t-back", node: <p className="t-line"><b>{t.titleReview}:</b> <Words list={[review.text]} /></p> });
  if (review.value || review.state === "check") {
    const words = reviewWords(review, lang);
    blocks.push({
      key: "t-back",
      node: (
        <p className="t-line">
          {review.value && review.state !== "check" ? (
            <>
              <b>{patientReview(review.value.date, lang, review.value.reason)}</b> <Words list={words ? [words] : []} />
            </>
          ) : (
            // The date is still a question, so the patient gets a line for the doctor to fill and not a guess.
            <>
              <b>{t.titleReview}:</b> ____________
            </>
          )}
        </p>
      ),
    });
  }
  return blocks;
}
