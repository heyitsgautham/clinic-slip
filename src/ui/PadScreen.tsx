"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { flushSync } from "react-dom";
import type { Edit, Pad } from "@/domain/types";
import { play, soundFor, stopPlaying } from "@/client/visit/sound";
import {
  addPhoto,
  addWords,
  begin,
  buildFor,
  clearTrouble,
  dropAside,
  edit,
  finish,
  getState,
  hasUnread,
  openBlank,
  now,
  openSample,
  ownVisit,
  retryNow,
  samePatient,
  settled,
  splitHere,
  swap,
  undoEdit,
  usePad,
  useStore,
} from "@/client/visit/store";
import { useListening } from "@/client/visit/useListening";
import { countMedicines, openAsks, openStops, secondPatientAt, type Visit } from "@/client/visit/visit";
import type { HardCase } from "@/samples/cases";
import { sampleAfter } from "@/samples/visits";
import { Announcer } from "./bits";
import { Bar, RepeatHint, TryList, TypePanel, waitingWords, type Typed } from "./Desk";
import { Handover } from "./Handover";
import { Credit } from "./Credit";
import { Ask, Cross, Play, Square, Undo } from "./icons";
import { plural } from "./format";
import { Paper, type View } from "./Paper";
import { AddPanel, FactPanel, LinePanel, PatientPanel, PlaceWords, ReviewPanel, TrayPanel } from "./panels";

const PHONE = "(max-width: 1019px)";
const watchPhone = (tell: () => void) => {
  const query = window.matchMedia(PHONE);
  query.addEventListener("change", tell);
  return () => query.removeEventListener("change", tell);
};
const usePhone = () =>
  useSyncExternalStore(
    watchPhone,
    () => window.matchMedia(PHONE).matches,
    () => false,
  );

const watchNet = (tell: () => void) => {
  window.addEventListener("online", tell);
  window.addEventListener("offline", tell);
  return () => {
    window.removeEventListener("online", tell);
    window.removeEventListener("offline", tell);
  };
};
const useOnline = () =>
  useSyncExternalStore(
    watchNet,
    () => navigator.onLine,
    () => true,
  );

export function PadScreen() {
  const store = useStore();
  const { visit, settings, aside, trouble, reading, slow, photo, ready } = store;
  const phone = usePhone();
  const online = useOnline();
  const [view, setView] = useState<View | null>(null);
  const [hard, setHard] = useState<HardCase | null>(null);
  const [handing, setHanding] = useState(false);
  const [live, setLive] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const replay = useReplay(visit);
  const listening = useListening();

  const shown = replay.visit ?? visit;
  const pad = usePad(shown);
  const stops = openStops(pad);
  const second = replay.visit ? null : secondPatientAt(visit);
  const empty = !hasAnything(pad);
  const asks = openAsks(pad);

  useEffect(() => {
    void begin();
  }, []);

  // A late answer that was thrown away is worth one quiet line, then nothing.
  const [lateSeen, setLateSeen] = useState<number | null>(null);
  useEffect(() => {
    if (store.lateAt === null) return;
    const id = window.setTimeout(() => setLateSeen(store.lateAt), 6000);
    return () => window.clearTimeout(id);
  }, [store.lateAt]);

  const open = useCallback((next: View) => {
    setView(next);
  }, []);
  const close = useCallback(() => setView(null), []);

  const change = (e: Edit) => {
    setLive(true);
    edit(e);
  };

  const start = () => {
    replay.stop();
    setLive(true);
    setNote(null);
  };

  const onSample = (id: string) => {
    start();
    setHard(null);
    setView(null);
    openSample(id);
    window.scrollTo({ top: 0 });
  };

  const onCase = (c: HardCase) => {
    start();
    setHard(c);
    openBlank(c.patient, null, c.id);
    setView({ kind: "type", text: c.text });
  };

  const onBlank = () => {
    start();
    setHard(null);
    setView(null);
    openBlank();
  };

  const onWrite = ({ text, doctorOnly }: Typed) => {
    start();
    // Running a case again starts it clean. Anything else adds to the open visit.
    const target = hard ? openBlank({ ...visit.patient, id: visit.patient.id }, visit.previous, hard.id) : ownVisit();
    const at = target.segments.at(-1)?.endMs ?? 0;
    addWords(
      target.id,
      {
        id: crypto.randomUUID(),
        source: "text",
        startMs: at,
        endMs: at,
        text,
        heard: [{ listener: "typed", text }],
        ...(doctorOnly ? { speakerHint: "doctor" as const } : {}),
      },
      now(),
    );
    setTyped(text);
    setView(null);
  };
  const [typed, setTyped] = useState("");

  /** Opens a visit of the doctor's own at once, so the sound that follows belongs to it. */
  const openOwn = () => {
    flushSync(() => {
      start();
      setHard(null);
      setView(null);
      ownVisit();
    });
  };

  const stopListening = async () => {
    if (!(await listening.finish())) setNote("Heard nothing to write.");
  };

  const onMic = async () => {
    if (listening.recording && !listening.paused) return stopListening();
    if (!listening.paused) openOwn();
    await listening.start();
  };

  const onAudio = async (file: File) => {
    openOwn();
    if (!(await listening.upload(file))) setNote("Heard nothing to write in that file.");
  };

  const onPhoto = (file: File) => {
    openOwn();
    void addPhoto(file);
  };

  const onPrint = async () => {
    if (replay.visit) return goTo("[data-stop]");
    // The last words count too, so they are read before anything is printed.
    if (listening.recording) await stopListening();
    await settled();
    const { visit: ready, settings: own } = getState();
    if (openStops(buildFor(ready, own)).length) return goTo("[data-stop]");
    setHanding(true);
  };

  const onFinish = async () => {
    setHanding(false);
    setHard(null);
    setView(null);
    const sample = Boolean(visit.sampleId);
    await finish();
    setLive(true);
    setNote(sample ? "A blank page, ready for a visit of your own." : "Visit finished. Its sound and photos are deleted from this device.");
  };

  const status = useMemo(() => {
    if (replay.caption) return <q className="caption">{replay.caption}</q>;
    if (!online || listening.offline) {
      return listening.recording || listening.waiting > 0
        ? `Offline. Saving the sound on this device. ${listening.waiting ? waitingWords(listening.waiting) + "." : ""}`
        : "Offline. Typing, changing and printing all work. New speech waits for the connection.";
    }
    if (listening.paused) return "Paused. Everything said so far is saved.";
    if (listening.recording) return "Lines appear a moment after you pause.";
    if (listening.opening) return "Opening the file…";
    if (listening.waiting > 0) return `Listening. ${waitingWords(listening.waiting)}.`;
    if (photo) return "Reading the photo…";
    if (slow) return "Slow just now. Your words are saved, and you can keep going.";
    if (reading > 0) return "Writing…";
    if (store.lateAt !== null && store.lateAt !== lateSeen) return "A late answer for the last visit came in and was ignored.";
    if (note) return note;
    const took = lastTook(visit);
    if (took !== null && !visit.sampleId) return `On the page ${took.toFixed(1)} seconds after the last word.`;
    if (!empty) return null;
    return (
      <>
        Ask first: <q>May I record this to write your prescription?</q>
      </>
    );
  }, [
    empty,
    replay.caption,
    online,
    photo,
    listening.offline,
    listening.paused,
    listening.opening,
    listening.recording,
    listening.waiting,
    slow,
    reading,
    store.lateAt,
    lateSeen,
    note,
    visit,
  ]);

  const panel = panelFor();
  const askChip = asks > 0 && !listening.recording && !replay.visit && (
    <button type="button" className="open-asks" onClick={() => goTo(".ask")}>
      <Ask size={18} /> {plural(asks, "question")} on the page
    </button>
  );

  function panelFor(): { title: string; body: React.ReactNode } | null {
    if (!view) return null;
    const common = { visit: shown, pad, onEdit: change, close };
    switch (view.kind) {
      case "line": {
        const line = pad.medicines.find((m) => m.id === view.id);
        return line
          ? {
              title: [line.name.text, line.strength.text].filter(Boolean).join(" ") || "Medicine",
              body: <LinePanel key={line.id + (view.field ?? "")} {...common} line={line} first={view.field} />,
            }
          : null;
      }
      case "fact": {
        const line = pad[view.section].find((f) => f.id === view.id);
        return line ? { title: line.text, body: <FactPanel key={line.id} {...common} line={line} section={view.section} /> } : null;
      }
      case "review":
        return { title: "Come back", body: <ReviewPanel {...common} /> };
      case "tray":
        return { title: "Heard, not used", body: <TrayPanel {...common} /> };
      case "patient":
        return { title: "The patient", body: <PatientPanel key={visit.id} {...common} /> };
      case "add":
        return {
          title: view.section === "medicines" ? "Add a medicine" : "Add a line",
          body: <AddPanel key={view.section} {...common} section={view.section} />,
        };
      case "type":
        return {
          title: hard ? hard.title : "Type or paste",
          body: (
            <TypePanel
              key={hard?.id ?? view.text ?? "own"}
              start={view.text ?? ""}
              about={hard}
              patient={visit.patient}
              offline={!online}
              onWrite={onWrite}
              onPatient={() => open({ kind: "patient" })}
            />
          ),
        };
    }
  }

  return (
    <>
      <div className="screen on-desk">
        <header className="top">
          <h1>Parcha</h1>
          <p className="top-note">
            <b>Demo. Invented patients only.</b> Sound, words and photos go to outside services to be read. The sound here is deleted at sign-off.
          </p>
          {/* Leaving the page would hide the recording light, so the links wait. They keep their place, so nothing moves. */}
          <nav className="top-links" aria-label="Pages" style={{ visibility: listening.recording ? "hidden" : undefined }}>
            <Link href="/my-pad">My pad</Link>
            <Link href="/tested">How we tested it</Link>
          </nav>
        </header>

        <main className="work">
          {phone && <TryList visit={visit} busy={listening.recording} onSample={onSample} onCase={onCase} onBlank={onBlank} />}
          <div className="paper-side">
            <SheetHead
              visit={visit}
              replay={replay}
              hard={hard}
              onEditCase={() => setView({ kind: "type", text: typed || hard?.text })}
              onTry={(text) => {
                start();
                ownVisit();
                setView({ kind: "type", text });
              }}
            />
            <Paper
              visit={shown}
              pad={pad}
              settings={settings}
              open={open}
              view={view}
              onEdit={change}
              onUndo={undoEdit}
              live={live || replay.visit !== null}
            />
          </div>
          {!phone && !panel && (
            <aside className="rail">
              <TryList visit={visit} busy={listening.recording} onSample={onSample} onCase={onCase} onBlank={onBlank} />
            </aside>
          )}
          <PanelBox phone={phone} title={panel?.title ?? null} onClose={close}>
            {panel?.body}
          </PanelBox>
        </main>
        <Credit />
      </div>

      <div className="dock on-desk">
        {listening.trouble ? (
          <Notice title={listening.trouble.title} text={listening.trouble.text} onClose={listening.clear}>
            {listening.trouble.copyLink && <CopyLink />}
            {listening.failed > 0 && (
              <button
                type="button"
                className="btn btn-main btn-small"
                onClick={() => {
                  listening.clear();
                  void listening.retry();
                }}
              >
                Try again
              </button>
            )}
            <button
              type="button"
              className="btn btn-small"
              onClick={() => {
                listening.clear();
                open({ kind: "type" });
              }}
            >
              Type instead
            </button>
          </Notice>
        ) : second ? (
          <Notice title="Is this a new patient?" text={`From “${snippet(shown, second)}” it sounds like someone else has sat down.`}>
            <button
              type="button"
              className="btn btn-main btn-small"
              onClick={() => {
                start();
                splitHere(second, listening.recording);
              }}
            >
              Start their page here
            </button>
            <button type="button" className="btn btn-small" onClick={samePatient}>
              Same patient
            </button>
          </Notice>
        ) : trouble?.code === "bad-photo" ? (
          <Notice title={trouble.message} onClose={clearTrouble} />
        ) : trouble && trouble.code !== "offline" ? (
          <Notice title={trouble.message} text="Try again, or put the words on the page by hand.">
            <button type="button" className="btn btn-main btn-small" onClick={retryNow}>
              Try again
            </button>
            <Unread visit={visit} onEdit={change} />
          </Notice>
        ) : aside ? (
          <Notice title={`${aside.patient.name || "Another patient"}’s page is not finished.`} text="Nothing on it is lost.">
            <button
              type="button"
              className="btn btn-small"
              onClick={() => {
                start();
                setView(null);
                swap();
              }}
            >
              Open it
            </button>
            <button type="button" className="btn btn-plain btn-small" onClick={dropAside}>
              Drop it
            </button>
          </Notice>
        ) : null}
        <Bar
          recording={listening.recording}
          paused={listening.paused}
          starting={listening.starting}
          level={listening.level}
          clock={listening.clock}
          stops={stops.length}
          empty={empty || (replay.visit !== null && !stops.length)}
          asks={askChip}
          onMic={() => void onMic()}
          onType={() => {
            setHard(null);
            setView({ kind: "type" });
          }}
          onAudio={(file) => void onAudio(file)}
          onPhoto={onPhoto}
          onPrint={() => void onPrint()}
        >
          <span role="status">{status}</span>
          {askChip}
        </Bar>
      </div>

      <Announcer message={ready ? spokenSummary(pad, stops.length) : ""} />
      <Handover
        visit={shown}
        pad={pad}
        settings={settings}
        open={handing}
        blocked={stops.length}
        unread={hasUnread(visit)}
        asks={asks}
        onClose={() => setHanding(false)}
        onFinish={() => void onFinish()}
      />
    </>
  );
}

/** Brings the first thing that needs an answer into view, and puts the keyboard there. */
function goTo(selector: string) {
  const first = document.querySelector<HTMLElement>(`.paper ${selector}`);
  first?.scrollIntoView({ block: "center", behavior: "smooth" });
  first?.querySelector<HTMLElement>("button")?.focus({ preventScroll: true });
}

const hasAnything = (pad: Pad) =>
  pad.medicines.length +
    pad.complaints.length +
    pad.findings.length +
    pad.diagnosis.length +
    pad.tests.length +
    pad.advice.length +
    pad.history.length >
    0 || pad.review.state !== "blank";

const lastTook = (visit: Visit): number | null => {
  const t = visit.timings.at(-1);
  return t?.shownAt && t.endedAt !== null ? (t.shownAt - t.endedAt) / 1000 : null;
};

const snippet = (visit: Visit, at: { segmentId: string; start: number }) => {
  const text = visit.segments.find((s) => s.id === at.segmentId)?.text.slice(at.start) ?? "";
  return text.length > 60 ? `${text.slice(0, 57).trimEnd()}…` : text;
};

const spokenSummary = (pad: Pad, stops: number) => {
  const c = countMedicines(pad);
  const names = pad.medicines.filter((m) => m.status !== "cancelled").map((m) => [m.name.text, m.strength.text].filter(Boolean).join(" "));
  if (!c.heard) return "";
  return `${stops ? `${stops} to check before printing. ` : ""}On the page: ${names.join(", ")}.`;
};

// ---------- Around the paper ----------

function SheetHead({
  visit,
  replay,
  hard,
  onEditCase,
  onTry,
}: {
  visit: Visit;
  replay: ReturnType<typeof useReplay>;
  hard: HardCase | null;
  onEditCase: () => void;
  onTry: (text: string) => void;
}) {
  if (replay.visit) {
    return (
      <div className="sheet-head">
        <p className="wide-only">
          <b>Watch the lines land.</b> The words being said are at the foot of the screen.
        </p>
        <div className="sheet-acts">
          <button type="button" className="desk-btn" onClick={replay.toggleSound} aria-pressed={replay.sound}>
            {replay.sound ? "Sound on" : "Sound off"}
          </button>
          <button type="button" className="desk-btn" onClick={replay.stop}>
            <Square size={16} /> Skip to the end
          </button>
        </div>
      </div>
    );
  }
  const ran = hard && visit.caseId === hard.id && visit.segments.length > 0 ? hard : null;
  const last = visit.edits.at(-1);
  return (
    <div className="sheet-head">
      {visit.sampleId === "repeat" ? (
        <RepeatHint onTry={onTry} />
      ) : visit.sampleId ? (
        <p>
          <b>A finished sample.</b> Tap any line for the words behind it<span className="wide-only">, and hear them</span>.
        </p>
      ) : ran ? (
        <p>
          <b>What to look for.</b> {ran.watch}
        </p>
      ) : (
        <p>
          {visit.segments.length + visit.edits.length > 0
            ? "Tap any line for the words behind it, or to change it."
            : "A blank page. Speak, type, or tap a + to write by hand."}
        </p>
      )}
      <div className="sheet-acts">
        {last && (
          <button type="button" className="desk-btn" onClick={() => undoEdit(last)} aria-label="Undo the last change">
            <Undo size={18} /> Undo
          </button>
        )}
        {ran && (
          <button type="button" className="desk-btn" onClick={onEditCase}>
            Change the words
          </button>
        )}
        {visit.sampleId && (
          <button type="button" className="desk-btn" onClick={replay.start}>
            <Play size={16} />
            <span>
              Watch it<span className="wide-only"> being written</span>
            </span>
          </button>
        )}
      </div>
    </div>
  );
}

/** On a desk this sits beside the paper. On a phone it slides up from under the thumb. */
function PanelBox({
  phone,
  title,
  onClose,
  children,
}: {
  phone: boolean;
  title: string | null;
  onClose: () => void;
  children: React.ReactNode;
}) {
  const box = useRef<HTMLDialogElement>(null);
  const from = useRef<HTMLElement | null>(null);
  const isOpen = title !== null;

  useEffect(() => {
    const dialog = box.current;
    if (!dialog) return;
    if (!isOpen) {
      if (dialog.open) dialog.close();
      from.current?.focus({ preventScroll: true });
      from.current = null;
      return;
    }
    if (!dialog.open) {
      from.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      if (phone) dialog.showModal();
      else dialog.show();
    }
    // Into the box when there is something to type, otherwise to the title, so a reader starts at the top.
    (dialog.querySelector<HTMLElement>("[data-first]") ?? dialog.querySelector<HTMLElement>("h2"))?.focus();
  }, [isOpen, phone, title]);

  return (
    <dialog
      ref={box}
      className="panel"
      aria-label={title ?? undefined}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onKeyDown={(e) => e.key === "Escape" && onClose()}
      onClick={(e) => e.target === box.current && phone && onClose()}
    >
      {isOpen && (
        <div className="panel-in">
          <div className="panel-top">
            <h2 tabIndex={-1}>{title}</h2>
            <button type="button" className="btn btn-plain" onClick={onClose} aria-label="Close">
              <Cross />
            </button>
          </div>
          {children}
        </div>
      )}
    </dialog>
  );
}

function Notice({ title, text, children, onClose }: { title: string; text?: string; children?: React.ReactNode; onClose?: () => void }) {
  return (
    <div className="notice" role="alert">
      <p>
        <b>{title}</b> {text}
      </p>
      <div className="notice-acts">
        {children}
        {onClose && (
          <button type="button" className="btn btn-plain btn-small" onClick={onClose} aria-label="Close this message">
            <Cross size={18} />
          </button>
        )}
      </div>
    </div>
  );
}

function CopyLink() {
  const [done, setDone] = useState(false);
  return (
    <button
      type="button"
      className="btn btn-main btn-small"
      onClick={() => {
        void navigator.clipboard?.writeText(window.location.href).then(() => setDone(true));
      }}
    >
      {done ? "Link copied" : "Copy the link"}
    </button>
  );
}

/** When the words can't be read, they are still here to be placed by hand. */
function Unread({ visit, onEdit }: { visit: Visit; onEdit: (e: Edit) => void }) {
  const [placed, setPlaced] = useState<string[]>([]);
  const left = visit.segments.filter((s) => s.text.trim() && !placed.includes(s.id)).slice(-4);
  if (!left.length || visit.applied > 0) return null;
  return (
    <details className="unread">
      <summary className="btn btn-small">Place the words by hand</summary>
      <ul>
        {left.map((s) => (
          <li key={s.id}>
            <p>“{s.text}”</p>
            <PlaceWords words={s.text} onEdit={onEdit} after={() => setPlaced([...placed, s.id])} />
          </li>
        ))}
      </ul>
    </details>
  );
}

// ---------- Watching a sample being written ----------

function useReplay(visit: Visit) {
  const [at, setAt] = useState<{ id: string; step: number } | null>(null);
  const [sound, setSound] = useState(false);
  const running = at !== null && at.id === visit.id;
  const step = running ? at.step : 0;
  const segment = running ? visit.segments[step - 1] : undefined;

  useEffect(() => {
    if (!running) return;
    let left = false;
    let timer = 0;
    const next = () => {
      if (!left) setAt(step >= visit.segments.length ? null : { id: visit.id, step: step + 1 });
    };
    const silent = () => {
      timer = window.setTimeout(next, segment ? Math.min(2600, 700 + segment.text.length * 22) : 500);
    };
    const aloud = async (id: string) => {
      const clip = await soundFor(visit, id);
      if (left) return;
      if (!clip) throw new Error("No sound");
      await play(clip, null);
      next();
    };
    if (sound && segment) aloud(segment.id).catch(silent);
    else silent();
    return () => {
      left = true;
      window.clearTimeout(timer);
      stopPlaying();
    };
  }, [running, step, segment, sound, visit]);

  const shown = useMemo(() => (running ? sampleAfter(visit, step) : null), [running, visit, step]);
  return {
    visit: shown,
    caption: segment?.text ?? null,
    sound,
    start: () => setAt({ id: visit.id, step: 0 }),
    stop: () => setAt(null),
    toggleSound: () => setSound((s) => !s),
  };
}
