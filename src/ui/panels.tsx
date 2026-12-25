"use client";

import { useId, useState } from "react";
import type { Edit, FactLine, FactSection, Field, MedicineLine, Pad, Patient, TrayItem } from "@/domain/types";
import {
  caseOf,
  peopleSeen,
  setPatient,
  setPrevious,
  startPage,
  throwAway,
  toggleOffPaper,
  useStore,
  type Finished,
} from "@/client/visit/store";
import { isOffPaper, visitMarks, type Asked, type Visit } from "@/client/visit/visit";
import { hasContent, mustAsk, pageName, whoIs } from "@/client/visit/who";
import { Choices, clock, Proof } from "./bits";
import { ageSex, ageText, fromDate, knownAllergies, longDate, parseAge, parseWeight, VITALS } from "./format";
import { Bin } from "./icons";

type Common = {
  visit: Visit;
  pad: Pad;
  onEdit: (edit: Edit) => void;
  close: () => void;
};

// ---------- One medicine ----------

const FIELDS = [
  { key: "name", label: "Medicine", hint: "Dolo" },
  { key: "strength", label: "Strength", hint: "650 mg" },
  { key: "form", label: "Form", hint: "tablet, syrup, cream" },
  { key: "amount", label: "Each dose", hint: "1 tablet, 5 ml, 10 units" },
  { key: "timing", label: "When", hint: "1-0-1", quick: ["1-0-0", "0-0-1", "1-0-1", "1-1-1", "if needed", "once a week"] },
  { key: "food", label: "Food", hint: "after food", quick: ["before food", "after food", "with food", "empty stomach"] },
  { key: "duration", label: "How long", hint: "5 days", quick: ["3 days", "5 days", "7 days", "10 days", "1 month", "ongoing"] },
  { key: "condition", label: "Only if", hint: "if pain" },
  { key: "side", label: "Side", hint: "left, right, both" },
  { key: "route", label: "Where it goes", hint: "on the skin" },
  { key: "asSaid", label: "In your words", hint: "in a glass of water" },
] as const;

const NOT_SAID: Field<unknown> = { value: null, text: "", state: "blank", evidence: [] };

export function LinePanel({
  visit,
  pad,
  line,
  first,
  onEdit,
  close,
}: Common & { line: MedicineLine; /** The value to open for changing straight away. */ first?: Asked }) {
  const [editing, setEditing] = useState<string | null>(first ?? null);
  const notes = line.marks.filter((m) => m.level === "note");
  const source = [...line.marks, ...visitMarks(pad).filter((m) => m.lineIds.includes(line.id))].filter((m) => m.source);
  return (
    <>
      <Proof visit={visit} evidence={line.evidence} />
      {notes.length > 0 && (
        <div className="not-checked">
          <b>Not fully checked.</b>
          <ul>
            {notes.map((m) => (
              <li key={m.code + m.message}>{m.message}</li>
            ))}
          </ul>
        </div>
      )}
      <h3 className="panel-h">Change this line</h3>
      <ul className="fix">
        {FIELDS.map((f) => {
          const field = (line[f.key] ?? NOT_SAID) as Field<unknown>;
          return editing === f.key ? (
            <li key={f.key} className="fix-open">
              <FixForm
                label={f.label}
                hint={f.hint}
                value={field.text}
                choices={field.choices ?? ("quick" in f ? f.quick.map((q) => ({ label: q, value: q })) : [])}
                question={field.question}
                onCancel={() => setEditing(null)}
                onSave={(text) => {
                  onEdit({ kind: "field", lineId: line.id, field: f.key, text });
                  setEditing(null);
                }}
              />
            </li>
          ) : (
            <li key={f.key}>
              <button type="button" className="fix-row" onClick={() => setEditing(f.key)}>
                <span className="fix-label">{f.label}</span>
                <span className={field.text ? (field.state === "check" ? "doubt" : "") : "fix-none"}>{field.text || "not said"}</span>
                {field.state === "doctor" && <small>by you</small>}
              </button>
            </li>
          );
        })}
      </ul>
      {source.length > 0 && (
        <details className="why">
          <summary>Where these checks come from</summary>
          <ul>
            {source.map((m) => (
              <li key={m.code + m.message}>
                {m.message} <small>{m.source}</small>
              </li>
            ))}
          </ul>
        </details>
      )}
      <div className="panel-acts">
        <button
          type="button"
          className="btn btn-pen"
          onClick={() => {
            onEdit({ kind: "remove", lineId: line.id });
            close();
          }}
        >
          <Bin /> Take this line off
        </button>
      </div>
    </>
  );
}

function FixForm({
  label,
  hint,
  value,
  choices,
  question,
  onSave,
  onCancel,
}: {
  label: string;
  hint: string;
  value: string;
  choices: { label: string; detail?: string; value: string }[];
  question?: string;
  onSave: (text: string) => void;
  onCancel: () => void;
}) {
  const id = useId();
  const [text, setText] = useState(value);
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        onSave(text.trim());
      }}
      onKeyDown={(e) => {
        if (e.key !== "Escape") return;
        e.stopPropagation();
        onCancel();
      }}
    >
      <label className="label" htmlFor={id}>
        {question || label}
      </label>
      {choices.length > 0 && <Choices choices={choices} onPick={onSave} current={value} />}
      <div className="reason-own">
        <input
          id={id}
          className="field"
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder={`Such as ${hint}`}
          autoFocus
          maxLength={80}
        />
        <button type="submit" className="btn btn-main btn-small">
          Save
        </button>
        <button type="button" className="btn btn-small" onClick={onCancel}>
          Cancel
        </button>
      </div>
    </form>
  );
}

// ---------- One written line ----------

/** What a doctor may want to know and not want printed. An allergy or an order always prints. */
const CAN_STAY_OFF = new Set<FactSection>(["complaints", "history", "findings", "diagnosis"]);

export function FactPanel({ visit, line, section, onEdit, close }: Common & { line: FactLine; section: FactSection }) {
  const id = useId();
  const [text, setText] = useState(line.text);
  const off = isOffPaper(visit, line);
  return (
    <>
      {line.since ? (
        <p className="quiet">Written down on {longDate(line.since)}. Nobody has said it again today.</p>
      ) : (
        <Proof visit={visit} evidence={line.evidence} />
      )}
      {CAN_STAY_OFF.has(section) && !visit.sampleId && (
        <p className="off-choice">
          <span>{off ? "This line is not printed on either half." : "This line prints on the chemist’s half."}</span>
          <button
            type="button"
            className="btn btn-small"
            onClick={() => {
              toggleOffPaper(line);
              close();
            }}
          >
            {off ? "Print it after all" : "Keep it off the paper"}
          </button>
        </p>
      )}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (text.trim()) onEdit({ kind: "fact", section, lineId: line.id, text: text.trim() });
          close();
        }}
      >
        <label className="label" htmlFor={id}>
          Change the words
        </label>
        <input id={id} className="field" value={text} onChange={(e) => setText(e.target.value)} maxLength={160} />
        <div className="panel-acts">
          <button type="submit" className="btn btn-main" disabled={!text.trim()}>
            Save
          </button>
          <button
            type="button"
            className="btn btn-pen"
            onClick={() => {
              onEdit({ kind: "remove", lineId: line.id });
              close();
            }}
          >
            <Bin /> Take it off
          </button>
        </div>
      </form>
    </>
  );
}

export function ReviewPanel({ visit, pad, onEdit, close }: Common) {
  const id = useId();
  const [text, setText] = useState(pad.review.state === "blank" ? "" : pad.review.text);
  const save = (value: string) => {
    onEdit({ kind: "review", text: value });
    close();
  };
  return (
    <>
      {pad.review.evidence.length > 0 && <Proof visit={visit} evidence={pad.review.evidence} />}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          save(text.trim());
        }}
      >
        <label className="label" htmlFor={id}>
          Come back in
        </label>
        <Choices
          choices={["3 days", "5 days", "1 week", "2 weeks", "1 month", "3 months"].map((d) => ({ label: d, value: d }))}
          onPick={save}
        />
        <div className="reason-own">
          <input
            id={id}
            className="field"
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="Such as 10 days"
            maxLength={80}
          />
          <button type="submit" className="btn btn-main btn-small">
            Save
          </button>
        </div>
      </form>
    </>
  );
}

// ---------- Adding by hand ----------

const ADD: Record<FactSection | "medicines", { label: string; hint: string }> = {
  complaints: { label: "Complaint", hint: "Cough, 2 weeks" },
  history: { label: "History", hint: "Diabetes, 6 years" },
  allergies: { label: "Allergy", hint: "Penicillin" },
  findings: { label: "What you found", hint: "Chest clear" },
  diagnosis: { label: "Diagnosis", hint: "In your own words" },
  tests: { label: "Test", hint: "CBC" },
  advice: { label: "Advice", hint: "Drink more water" },
  medicines: { label: "Medicine line", hint: "Dolo 650 TDS after food 3 days" },
};

export function AddPanel({ section, visit, onEdit, close }: Common & { section: FactSection | "medicines" }) {
  const { settings } = useStore();
  const id = useId();
  const [text, setText] = useState("");
  const { label, hint } = ADD[section];
  const usual =
    section === "medicines"
      ? settings.habits.medicines
      : section === "findings"
        ? settings.phrases.findings
        : section === "advice"
          ? settings.phrases.advice
          : [];
  const add = (words: string) => {
    const clean = words.trim();
    if (!clean) return;
    const key = crypto.randomUUID();
    onEdit(section === "medicines" ? { kind: "add-medicine", id: key, text: clean } : { kind: "add-fact", section, id: key, text: clean });
    close();
  };
  return (
    <>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          add(text);
        }}
      >
        <label className="label" htmlFor={id}>
          {label}
        </label>
        <div className="reason-own">
          <input
            id={id}
            className="field"
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder={`Such as ${hint}`}
            data-first
            maxLength={160}
          />
          <button type="submit" className="btn btn-main btn-small" disabled={!text.trim()}>
            Add
          </button>
        </div>
      </form>
      {usual.length > 0 && (
        <>
          <h3 className="panel-h">{section === "medicines" ? "Your usual medicines" : "Your usual words"}</h3>
          {section === "medicines" ? (
            // A usual name still needs its strength and timing, so it goes in the box and not on the page.
            <Choices choices={usual.slice(0, 12).map((w) => ({ label: w, value: w }))} onPick={(w) => setText(`${w} `)} />
          ) : (
            <Choices choices={usual.slice(0, 12).map((w) => ({ label: w, value: w }))} onPick={add} />
          )}
        </>
      )}
      {section === "findings" && <Vitals visit={visit} />}
    </>
  );
}

function Vitals({ visit }: { visit: Visit }) {
  const { patient } = visit;
  return (
    <fieldset className="vitals">
      <legend className="panel-h">Readings</legend>
      {VITALS.map(({ key, label, unit, hint }) => (
        <label key={key}>
          <span className="label">
            {label}
            {unit && <small> {unit.trim()}</small>}
          </span>
          <input
            className="field"
            inputMode={key === "bp" ? "text" : "decimal"}
            defaultValue={patient.vitals[key] ?? ""}
            placeholder={hint}
            maxLength={9}
            onBlur={(e) => {
              const value = e.target.value.trim();
              if (value !== (patient.vitals[key] ?? "")) {
                setPatient({ ...patient, vitals: { ...patient.vitals, [key]: value || undefined } });
              }
            }}
          />
        </label>
      ))}
    </fieldset>
  );
}

// ---------- The patient ----------

/** What the doctor asked for that would change whose page this is. */
type Handing = { to: string; stay: string; onNew: () => void; onStay: () => void };

export function PatientPanel({ visit, pad, close }: Common) {
  const { finished } = useStore();
  const who = whoIs(visit, pad);
  const typed = visit.patient;
  // An old weight is shown as old. Putting it in the box would save it as today's.
  const kgToday = who.weightSince ? null : who.weightKg;
  const [name, setName] = useState(who.name);
  const [age, setAge] = useState(who.ageYears === null ? "" : inBox(who.ageYears));
  const [kg, setKg] = useState(kgToday === null ? "" : String(kgToday));
  const [sex, setSex] = useState(who.sex);
  const [lang, setLang] = useState(typed.lang);
  const [wrong, setWrong] = useState<{ age?: string; kg?: string }>({});
  const [handing, setHanding] = useState<Handing | null>(null);
  const [throwing, setThrowing] = useState(false);
  const wrongAge = useId();
  const wrongKg = useId();

  if (handing) return <WhosePage visit={visit} pad={pad} now={who.name} {...handing} onBack={() => setHanding(null)} />;

  const save = () => {
    const ageYears = parseAge(age);
    const weightKg = parseWeight(kg);
    if (ageYears === undefined || weightKg === undefined) {
      setWrong({
        age: ageYears === undefined ? "Age needs a number, such as 45, 8 months or 10 days." : undefined,
        kg: weightKg === undefined ? "Weight needs a number in kg, such as 14." : undefined,
      });
      return;
    }
    // What was heard stays heard until the doctor changes it. Saving a value that was in doubt settles it.
    const mine = <T,>(before: T | null, heard: T | null, now: T | null, doubt?: boolean) =>
      before === null && now === heard && !doubt ? null : now;
    const next: Patient = {
      ...typed,
      name: !typed.name && name.trim() === who.name && !who.doubt.name ? "" : name.trim(),
      ageYears: mine(typed.ageYears, who.ageYears, age === inBox(who.ageYears) ? who.ageYears : ageYears, who.doubt.ageYears),
      weightKg: mine(typed.weightKg, kgToday, weightKg, who.doubt.weightKg),
      sex: mine(typed.sex, who.sex, sex, who.doubt.sex),
      lang,
    };
    const keep = () => {
      setPatient(next);
      close();
    };
    if (!mustAsk(visit, who.name, { name })) return keep();
    const mineOnly = (field: "ageYears" | "weightKg" | "sex") => (next[field] !== typed[field] ? next[field] : null);
    setHanding({
      to: name.trim(),
      stay: `Same person, change the name to ${name.trim()}`,
      onNew: () => {
        // Only what was typed just now is about the new patient.
        const patient = { name: name.trim(), ageYears: mineOnly("ageYears"), weightKg: mineOnly("weightKg"), sex: mineOnly("sex"), lang };
        void startPage({ patient: patient as Partial<Patient> }).then(close);
      },
      onStay: keep,
    });
  };

  const pick = (before: Finished) => {
    // A sample or a hard case is nobody's page, so the person picked gets one of their own.
    if (visit.sampleId || caseOf(visit)) return void startPage({ before }).then(close);
    const { id: patientId, name: theirs } = before.visit.patient;
    const link = () => {
      setPrevious(before);
      close();
    };
    if (!mustAsk(visit, who.name, { name: theirs, patientId })) return link();
    const to = theirs || "this patient";
    setHanding({
      to,
      stay: `It is all ${theirs ? `${theirs}’s` : "about this patient"}, keep it on this page`,
      onNew: () => void startPage({ before }).then(close),
      onStay: link,
    });
  };

  const others = peopleSeen(finished).filter((f) => f.visit.patient.id !== typed.id);
  return (
    <>
      <form
        className="patient-form"
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          save();
        }}
      >
        <label className="span-2">
          <span className="label">Name, invented</span>
          <input
            className="field"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Such as Asha K."
            maxLength={60}
            autoComplete="off"
            data-first
          />
        </label>
        <label>
          <span className="label">Age</span>
          <input
            className="field"
            value={age}
            onChange={(e) => setAge(e.target.value)}
            placeholder="45, or 8 months"
            maxLength={24}
            aria-invalid={Boolean(wrong.age)}
            aria-describedby={wrong.age ? wrongAge : undefined}
          />
        </label>
        <label>
          <span className="label">Weight in kg</span>
          <input
            className="field"
            inputMode="decimal"
            value={kg}
            onChange={(e) => setKg(e.target.value)}
            placeholder={who.weightSince ? `${who.weightKg} ${fromDate(who.weightSince)}` : "Such as 14"}
            maxLength={12}
            aria-invalid={Boolean(wrong.kg)}
            aria-describedby={wrong.kg ? wrongKg : undefined}
          />
        </label>
        {(wrong.age || wrong.kg) && (
          <div className="span-2 wrong" role="alert">
            {wrong.age && <p id={wrongAge}>{wrong.age}</p>}
            {wrong.kg && <p id={wrongKg}>{wrong.kg}</p>}
          </div>
        )}
        <fieldset className="span-2 pick">
          <legend className="label">Sex</legend>
          {(["F", "M", "other"] as const).map((one) => (
            <label key={one} className="pick-one">
              <input type="radio" name="sex" checked={sex === one} onChange={() => setSex(one)} />
              <span>{{ F: "Female", M: "Male", other: "Other" }[one]}</span>
            </label>
          ))}
        </fieldset>
        <fieldset className="span-2 pick">
          <legend className="label">Patient reads</legend>
          {(["hi", "ta", "en"] as const).map((one) => (
            <label key={one} className="pick-one">
              <input type="radio" name="lang" checked={lang === one} onChange={() => setLang(one)} />
              <span lang={one}>{{ hi: "हिन्दी", ta: "தமிழ்", en: "English" }[one]}</span>
            </label>
          ))}
        </fieldset>
        <div className="panel-acts span-2">
          <button type="submit" className="btn btn-main">
            Save
          </button>
        </div>
      </form>
      {others.length > 0 && (
        <>
          <h3 className="panel-h">Seen before</h3>
          <ul className="fix">
            {others.slice(0, 8).map((f) => (
              <li key={f.visit.id}>
                <button type="button" className="fix-row" onClick={() => pick(f)}>
                  <span>
                    {f.visit.patient.name || "No name"} <small>{ageSex(f.visit.patient)}</small>
                    {knownAllergies(f.pad).length > 0 && (
                      <small className="seen-allergy">Allergy: {knownAllergies(f.pad).join(", ")}</small>
                    )}
                  </span>
                  <small>{longDate(f.visit.date)}</small>
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
      {!visit.sampleId && (hasContent(visit) || typed.name) && (
        <div className="throw">
          {throwing ? (
            <>
              <p>Everything on this page goes, with its sound. It can’t be brought back.</p>
              <div className="panel-acts">
                <button
                  type="button"
                  className="btn btn-pen"
                  onClick={() => {
                    throwAway();
                    close();
                  }}
                >
                  <Bin /> Throw it away
                </button>
                <button type="button" className="btn" onClick={() => setThrowing(false)}>
                  Keep it
                </button>
              </div>
            </>
          ) : (
            <button type="button" className="btn btn-plain btn-small" onClick={() => setThrowing(true)}>
              <Bin size={18} /> Throw this page away
            </button>
          )}
        </div>
      )}
    </>
  );
}

/** An age as it would be typed, so opening and saving the box changes nothing. */
const inBox = (years: number | null) => (years === null ? "" : ageText(years).replace(/ y$/, ""));

/** What is on a page, in a line or two, so nobody has to remember. */
function onPage(visit: Visit, pad: Pad): string[] {
  const medicines = pad.medicines
    .filter((m) => m.status !== "cancelled")
    .map((m) => [m.name.text, m.strength.text].filter(Boolean).join(" "));
  const facts = [
    ...pad.allergies.map((a) => `Allergy: ${a.text}`),
    ...pad.complaints.map((c) => c.text),
    ...pad.history.map((h) => h.text),
  ];
  const all = [...medicines, ...facts].filter(Boolean);
  return all.length ? all : visit.segments.length ? [pageName(visit)] : [];
}

/** Asked before a page that has anything on it can go to somebody else. */
function WhosePage({
  visit,
  pad,
  now,
  to,
  stay,
  onNew,
  onStay,
  onBack,
}: Handing & { visit: Visit; pad: Pad; now: string; onBack: () => void }) {
  const list = onPage(visit, pad);
  return (
    <div className="whose">
      <p>
        <b>
          {visit.printedAt ? "This page was printed" : "This page already has something on it"}
          {now && ` for ${now.replace(/\.$/, "")}`}.
        </b>
      </p>
      {list.length > 0 && (
        <ul className="whose-list">
          {list.slice(0, 8).map((text) => (
            <li key={text}>{text}</li>
          ))}
          {list.length > 8 && <li>and {list.length - 8} more</li>}
        </ul>
      )}
      <div className="whose-acts">
        <button type="button" className="btn btn-main" onClick={onNew} autoFocus>
          Start a new page for {to}
        </button>
        <button type="button" className="btn" onClick={onStay}>
          {stay}
        </button>
        <button type="button" className="btn btn-plain" onClick={onBack}>
          Go back
        </button>
      </div>
      <p className="quiet">
        {visit.printedAt
          ? "A new page finishes this visit and keeps it under “Seen before”."
          : "This page is kept, and waits at the foot of the screen."}
      </p>
    </div>
  );
}

// ---------- Heard, not used ----------

export function TrayPanel({ visit, pad, onEdit, close }: Common) {
  if (!pad.tray.length) {
    return (
      <p className="quiet">
        {visit.segments.length
          ? "We noticed no words left over. Read the page before you sign."
          : "Nothing has been heard yet. Words we notice but don’t use will be listed here, with the reason."}
      </p>
    );
  }
  const sorted = [...pad.tray].sort((a, b) => Number(b.important) - Number(a.important));
  return (
    <>
      <p className="quiet">Words we noticed but didn’t use. Read the page before you sign.</p>
      <ul className="tray">
        {sorted.map((item) => (
          <TrayRow key={item.id} item={item} visit={visit} onEdit={onEdit} close={close} />
        ))}
      </ul>
    </>
  );
}

const PLACES: { section: FactSection | "medicines"; label: string }[] = [
  { section: "medicines", label: "Medicine" },
  { section: "complaints", label: "Complaint" },
  { section: "history", label: "History" },
  { section: "allergies", label: "Allergy" },
  { section: "tests", label: "Test" },
  { section: "advice", label: "Advice" },
];

/** Buttons that put unused words on the page by hand. */
export function PlaceWords({ words, onEdit, after }: { words: string; onEdit: Common["onEdit"]; after?: () => void }) {
  return (
    <Choices
      choices={PLACES.map((p) => ({ label: p.label, value: p.section }))}
      onPick={(place) => {
        const id = crypto.randomUUID();
        const section = place as FactSection | "medicines";
        onEdit(section === "medicines" ? { kind: "add-medicine", id, text: words } : { kind: "add-fact", section, id, text: words });
        after?.();
      }}
    />
  );
}

function TrayRow({ item, visit, onEdit, close }: { item: TrayItem; visit: Visit; onEdit: Common["onEdit"]; close: () => void }) {
  const [placing, setPlacing] = useState(false);
  const at = visit.segments.find((s) => s.id === item.evidence[0]?.segmentId);
  const spoken = at && (at.source === "mic" || at.source === "upload");
  return (
    <li className={item.important ? "tray-row tray-look" : "tray-row"}>
      <p className="tray-words">“{item.text}”</p>
      <p className="tray-why">
        {item.important && <b>Look at this. </b>}
        {item.reason.replace(/[^.?!]$/, "$&.")}
        {spoken && ` Heard at ${clock(at.startMs)}.`}
      </p>
      {placing ? (
        <div className="ask-row">
          <span>Put it under</span>
          <PlaceWords
            words={item.text}
            onEdit={onEdit}
            after={() => {
              onEdit({ kind: "dismiss-tray", id: item.id });
              close();
            }}
          />
        </div>
      ) : (
        <div className="choices">
          <button type="button" className="choice" onClick={() => setPlacing(true)}>
            <b>Use it</b>
          </button>
          <button type="button" className="choice" onClick={() => onEdit({ kind: "dismiss-tray", id: item.id })}>
            <b>Leave it out</b>
          </button>
        </div>
      )}
    </li>
  );
}
