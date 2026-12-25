"use client";

import { Fragment, useId, useState } from "react";
import type { Edit, FactLine, FactSection, Mark, MedicineLine, Pad } from "@/domain/types";
import { reasonText } from "@/domain/review";
import { changesSince } from "@/client/visit/changes";
import type { Settings } from "@/client/visit/settings";
import { stillArriving, type Finished } from "@/client/visit/store";
import {
  asksOf,
  countMedicines,
  isHold,
  isOffPaper,
  keepMark,
  keepOf,
  saysItAll,
  visitMarks,
  whoseElse,
  type Asked,
  type Visit,
} from "@/client/visit/visit";
import { someoneElseAt, whoIs } from "@/client/visit/who";
import { Bit, Choices, TrayButton } from "./bits";
import {
  ageSex,
  ageText,
  conditionInEnglish,
  dayDate,
  fromDate,
  howMuch,
  inDays,
  isDenied,
  isOpenStop,
  knownAllergies,
  longDate,
  medicinesOf,
  needsStrength,
  plural,
  REASONS,
  sexText,
  shortDate,
  vitalsLine,
} from "./format";
import { Ask, Plus, RxSign, StopSign, Tick, Undo } from "./icons";

export type View =
  | { kind: "line"; id: string; field?: Asked }
  | { kind: "fact"; section: FactSection; id: string }
  | { kind: "review" }
  | { kind: "tray" }
  | { kind: "patient" }
  | { kind: "add"; section: FactSection | "medicines" }
  | { kind: "type"; text?: string };

type Props = {
  visit: Visit;
  pad: Pad;
  settings: Settings;
  open: (view: View) => void;
  view: View | null;
  onEdit: (edit: Edit) => void;
  onUndo: (edit: Edit) => void;
  /** False on the first paint, so a finished page doesn't perform. */
  live: boolean;
  /** People with a name like this one who were here before. The print waits until the doctor says who this is. */
  people: Finished[];
  onSame: (one: Finished) => void;
  onOther: () => void;
  /** Medicines said for somebody else go to a page of their own. */
  onMove: (name: string, lines: MedicineLine[]) => void;
  /** On a phone the way to what wasn't used is at the foot of the paper. On a desk it is in the dock. */
  tray?: boolean;
};

export function Paper(props: Props) {
  const { visit, pad, settings, open, live } = props;
  const orders = pad.medicines.filter((m) => m.status === "new" || m.status === "continue" || m.status === "changed");
  const by = (status: MedicineLine["status"]) => pad.medicines.filter((m) => m.status === status);
  const taking = by("taking");
  const stopped = by("stopped");
  const cancelled = by("cancelled");
  const changes = visit.previous ? changesSince(visit.previous, pad, visit.patient.vitals) : [];

  return (
    <article className="paper" data-live={live || undefined} aria-label="Prescription">
      <h2 className="sr">Prescription</h2>
      <Letterhead settings={settings} />
      <PatientStrip visit={visit} pad={pad} open={open} />
      {props.people.length > 0 && <SeenBefore people={props.people} onSame={props.onSame} onOther={props.onOther} />}
      <div className="columns">
        <div className="col-story">
          <Facts {...props} section="complaints" title="Complaint" lines={pad.complaints} />
          <Facts {...props} section="history" title="History" lines={pad.history} />
          <Facts {...props} section="findings" title="Examination" lines={pad.findings} before={vitalsLine(visit.patient.vitals)} />
          <Facts {...props} section="diagnosis" title="Diagnosis" lines={pad.diagnosis} />
          <Facts {...props} section="tests" title="Tests" lines={pad.tests} />
        </div>
        <div className="col-orders">
          <div className="rx-head">
            <h3>
              <span className="sr">Medicines</span>
              <RxSign className="rx-sign" />
            </h3>
            {visit.previous && (
              <p className="since">
                <b>Since {shortDate(visit.previous.date)}</b> {changes.length ? changes.join(". ") + "." : "No change yet."}
              </p>
            )}
            <AddButton onClick={() => open({ kind: "add", section: "medicines" })} label="Add a medicine" />
          </div>
          <VisitMarks {...props} />
          <ol className="orders">
            {orders.map((line, i) => (
              <Medicine key={line.id} {...props} line={line} number={i + 1} />
            ))}
            {orders.length === 0 && (
              <li className="empty">{visit.previous ? "Say “same medicines”, or say each one." : "No medicines yet."}</li>
            )}
          </ol>
          {taking.length > 0 && (
            <Group title="Already taking" note="not ordered today">
              {taking.map((line) => (
                <Medicine key={line.id} {...props} line={line} />
              ))}
            </Group>
          )}
          {stopped.length > 0 && (
            <Group title="Stop taking">
              {stopped.map((line) => (
                <Medicine key={line.id} {...props} line={line} />
              ))}
            </Group>
          )}
          {cancelled.length > 0 && (
            <Group title="Cancelled" note="said, then taken back">
              {cancelled.map((line) => (
                <Medicine key={line.id} {...props} line={line} />
              ))}
            </Group>
          )}
          <div className="closing">
            <Facts {...props} section="advice" title="Advice" lines={pad.advice} />
            <Review {...props} />
          </div>
        </div>
      </div>
      <Foot pad={pad}>{props.tray && <TrayButton pad={pad} onOpen={() => open({ kind: "tray" })} />}</Foot>
      <div className="foot-rest">
        {pad.medicines.length > 1 && <p>Checked for the same ingredient twice and for a short list of dangerous pairs. Other interactions are not checked.</p>}
        <p className="hours">{settings.letterhead.hours}</p>
      </div>
    </article>
  );
}

function Letterhead({ settings: { letterhead: l } }: { settings: Settings }) {
  return (
    <header className="letterhead">
      <div>
        <p className="doctor">{l.doctor}</p>
        <p>{l.degrees}</p>
        <p>{l.regNo}</p>
      </div>
      <div className="clinic">
        <p className="clinic-name">{l.clinic}</p>
        <p>{l.address}</p>
        <p>{l.phone}</p>
      </div>
    </header>
  );
}

function PatientStrip({ visit, pad, open }: { visit: Visit; pad: Pad; open: Props["open"] }) {
  const p = whoIs(visit, pad);
  const kg = p.weightKg === null ? "" : `${p.weightKg} kg`;
  return (
    <div className="patient">
      <button type="button" className="patient-line" onClick={() => open({ kind: "patient" })}>
        <Slot label="Patient" value={p.name} doubt={p.doubt.name} wide />
        <Slot
          label="Age / sex"
          value={
            (p.ageYears !== null || p.sex) && (
              <>
                <Part text={p.ageYears === null ? "" : ageText(p.ageYears)} gap="age" doubt={p.doubt.ageYears} /> /{" "}
                <Part text={sexText(p.sex)} gap="sex" doubt={p.doubt.sex} />
              </>
            )
          }
        />
        <Slot label="Weight" value={kg} doubt={p.doubt.weightKg} since={p.weightSince} />
        <Slot label="Date" value={longDate(visit.date)} />
        <span className="sr">Change the patient</span>
      </button>
      <div className={`allergy ${pad.allergies.some((a) => !isDenied(a.text)) ? "allergy-known" : ""}`}>
        <span className="allergy-label">Allergy</span>
        {pad.allergies.length ? (
          pad.allergies.map((a) => (
            <button
              key={a.id}
              type="button"
              className={`allergy-name ${isDenied(a.text) ? "allergy-denied" : ""} ${a.state === "check" ? "doubt" : ""}`}
              onClick={() => open({ kind: "fact", section: "allergies", id: a.id })}
            >
              {a.text}
              {a.since && <small> {fromDate(a.since)}</small>}
              {a.state === "check" && <span className="sr"> (check this)</span>}
            </button>
          ))
        ) : (
          <button type="button" className="gap" onClick={() => open({ kind: "add", section: "allergies" })}>
            not asked yet
          </button>
        )}
      </div>
    </div>
  );
}

/** One of two values in a slot. The one nobody gave is a gap with its name in it. */
const Part = ({ text, gap, doubt }: { text: string; gap: string; doubt?: boolean }) =>
  text ? (
    <span className={doubt ? "doubt" : ""}>
      {text}
      {doubt && <span className="sr"> (check this)</span>}
    </span>
  ) : (
    <span className="gap">
      <span className="sr">not given: </span>
      {gap}
    </span>
  );

/**
 * Everyone this could be, with what is known about each.
 * It stands on the paper and holds the print, because a bar at the foot of the screen was once ignored and an allergy with it.
 */
function SeenBefore({ people, onSame, onOther }: { people: Finished[]; onSame: Props["onSame"]; onOther: () => void }) {
  return (
    <section className="stop seen" data-stop aria-label="Seen before">
      <p className="stop-q" tabIndex={-1}>
        <StopSign size={22} />
        <span>
          <b>Is this the same person?</b> Nothing more crosses to this page, and it can’t be printed, until you answer.
        </span>
      </p>
      <ul>
        {people.map((f) => (
          <li key={f.visit.id}>
            <div>
              <p>
                <b>{f.visit.patient.name}</b>
                {ageSex(f.visit.patient) && `, ${ageSex(f.visit.patient)},`}{" "}
                {f.signedAt ? `was here on ${shortDate(f.visit.date)}` : `has a page that isn’t finished, from ${shortDate(f.visit.date)}`}
                {!f.signedAt && stillArriving(f.visit) && ". It is still being read"}
              </p>
              <p>
                {knownAllergies(f.pad).length ? (
                  <b className="seen-allergy">Allergy: {knownAllergies(f.pad).join(", ")}</b>
                ) : f.pad.allergies.length ? (
                  f.pad.allergies.map((a) => a.text).join(", ")
                ) : (
                  "Nobody asked about allergies"
                )}
              </p>
              {medicinesOf(f.pad).length > 0 && <p>{medicinesOf(f.pad).join(", ")}</p>}
            </div>
            <button type="button" className="btn btn-pen btn-small" onClick={() => onSame(f)}>
              Same person
              {people.length > 1 && <span className="sr"> as {knownAllergies(f.pad).join(", ") || medicinesOf(f.pad).join(", ")}</span>}
            </button>
          </li>
        ))}
      </ul>
      <button type="button" className="btn btn-pen btn-small" onClick={onOther}>
        Someone else
      </button>
    </section>
  );
}

function Slot({
  label,
  value,
  doubt,
  since,
  wide,
}: {
  label: string;
  value: React.ReactNode;
  doubt?: boolean;
  since?: string;
  wide?: boolean;
}) {
  return (
    <span className={`slot ${wide ? "slot-wide" : ""}`}>
      <span className="slot-label">{label}</span>
      <span className={value ? "slot-value" : "slot-value slot-empty"}>
        {value ? <span className={doubt ? "doubt" : ""}>{value}</span> : <span className="sr">not given</span>}
        {doubt && <span className="sr"> (check this)</span>}
        {since && <small> {fromDate(since)}</small>}
      </span>
    </span>
  );
}

function AddButton({ onClick, label }: { onClick: () => void; label: string }) {
  return (
    <button type="button" className="add" onClick={onClick} aria-label={label} title={label}>
      <Plus size={16} />
    </button>
  );
}

function Facts({
  section,
  title,
  lines,
  before = [],
  open,
  view,
  visit,
}: Props & { section: FactSection; title: string; lines: FactLine[]; before?: string[] }) {
  return (
    <section className="facts" aria-label={title}>
      <h3>{title}</h3>
      <AddButton onClick={() => open({ kind: "add", section })} label={`Add to ${title.toLowerCase()}`} />
      <ul>
        {before.map((text) => (
          <li key={text} className="fact-typed">
            {text}
          </li>
        ))}
        {lines.map((line) => (
          <li key={line.id}>
            <button
              type="button"
              className="fact"
              aria-current={view?.kind === "fact" && view.id === line.id ? "true" : undefined}
              onClick={() => open({ kind: "fact", section, id: line.id })}
            >
              <span className={line.state === "check" ? "doubt" : ""}>{line.text}</span>
              {line.state === "check" && <span className="sr"> (check this)</span>}
              {line.since && <small> {fromDate(line.since)}</small>}
              {line.note && <small> {line.note}</small>}
              {isOffPaper(visit, line) && <small className="off-paper"> not printed</small>}
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

function Group({ title, note, children }: { title: string; note?: string; children: React.ReactNode }) {
  return (
    <section className="group" aria-label={title}>
      <h3>
        {title}
        {note && <small> {note}</small>}
      </h3>
      <ul>{children}</ul>
    </section>
  );
}

const STATUS_WORD: Partial<Record<MedicineLine["status"], string>> = { continue: "Continue", changed: "Changed" };

/** "Hold it on the day of surgery" is no order to go on, and "if giddy, stop it" is no order for today. The words beside it say what it is. */
const statusWord = (line: MedicineLine) => (isHold(line) ? "Hold" : saysItAll(line) ? undefined : STATUS_WORD[line.status]);

function Medicine({ line, number, open, view, onEdit, onUndo, onMove, visit, pad }: Props & { line: MedicineLine; number?: number }) {
  const isOrder = number !== undefined;
  const status = statusWord(line);
  // Nothing is missing from an order the doctor's own words say whole.
  const gaps = isOrder && !saysItAll(line);
  const stops = line.marks.filter((m) => m.level === "stop");
  const openStops = stops.filter(isOpenStop);
  const asked = asksOf(line);
  const { why } = asked;
  // Whose it is comes with its own two answers.
  const whose = whoseElse(line);
  const questions = asked.questions.filter(({ key }) => !(whose && key === "name"));
  const { alone } = asked;
  // A stop already explains the value it is about, so the same choice isn't offered twice.
  const stopChoices = openStops.length ? questions : [];
  const strengths = line.strength.text ? [] : (line.strength.choices ?? []);
  const notes = line.marks.filter((m) => m.level === "note");
  const { timing, amount } = howMuch(line);
  const pick = (key: Asked) => (text: string) => onEdit({ kind: "field", lineId: line.id, field: key, text });

  return (
    <li className={`med med-${line.status} ${openStops.length ? "med-stop" : ""}`} data-line={line.id}>
      <button
        type="button"
        className="med-line"
        aria-current={view?.kind === "line" && view.id === line.id ? "true" : undefined}
        onClick={() => open({ kind: "line", id: line.id })}
      >
        {isOrder && <span className="med-no">{number}</span>}
        <span className="med-name">
          <span className="med-title">
            <Bit field={line.name} gap="name" /> <Bit field={line.strength} gap={gaps && needsStrength(line) ? "strength" : undefined} />
            {line.form.text && <Bit field={line.form} className="med-form" />}
          </span>
          {(line.generic || status || notes.length > 0) && (
            <span className="med-under">
              {status && (
                <b className="status">
                  {status}
                  {line.previously && ` from ${line.previously}`}
                </b>
              )}
              {line.generic && <span className="generic">{line.generic}</span>}
              {/* The reason is one tap away, with the words. */}
              {notes.length > 0 && <span className="unchecked">not fully checked</span>}
            </span>
          )}
        </span>
        <span className="med-when">
          <Bit field={conditionInEnglish(line)} />
          <Bit field={timing} gap={gaps ? "when" : undefined} />
          {amount && <Bit field={amount} />}
          {line.saidTwice && (
            <small className="told">
              <Tick size={14} /> told the patient
            </small>
          )}
        </span>
        <span className="med-food">
          <Bit field={line.food} />
          <Bit field={line.side} />
          <Bit field={line.route} />
        </span>
        <span className="med-days">
          <Bit field={line.duration} gap={gaps ? "days" : undefined} />
        </span>
      </button>

      {line.asSaid?.text && (
        <p className="med-step">
          <span>as said</span> “<Bit field={line.asSaid} />”
        </p>
      )}

      {line.steps?.map((step, i) => (
        <p key={i} className="med-step">
          <span>then</span> {step.text}
        </p>
      ))}

      {stops.map((mark) => (
        <Stop key={mark.code + mark.message} mark={mark} line={line} {...{ onEdit, onUndo, open, visit, pad }}>
          {stopChoices.map(({ key, field }) => (
            <div key={key} className="ask-row">
              <span>{field.question}</span>
              {field.choices && <Choices choices={field.choices} onPick={pick(key)} />}
            </div>
          ))}
          {mark.code === "child-dose" && strengths.length > 0 && (
            <div className="ask-row">
              <span>{line.strength.question}</span>
              <Choices choices={strengths} onPick={pick("strength")} />
            </div>
          )}
        </Stop>
      ))}

      {whose && (
        <div className="ask">
          <Whose {...whose} {...{ line, visit, pad, onEdit, onMove }} />
        </div>
      )}

      {!openStops.length && questions.length > 0 && (
        <div className="ask">
          {why.map((mark) => (
            <p key={mark.code + mark.message} className="ask-why">
              {mark.code === "listeners-differ" ? "Two listeners heard this differently." : mark.message}
            </p>
          ))}
          {questions.map(({ key, field }) => (
            <Question key={key} text={field.question ?? ""}>
              {field.choices?.length ? (
                <>
                  <Choices choices={field.choices} onPick={pick(key)} />
                  {/* A lone "Yes" needs a way to say no. */}
                  {field.choices.length === 1 && (
                    <button type="button" className="choice" onClick={() => open({ kind: "line", id: line.id, field: key })}>
                      <b>Change it</b>
                    </button>
                  )}
                </>
              ) : (
                <div className="choices">
                  {field.text && (
                    <button type="button" className="choice" onClick={() => pick(key)(field.text)}>
                      <b>It’s right</b>
                    </button>
                  )}
                  <button type="button" className="choice" onClick={() => open({ kind: "line", id: line.id, field: key })}>
                    <b>{field.text ? "Change it" : "Fill it in"}</b>
                  </button>
                </div>
              )}
            </Question>
          ))}
        </div>
      )}

      {!openStops.length &&
        alone.map((mark) => (
          <div key={mark.code + mark.message} className="ask">
            <Question text={mark.message}>
              <div className="choices">
                <button type="button" className="choice" onClick={() => onEdit(keepMark(mark, "Checked"))}>
                  <b>It’s right</b>
                </button>
                <button type="button" className="choice" onClick={() => open({ kind: "line", id: line.id })}>
                  <b>Change it</b>
                </button>
              </div>
            </Question>
          </div>
        ))}
    </li>
  );
}

/** A medicine that may be somebody else's. The answer says where it goes, so nobody has to guess what a yes would do. */
function Whose({
  name,
  mine,
  line,
  visit,
  pad,
  onEdit,
  onMove,
}: Pick<Props, "visit" | "pad" | "onEdit" | "onMove"> & { name: string; mine: Edit; line: MedicineLine }) {
  const me = whoIs(visit, pad).name;
  return (
    <Question text={`Said for ${name}. Whose is it?`}>
      <div className="choices">
        <button type="button" className="choice" onClick={() => onMove(name, [line])}>
          <b>Move it to {name}’s page</b>
        </button>
        <button type="button" className="choice" onClick={() => onEdit(mine)}>
          <b>It’s {me ? `${me}’s` : "this patient’s"}</b>
        </button>
      </div>
    </Question>
  );
}

function Question({ text, children }: { text: string; children?: React.ReactNode }) {
  return (
    <div className="ask-line">
      <span className="ask-q">
        <Ask size={18} />
        <span className="sr">Check: </span>
        {text}
      </span>
      {children}
    </div>
  );
}

/** The words behind a stop. For the lines it names, only what they don't already show, unless that is all there is. */
function wordsBehind(visit: Visit, pad: Pad, mark: Mark, line?: MedicineLine): string[] {
  const words = (evidence: Mark["evidence"]) => [
    ...new Set(
      evidence
        .map(
          (e) =>
            visit.segments
              .find((s) => s.id === e.segmentId)
              ?.text.slice(e.start, e.end)
              .trim() ?? "",
        )
        .filter(Boolean),
    ),
  ];
  const elsewhere = mark.evidence.filter(
    (e) => !line?.evidence.some((own) => own.segmentId === e.segmentId && own.start < e.end && e.start < own.end),
  );
  const heard = (line && words(elsewhere).length ? words(elsewhere) : words(mark.evidence)).map((w) => `Heard: “${w}”`);
  if (mark.code !== "allergy") return heard;
  // An allergy from an earlier visit, or one the doctor typed, has no words from today to quote.
  const real = pad.allergies.filter((a) => !isDenied(a.text));
  const quoted = real.some((a) => a.evidence.some((e) => mark.evidence.some((m) => m.segmentId === e.segmentId && m.start === e.start)));
  return [...(quoted ? [] : real.map((a) => `On file${a.since ? ` ${fromDate(a.since)}` : ""}: “${a.text}”`)), ...heard];
}

/**
 * A red stop: why, in whose words, and what can be done about it.
 * One about a single medicine sits under it. One about several, or about the whole visit, sits above them all and names each.
 */
function Stop({
  mark,
  line,
  onEdit,
  onUndo,
  open,
  visit,
  pad,
  children,
}: Pick<Props, "onEdit" | "onUndo" | "open" | "visit" | "pad"> & { mark: Mark; line?: MedicineLine; children?: React.ReactNode }) {
  const [asking, setAsking] = useState(false);
  const [own, setOwn] = useState("");
  const whyId = useId();

  if (mark.kept) {
    const kept = keepOf(visit.edits, mark);
    return (
      <p className="kept">
        <span>
          <b>Kept by the doctor.</b> {mark.message} Reason: {mark.kept.reason}
        </span>
        {kept && (
          <button type="button" className="btn btn-plain btn-small" onClick={() => onUndo(kept)}>
            <Undo size={16} /> Undo
          </button>
        )}
      </p>
    );
  }

  const because = wordsBehind(visit, pad, mark, line);
  const about = line ? [line] : pad.medicines.filter((m) => mark.lineIds.includes(m.id));

  const keep = (reason: string) => {
    const clean = reason.trim();
    if (clean) onEdit(keepMark(mark, clean));
  };

  return (
    <div className="stop" data-stop>
      <p className="stop-q" tabIndex={-1}>
        <StopSign size={22} />
        <span>
          <b>Stop.</b> {mark.message}
          {because.map((words) => (
            <span key={words} className="stop-words">
              {words}
            </span>
          ))}
        </span>
      </p>
      {children}
      {asking ? (
        <form
          className="reasons"
          onSubmit={(e) => {
            e.preventDefault();
            keep(own);
          }}
        >
          <p className="reasons-q" id={whyId}>
            Why keep it? This is printed for the chemist.
          </p>
          <div className="choices">
            {(REASONS[mark.code] ?? []).map((r) => (
              <button key={r} type="button" className="choice" onClick={() => keep(r)}>
                <b>{r}</b>
              </button>
            ))}
          </div>
          <div className="reason-own">
            <input
              className="field"
              value={own}
              onChange={(e) => setOwn(e.target.value)}
              aria-labelledby={whyId}
              placeholder="Or type a reason"
              maxLength={120}
            />
            <button type="submit" className="btn btn-small" disabled={!own.trim()}>
              Keep it
            </button>
          </div>
        </form>
      ) : (
        <div className="stop-acts">
          {mark.code === "child-dose" && !line && whoIs(visit, pad).weightKg === null && (
            <button type="button" className="btn btn-pen btn-small" onClick={() => open({ kind: "patient" })}>
              Add the weight
            </button>
          )}
          {about.map((m) => (
            <Fragment key={m.id}>
              <button type="button" className="btn btn-pen btn-small" onClick={() => open({ kind: "line", id: m.id })}>
                Change {line ? "it" : titleOf(m)}
              </button>
              <button type="button" className="btn btn-pen btn-small" onClick={() => onEdit({ kind: "remove", lineId: m.id })}>
                Take {line ? "it off" : `off ${titleOf(m)}`}
              </button>
            </Fragment>
          ))}
          <button type="button" className="btn btn-pen btn-small" onClick={() => setAsking(true)}>
            Keep it
          </button>
        </div>
      )}
    </div>
  );
}

export const titleOf = (m: MedicineLine) => [m.name.text, m.strength.text].filter(Boolean).join(" ") || "this medicine";

/** Everything the rules say about the visit, or about several medicines at once. A stop hidden here once left a red count with no way out. */
function VisitMarks({ pad, onEdit, onUndo, open, visit }: Props) {
  // The question about a second patient has its own buttons at the foot of the screen.
  const second = someoneElseAt(visit, pad);
  const marks = visitMarks(pad).filter(
    (m) => !(second && m.evidence.some((e) => e.segmentId === second.segmentId && e.start === second.start)),
  );
  return marks.map((mark) => {
    const key = mark.code + mark.message;
    if (mark.level === "stop") return <Stop key={key} mark={mark} {...{ onEdit, onUndo, open, visit, pad }} />;
    if (mark.level === "note") {
      return (
        <p key={key} className="med-note">
          {mark.message}
        </p>
      );
    }
    if (mark.kept) return null;
    return (
      <div key={key} className="ask ask-visit">
        <Question text={mark.message}>
          <div className="choices">
            <button type="button" className="choice" onClick={() => onEdit(keepMark(mark, "Checked"))}>
              <b>It’s right</b>
            </button>
            {pad.medicines
              .filter((m) => mark.lineIds.includes(m.id))
              .map((m) => (
                <button key={m.id} type="button" className="choice" onClick={() => open({ kind: "line", id: m.id })}>
                  <b>Change {titleOf(m)}</b>
                </button>
              ))}
          </div>
        </Question>
      </div>
    );
  });
}

function Review({ pad, open, onEdit }: Props) {
  const { review } = pad;
  const text = review.value ? inDays(review.value.days) : review.text;
  return (
    <section className="facts" aria-label="Come back">
      <h3>Come back</h3>
      <AddButton onClick={() => open({ kind: "review" })} label="Set when to come back" />
      <div className="review-line">
        {text ? (
          <button type="button" className="fact" onClick={() => open({ kind: "review" })}>
            <span className={review.state === "check" ? "doubt" : ""}>{text}</span>
            {review.value && <small> {dayDate(review.value.date)}</small>}
            {review.value?.reason && <span className="review-if">{reasonText(review.value.reason, "en")}</span>}
          </button>
        ) : (
          <span className="gap">when</span>
        )}
      </div>
      {review.state === "check" && review.question && (
        <div className="ask">
          <Question text={review.question}>
            {review.choices && <Choices choices={review.choices} onPick={(value) => onEdit({ kind: "review", text: value })} />}
          </Question>
        </div>
      )}
    </section>
  );
}

function Foot({ pad, children }: { pad: Pad; children: React.ReactNode }) {
  const c = countMedicines(pad);
  const words = [
    c.news && `${c.news} new`,
    c.changed && `${c.changed} changed`,
    c.continued && `${c.continued} continued`,
    c.held && `${c.held} on hold`,
    c.stopped && `${c.stopped} stopped`,
    c.cancelled && `${c.cancelled} cancelled`,
    c.taking && `${c.taking} already taking`,
  ].filter(Boolean);
  return (
    <footer className="foot">
      <p className="counts">
        <b>{plural(c.heard, "medicine")} heard</b>
        {words.length > 0 && `: ${words.join(", ")}`}
      </p>
      {children}
    </footer>
  );
}
