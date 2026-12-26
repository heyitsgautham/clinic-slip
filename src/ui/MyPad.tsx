"use client";

import Link from "next/link";
import { useEffect, useId, useMemo, useState } from "react";
import {
  begin,
  eraseEverything,
  everything,
  saveSettings,
  useStore,
} from "@/client/visit/store";
import { toFront, type Settings } from "@/client/visit/settings";
import { SAMPLES } from "@/samples/visits";
import { plural } from "./format";
import { Fitted } from "./Handover";
import { Bin, Cross } from "./icons";
import { PrintPages } from "./print/PrintPages";

const LETTERHEAD: {
  key: keyof Settings["letterhead"];
  label: string;
  wide?: boolean;
}[] = [
  { key: "doctor", label: "Doctor" },
  { key: "clinic", label: "Clinic" },
  { key: "degrees", label: "Degrees" },
  { key: "regNo", label: "Registration number" },
  { key: "address", label: "Address", wide: true },
  { key: "phone", label: "Phone" },
  { key: "hours", label: "Hours, printed at the foot", wide: true },
];

export function MyPad() {
  const store = useStore();
  const { settings, ready, finished } = store;
  useEffect(() => {
    void begin();
  }, []);
  // The saved pad replaces the default once, so the boxes start from the right words.
  return (
    <Form
      key={ready ? "saved" : "waiting"}
      settings={settings}
      ready={ready}
      finished={finished.length}
    />
  );
}

// The earlier visit behind the repeat sample. Every line on it is settled, so nothing distracts from the pad itself.
const SAMPLE = SAMPLES.find((x) => x.id === "repeat")!.visit;
const PAD = SAMPLE.previous!.pad;

/** An invented patient's slip on this pad, drawn by the same code that prints it. */
function Preview({ settings }: { settings: Settings }) {
  const visit = useMemo(
    () => ({ ...SAMPLE, date: SAMPLE.previous!.date, previous: null, patient: { ...SAMPLE.patient, lang: settings.lang } }),
    [settings.lang],
  );
  return (
    <aside className="pad-preview" aria-label="Your slip">
      <Fitted paper={settings.paper}>
        <PrintPages visit={visit} pad={PAD} settings={settings} />
      </Fitted>
    </aside>
  );
}

function Form({
  settings: saved,
  ready,
  finished,
}: {
  settings: Settings;
  ready: boolean;
  finished: number;
}) {
  /** Only what was changed here. A visit finished in the meantime may have taught the pad something, and that must not be undone. */
  const [changed, setChanged] = useState<Partial<Settings>>({});
  const [kept, setKept] = useState(false);
  const settings = { ...saved, ...changed };
  const save = (change: Partial<Settings>) => {
    setChanged({ ...changed, ...change });
    setKept(false);
  };
  const waiting = Object.keys(changed).length > 0;
  const { letterhead: l, habits, phrases } = settings;
  const corrections = Object.entries(habits.corrections);

  return (
    <div className="split">
      <fieldset disabled={!ready} className="my-pad">
        <section aria-labelledby="letterhead">
          <h2 id="letterhead">Letterhead</h2>
          <div className="form-grid">
            {LETTERHEAD.map(({ key, label, wide }) => (
              <label key={key} className={wide ? "span-2" : ""}>
                <span className="label">{label}</span>
                <input
                  className="field"
                  value={l[key]}
                  maxLength={key === "address" ? 160 : 80}
                  onChange={(e) =>
                    save({ letterhead: { ...l, [key]: e.target.value } })
                  }
                />
              </label>
            ))}
          </div>
          <p className="quiet">
            Use an invented doctor and clinic in this demo.
          </p>
        </section>

        <section aria-labelledby="paper">
          <h2 id="paper">Paper and language</h2>
          <Radios
            legend="Paper size"
            name="paper"
            value={settings.paper}
            options={[
              { value: "A5", label: "A5, the usual pad" },
              { value: "A4", label: "A4" },
            ]}
            onPick={(paper) => save({ paper })}
          />
          <Radios
            legend="Letterhead"
            name="stock"
            value={settings.stock}
            options={[
              { value: "plain", label: "Print it on plain paper" },
              { value: "preprinted", label: "It is already on my paper" },
            ]}
            onPick={(stock) => save({ stock })}
          />
          {settings.stock === "preprinted" && (
            <label className="short-field">
              <span className="label">Space to leave at the top, in mm</span>
              <input
                className="field"
                type="number"
                min={0}
                max={120}
                value={settings.topMarginMm}
                onChange={(e) => {
                  const mm = Number(e.target.value);
                  if (mm >= 0 && mm <= 120) save({ topMarginMm: mm });
                }}
              />
            </label>
          )}
          <Radios
            legend="Most patients read"
            name="lang"
            value={settings.lang}
            options={[
              { value: "hi", label: "हिन्दी", lang: "hi" },
              { value: "ta", label: "தமிழ்", lang: "ta" },
              { value: "en", label: "English" },
            ]}
            onPick={(lang) => save({ lang })}
          />
        </section>

        <section aria-labelledby="usual">
          <h2 id="usual">Usual medicines and words</h2>
          <p className="quiet">
            These fill up as you finish visits, only from lines you let stand or
            typed yourself. The names also help the listeners spell what you
            say. They are never put on a page unless you say, type or tap them.
          </p>
          <Words
            title="Medicines"
            hint="Such as Telma"
            words={habits.medicines}
            onChange={(medicines) => save({ habits: { ...habits, medicines } })}
          />
          <Words
            title="Examination"
            hint="Such as Chest clear, throat clear"
            words={phrases.findings}
            onChange={(findings) => save({ phrases: { ...phrases, findings } })}
          />
          <Words
            title="Advice"
            hint="Such as Steam twice a day"
            words={phrases.advice}
            onChange={(advice) => save({ phrases: { ...phrases, advice } })}
          />
        </section>

        <section aria-labelledby="learned">
          <h2 id="learned">Learned from your corrections</h2>
          {corrections.length ? (
            <ul className="learned">
              {corrections.map(([heard, meant]) => (
                <li key={heard}>
                  <span>
                    When it hears <b>“{heard}”</b>, you meant <b>{meant}</b>. It
                    still asks.
                  </span>
                  <button
                    type="button"
                    className="btn btn-plain"
                    aria-label={`Forget ${heard}`}
                    onClick={() => {
                      const rest = Object.fromEntries(
                        corrections.filter(([h]) => h !== heard),
                      );
                      save({ habits: { ...habits, corrections: rest } });
                    }}
                  >
                    <Cross size={18} />
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="quiet">
              Nothing yet. When you change a medicine’s name on the page and
              finish the visit, the change is remembered here.
            </p>
          )}
        </section>

        <Yours finished={finished} onErased={() => setChanged({})} />

        <div className="save-bar">
          <button
            type="button"
            className="btn btn-main"
            disabled={!waiting}
            onClick={() => {
              saveSettings(settings);
              setChanged({});
              setKept(true);
            }}
          >
            Save my pad
          </button>
          <p role="status">
            {waiting ? (
              "Not saved yet."
            ) : kept ? (
              <>
                Saved. <Link href="/new">Write a slip on it</Link>
              </>
            ) : null}
          </p>
        </div>
      </fieldset>
      <Preview settings={settings} />
    </div>
  );
}

function Radios<T extends string>({
  legend,
  name,
  value,
  options,
  onPick,
}: {
  legend: string;
  name: string;
  value: T;
  options: { value: T; label: string; lang?: string }[];
  onPick: (value: T) => void;
}) {
  return (
    <fieldset className="pick">
      <legend className="label">{legend}</legend>
      {options.map((o) => (
        <label key={o.value} className="pick-one">
          <input
            type="radio"
            name={name}
            checked={value === o.value}
            onChange={() => onPick(o.value)}
          />
          <span lang={o.lang}>{o.label}</span>
        </label>
      ))}
    </fieldset>
  );
}

function Words({
  title,
  hint,
  words,
  onChange,
}: {
  title: string;
  hint: string;
  words: string[];
  onChange: (words: string[]) => void;
}) {
  const id = useId();
  const [text, setText] = useState("");
  return (
    <div className="words">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          onChange(toFront(words, text));
          setText("");
        }}
      >
        <label className="label" htmlFor={id}>
          {title}
        </label>
        <div className="reason-own">
          <input
            id={id}
            className="field"
            value={text}
            placeholder={hint}
            maxLength={120}
            onChange={(e) => setText(e.target.value)}
          />
          <button
            type="submit"
            className="btn btn-small"
            disabled={!text.trim()}
          >
            Add
          </button>
        </div>
      </form>
      {words.length > 0 && (
        <ul className="word-list">
          {words.map((w) => (
            <li key={w}>
              {w}
              <button
                type="button"
                aria-label={`Remove ${w}`}
                onClick={() => onChange(words.filter((x) => x !== w))}
              >
                <Cross size={16} />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function Yours({
  finished,
  onErased,
}: {
  finished: number;
  onErased: () => void;
}) {
  const [asking, setAsking] = useState(false);
  const [done, setDone] = useState("");

  const download = () => {
    const file = new Blob([JSON.stringify(everything(), null, 2)], {
      type: "application/json",
    });
    const link = document.createElement("a");
    link.href = URL.createObjectURL(file);
    link.download = "my-pad.json";
    link.click();
    URL.revokeObjectURL(link.href);
    setDone("Downloaded.");
  };

  return (
    <section aria-labelledby="yours">
      <h2 id="yours">Everything kept here</h2>
      <p className="quiet">
        This browser holds {plural(finished, "finished visit")}, the open page
        and these settings. There is no copy anywhere else.
      </p>
      <div className="panel-acts">
        <button type="button" className="btn" onClick={download}>
          Download everything
        </button>
        {!asking && (
          <button
            type="button"
            className="btn btn-pen"
            onClick={() => setAsking(true)}
          >
            <Bin /> Erase everything
          </button>
        )}
      </div>
      {asking && (
        <div
          className="stop erase"
          role="alertdialog"
          aria-labelledby="erase-q"
        >
          <p className="stop-q" id="erase-q">
            Erase every visit, sound, photo and setting from this browser? This
            can’t be undone.
          </p>
          <div className="stop-acts">
            <button
              type="button"
              className="btn btn-pen"
              autoFocus
              onClick={() => {
                void eraseEverything().then(() => {
                  setAsking(false);
                  onErased();
                  setDone("Everything here has been erased.");
                });
              }}
            >
              Yes, erase it all
            </button>
            <button
              type="button"
              className="btn"
              onClick={() => setAsking(false)}
            >
              Keep it
            </button>
          </div>
        </div>
      )}
      <p role="status">{done}</p>
    </section>
  );
}
