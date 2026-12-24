"use client";

import { useId, useState } from "react";
import type { Edit, FactLine, FactSection, Field, MedicineLine, Pad, Patient, TrayItem } from "@/domain/types";
import { setPatient, setPrevious, useStore, type Finished } from "@/client/visit/store";
import type { Asked, Visit } from "@/client/visit/visit";
import { Choices, clock, Proof } from "./bits";
import { ageSex, longDate, VITALS } from "./format";
import { Bin } from "./icons";
import { withHeard } from "./Paper";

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
] as const;

export function LinePanel({
  visit,
  line,
  first,
  onEdit,
  close,
}: Common & { line: MedicineLine; /** The value to open for changing straight away. */ first?: Asked }) {
  const [editing, setEditing] = useState<string | null>(first ?? null);
  const notes = line.marks.filter((m) => m.level === "note");
  const source = line.marks.filter((m) => m.source);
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
          const field = line[f.key] as Field<unknown>;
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
              <li key={m.code}>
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

export function FactPanel({ visit, line, section, onEdit, close }: Common & { line: FactLine; section: FactSection }) {
  const id = useId();
  const [text, setText] = useState(line.text);
  return (
    <>
      <Proof visit={visit} evidence={line.evidence} />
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

export function PatientPanel({ visit, close }: Common) {
  const { finished } = useStore();
  const heard = withHeard(visit);
  const [p, setP] = useState<Patient>(heard);
  const number = (text: string, max: number) => {
    const n = Number(text.replace(",", "."));
    return text.trim() && n > 0 && n <= max ? n : null;
  };
  return (
    <>
      <form
        className="patient-form"
        onSubmit={(e) => {
          e.preventDefault();
          setPatient(p);
          close();
        }}
      >
        <label className="span-2">
          <span className="label">Name, invented</span>
          <input
            className="field"
            value={p.name}
            onChange={(e) => setP({ ...p, name: e.target.value })}
            placeholder="Such as Asha K."
            maxLength={60}
            autoComplete="off"
            data-first
          />
        </label>
        <label>
          <span className="label">Age in years</span>
          <input
            className="field"
            inputMode="decimal"
            defaultValue={p.ageYears ?? ""}
            onChange={(e) => setP({ ...p, ageYears: number(e.target.value, 120) })}
            placeholder="Such as 45, or 0.5"
          />
        </label>
        <label>
          <span className="label">Weight in kg</span>
          <input
            className="field"
            inputMode="decimal"
            defaultValue={p.weightKg ?? ""}
            onChange={(e) => setP({ ...p, weightKg: number(e.target.value, 300) })}
            placeholder="Such as 14"
          />
        </label>
        <fieldset className="span-2 pick">
          <legend className="label">Sex</legend>
          {(["F", "M", "other"] as const).map((sex) => (
            <label key={sex} className="pick-one">
              <input type="radio" name="sex" checked={p.sex === sex} onChange={() => setP({ ...p, sex })} />
              <span>{{ F: "Female", M: "Male", other: "Other" }[sex]}</span>
            </label>
          ))}
        </fieldset>
        <fieldset className="span-2 pick">
          <legend className="label">Patient reads</legend>
          {(["hi", "ta", "en"] as const).map((lang) => (
            <label key={lang} className="pick-one">
              <input type="radio" name="lang" checked={p.lang === lang} onChange={() => setP({ ...p, lang })} />
              <span lang={lang}>{{ hi: "हिन्दी", ta: "தமிழ்", en: "English" }[lang]}</span>
            </label>
          ))}
        </fieldset>
        <div className="panel-acts span-2">
          <button type="submit" className="btn btn-main">
            Save
          </button>
        </div>
      </form>
      {!visit.previous && finished.length > 0 && (
        <>
          <h3 className="panel-h">Seen before</h3>
          <ul className="fix">
            {finished.slice(0, 8).map((f) => (
              <Before key={f.visit.id} finished={f} onPick={close} />
            ))}
          </ul>
        </>
      )}
    </>
  );
}

function Before({ finished, onPick }: { finished: Finished; onPick: () => void }) {
  const p = finished.visit.patient;
  return (
    <li>
      <button
        type="button"
        className="fix-row"
        onClick={() => {
          setPrevious(finished);
          onPick();
        }}
      >
        <span>
          {p.name || "No name"} <small>{ageSex(p)}</small>
        </span>
        <small>{longDate(finished.visit.date)}</small>
      </button>
    </li>
  );
}

// ---------- Heard, not used ----------

export function TrayPanel({ visit, pad, onEdit, close }: Common) {
  if (!pad.tray.length) {
    return (
      <p className="quiet">
        {visit.segments.length
          ? "Every medical word that was heard is on the page."
          : "Nothing has been heard yet. Anything left off the page will be listed here, with the reason."}
      </p>
    );
  }
  const sorted = [...pad.tray].sort((a, b) => Number(b.important) - Number(a.important));
  return (
    <>
      <p className="quiet">These words were heard and left off the page. Nothing disappears without being listed here.</p>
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
