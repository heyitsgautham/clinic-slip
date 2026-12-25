"use client";

// Everything that lies around the paper: the ways in, the samples, the hard cases, and the line that says what is going on.

import { useId, useRef, useState } from "react";
import type { Patient } from "@/domain/types";
import type { Visit } from "@/client/visit/visit";
import { CASES, REPEAT_TRY, type HardCase } from "@/samples/cases";
import { SAMPLES } from "@/samples/visits";
import { ageSex, plural } from "./format";
import { Camera, Mic, Pen, Printer, Sound, Square, StopSign } from "./icons";

// ---------- Samples and hard cases ----------

type TryProps = {
  visit: Visit;
  /** True while recording. Opening another visit then would cut a patient off mid-sentence. */
  busy: boolean;
  onSample: (id: string) => void;
  onCase: (c: HardCase) => void;
};

export function TryList({ visit, busy, onSample, onCase }: TryProps) {
  return (
    <nav className="try" aria-label="Visits to try" inert={busy}>
      <h2>Samples</h2>
      <ul className="try-row">
        {SAMPLES.map((s) => (
          <li key={s.id}>
            <button
              type="button"
              className="try-item"
              aria-current={visit.sampleId === s.id ? "true" : undefined}
              onClick={() => onSample(s.id)}
            >
              <b>{s.title}</b>
              <small>{s.about}</small>
            </button>
          </li>
        ))}
      </ul>
      <h2>
        Hard cases<span className="wide-only">, run live</span>
      </h2>
      <ul className="try-row">
        {CASES.map((c) => (
          <li key={c.id}>
            <button type="button" className="try-item" aria-current={visit.caseId === c.id ? "true" : undefined} onClick={() => onCase(c)}>
              <b>{c.title}</b>
              <small>{c.watch}</small>
            </button>
          </li>
        ))}
      </ul>
    </nav>
  );
}

// ---------- Type or paste ----------

export type Typed = { text: string; doctorOnly: boolean };

/** The most words one visit can hold. The reader refuses more than this. */
const MOST_LETTERS = 40_000;
const countOf = (n: number) => n.toLocaleString("en-IN");

export function TypePanel({
  start,
  about,
  patient,
  offline,
  used,
  draft,
  onDraft,
  onWrite,
  onPatient,
}: {
  start: string;
  about: HardCase | null;
  patient: Patient;
  offline: boolean;
  /** Letters already on this visit. */
  used: number;
  /** What was being typed for this patient when the panel last closed. */
  draft: Typed | null;
  onDraft: (typed: Typed) => void;
  onWrite: (typed: Typed) => void;
  onPatient: () => void;
}) {
  const id = useId();
  const [{ text, doctorOnly }, setTyped] = useState<Typed>(draft ?? { text: start, doctorOnly: false });
  const change = (more: Partial<Typed>) => {
    const typed = { text, doctorOnly, ...more };
    setTyped(typed);
    onDraft(typed);
  };
  const over = text.trim().length + used - MOST_LETTERS;
  const wrong = useId();
  const who = [ageSex(patient), patient.weightKg === null ? "no weight" : `${patient.weightKg} kg`].filter(Boolean).join(", ");
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (text.trim() && over <= 0) onWrite({ text: text.trim(), doctorOnly });
      }}
    >
      {about && (
        <p className="watch-for">
          <b>What to look for.</b> {about.watch} Change any word and run it again.
        </p>
      )}
      <label className="label" htmlFor={id}>
        What was said, for one patient
      </label>
      <textarea
        id={id}
        className="field"
        rows={about ? 7 : 8}
        value={text}
        onChange={(e) => change({ text: e.target.value })}
        placeholder={"Dolo 650 TDS after food 3 days, review 5 days\n\nor a whole conversation, in English, Hindi or Tamil"}
        data-first
        aria-invalid={over > 0}
        aria-describedby={over > 0 ? wrong : undefined}
        onKeyDown={(e) => {
          if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) e.currentTarget.form?.requestSubmit();
        }}
      />
      {over > 0 && (
        <p id={wrong} className="wrong" role="alert">
          Too long by {countOf(over)} letters. One visit can hold {countOf(MOST_LETTERS)}
          {used > 0 && `, and ${countOf(used)} are already on this page`}. Nothing has been cut. Take some out, or paste it as two visits.
        </p>
      )}
      <label className="check">
        <input type="checkbox" checked={doctorOnly} onChange={(e) => change({ doctorOnly: e.target.checked })} />
        <span>All of this is the doctor speaking</span>
      </label>
      {about && (
        <p className="quiet">
          Patient: {who || "no details"}.{" "}
          <button type="button" className="link" onClick={onPatient}>
            Change
          </button>
        </p>
      )}
      {offline && (
        <p className="note-amber">
          You are offline. These words will be saved and read when the connection is back. You can still add lines by hand with the + marks
          on the page.
        </p>
      )}
      <div className="panel-acts">
        <button type="submit" className="btn btn-main" disabled={!text.trim() || over > 0}>
          Write it on the page
        </button>
      </div>
    </form>
  );
}

export const RepeatHint = ({ onTry }: { onTry: (text: string) => void }) => (
  <p>
    <b>One sentence wrote this.</b> Say “{REPEAT_TRY}” yourself, or{" "}
    <button type="button" className="link" onClick={() => onTry(REPEAT_TRY)}>
      type it
    </button>
    .
  </p>
);

// ---------- The bar under the thumb ----------

export type BarProps = {
  recording: boolean;
  /** Something else took the microphone. */
  paused: boolean;
  starting: boolean;
  /** 0 to 1, how loud the room is now. */
  level: number;
  clock: string;
  stops: number;
  empty: boolean;
  /** The count of open questions. Beside print on a desk, above the buttons on a phone. */
  asks: React.ReactNode;
  /** What was heard and not used. Only on a desk, where there is room beside the status. */
  tray: React.ReactNode;
  onMic: () => void;
  onType: () => void;
  onAudio: (file: File) => void;
  onPhoto: (file: File) => void;
  onPrint: () => void;
  children: React.ReactNode;
};

export function Bar(p: BarProps) {
  const on = p.recording && !p.paused;
  return (
    <div className="bar on-desk">
      <div className="bar-top">
        {p.tray}
        <div className="bar-status">
          {p.recording ? (
            <p className="recording">
              <span className={p.paused ? "rec-light rec-paused" : "rec-light"} aria-hidden="true" />
              <b>{p.paused ? "Paused" : "Recording"}</b> <span className="rec-clock">{p.clock}</span>
              <span className="rec-level" aria-hidden="true">
                <i style={{ transform: `scaleX(${Math.min(1, p.level)})` }} />
              </span>
            </p>
          ) : null}
          <div className="status-text">{p.children}</div>
        </div>
      </div>
      <div className="bar-row">
        <button type="button" className="way way-type" onClick={p.onType}>
          <Pen size={22} />
          <span>Type or paste</span>
        </button>
        <FileWay
          label="Audio file"
          accept="audio/*,video/mp4,.m4a,.ogg,.opus"
          onFile={p.onAudio}
          className="way-audio"
          icon={<Sound size={22} />}
        />
        <button type="button" className={`mic ${on ? "mic-on" : ""}`} onClick={p.onMic} disabled={p.starting} aria-pressed={on}>
          <span className="mic-dot">{on ? <Square size={24} /> : <Mic size={28} />}</span>
          <span>{on ? "Finish" : p.starting ? "Starting" : p.paused ? "Carry on" : "Speak"}</span>
        </button>
        <FileWay label="Photo" accept="image/*" onFile={p.onPhoto} className="way-photo" icon={<Camera size={22} />} />
        <div className="way-out">
          {p.asks}
          <button type="button" className={`way-print ${p.stops ? "way-print-stop" : ""}`} onClick={p.onPrint} disabled={p.empty}>
            {p.stops ? <StopSign size={22} /> : <Printer size={22} />}
            <span>{p.stops ? `${p.stops} to check` : "Print"}</span>
          </button>
        </div>
      </div>
    </div>
  );
}

function FileWay({
  label,
  accept,
  onFile,
  icon,
  className,
}: {
  label: string;
  accept: string;
  onFile: (file: File) => void;
  icon: React.ReactNode;
  className: string;
}) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <>
      <button type="button" className={`way ${className}`} onClick={() => input.current?.click()}>
        {icon}
        <span>{label}</span>
      </button>
      <input
        ref={input}
        type="file"
        accept={accept}
        hidden
        aria-label={label}
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) onFile(file);
          // Lets the same file be picked again after a failure.
          e.target.value = "";
        }}
      />
    </>
  );
}

export const waitingWords = (n: number) => `${plural(n, "piece")} of sound waiting`;
