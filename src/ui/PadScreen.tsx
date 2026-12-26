"use client";

import Link from "next/link";
import { useCallback, useEffect, useEffectEvent, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { flushSync } from "react-dom";
import type { Edit, MedicineLine, Pad } from "@/domain/types";
import { takeArrival } from "@/client/visit/arrive";
import { play, soundFor, stopPlaying } from "@/client/visit/sound";
import {
  addPhoto,
  addWords,
  begin,
  buildFor,
  carryOn,
  caseOf,
  clearTrouble,
  edit,
  finish,
  getState,
  hasUnread,
  isElsewhere,
  isListed,
  isStuck,
  markPrinted,
  micOff,
  moveToPage,
  notThese,
  openBlank,
  now,
  openWaiting,
  ownVisit,
  retryNow,
  samePatient,
  seenBefore,
  setPrevious,
  settled,
  soundOwed,
  splitHere,
  startPage,
  stillArriving,
  toCheck,
  undoEdit,
  usePad,
  useStore,
} from "@/client/visit/store";
import { useListening } from "@/client/visit/useListening";
import { countMedicines, openAsks, openStops, whoseElse, type Visit } from "@/client/visit/visit";
import { pageName, someoneElseAt, whoIs } from "@/client/visit/who";
import type { HardCase } from "@/samples/cases";
import { sampleAfter } from "@/samples/visits";
import { Announcer, TrayButton, useClosesOnLeave } from "./bits";
import { Bar, PrintButton, RepeatHint, TypePanel, waitingWords, type Typed } from "./Desk";
import { Handover } from "./Handover";
import { Credit } from "./Credit";
import { Ask, Cross, Play, Plus, Square, Undo } from "./icons";
import { plural } from "./format";
import { Paper, titleOf, type View } from "./Paper";
import { DemoNote, TopBar } from "./TopBar";
import { AddPanel, FactPanel, LinePanel, PatientPanel, PlaceWords, ReviewPanel, TrayPanel } from "./panels";

/** A browser that is still asking about the microphone after this long needs another way in beside it. */
const MIC_LATE_MS = 6000;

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
  const { visit, settings, waiting, finished, trouble, reading, slow, photo, ready, gone } = store;
  const phone = usePhone();
  const online = useOnline();
  const [view, setView] = useState<View | null>(null);
  /** Words typed and not written yet. Opening another panel, such as the patient's, must not lose them. */
  const [draft, setDraft] = useState<(Typed & { visit: string }) | null>(null);
  const hard = caseOf(visit);
  /** What the doctor asked for on a page that is already printed. It goes ahead once they say whose page it is for. */
  const [held, setHeld] = useState<{ go: () => void } | null>(null);
  const [handing, setHanding] = useState(false);
  const [live, setLive] = useState(false);
  /** A line about what just happened. It goes as soon as anything on the page changes. */
  const [said, setSaid] = useState<{ text: string; at: string } | null>(null);
  const setNote = (text: string | null) => setSaid(text === null ? null : { text, at: pageAt(getState().visit) });
  const note = said?.at === pageAt(visit) ? said.text : null;
  const replay = useReplay(visit);
  const listening = useListening();

  const shown = replay.visit ?? visit;
  const pad = usePad(shown);
  const stops = openStops(pad);
  const second = replay.visit ? null : someoneElseAt(visit, pad);
  const heldOff = pad.marks.some((m) => m.message.startsWith("A new patient"));
  const who = whoIs(visit, pad);
  const before = useMemo(
    () => (replay.visit ? [] : seenBefore(visit, pad, { finished, waiting })),
    [replay.visit, visit, pad, finished, waiting],
  );
  const holding = stops.length + (before.length ? 1 : 0);
  /** Medicines that may be somebody else's, with the first person they were named for. */
  const doubtful = replay.visit
    ? []
    : pad.medicines.flatMap((line) => {
        const whose = whoseElse(line);
        return whose ? [{ line, ...whose }] : [];
      });
  const other = doubtful[0]?.name;
  const theirs = doubtful.filter((d) => d.name === other);
  const empty = !hasAnything(pad);
  const asks = openAsks(pad);

  useEffect(() => {
    void begin();
  }, []);

  useEffect(() => stopStrayClicks(), []);

  // A late answer that was thrown away is worth one quiet line, then nothing.
  const [lateSeen, setLateSeen] = useState<number | null>(null);
  useEffect(() => {
    if (store.lateAt === null) return;
    const id = window.setTimeout(() => setLateSeen(store.lateAt), 6000);
    return () => window.clearTimeout(id);
  }, [store.lateAt]);

  const [micLate, setMicLate] = useState(false);
  useEffect(() => {
    if (!listening.starting) return;
    const id = window.setTimeout(() => setMicLate(true), MIC_LATE_MS);
    return () => {
      window.clearTimeout(id);
      setMicLate(false);
    };
  }, [listening.starting]);

  // The dock grows with what it has to say. Its height keeps the keyboard's focus clear of it.
  const dock = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = dock.current;
    if (!el) return;
    const watch = new ResizeObserver(() => document.documentElement.style.setProperty("--dock", `${el.offsetHeight}px`));
    watch.observe(el);
    return () => watch.disconnect();
  }, []);

  const close = useCallback(() => {
    setView(null);
    setHeld(null);
  }, []);

  /** A printed page is finished work. Anything new on it needs a word from the doctor first. */
  const unlessPrinted = (go: () => void) => {
    if (!visit.printedAt) return go();
    setView(null);
    setHeld({ go });
  };
  const open = (next: View) => {
    const adds = next.kind === "add" && next.section !== "allergies";
    if (adds) unlessPrinted(() => setView(next));
    else {
      setHeld(null);
      setView(next);
    }
  };

  // Back on the browser, or a swipe on a phone, leaves the print view and not the visit.
  const showPrint = () => {
    window.history.pushState({ ...window.history.state, print: true }, "", "/visit/print");
    setHanding(true);
  };
  const hidePrint = () => {
    if (window.history.state?.print) window.history.back();
    else if (atPrint()) window.history.replaceState(window.history.state, "", "/visit");
    setHanding(false);
  };
  useEffect(() => {
    const back = () => setHanding(atPrint());
    window.addEventListener("popstate", back);
    return () => window.removeEventListener("popstate", back);
  }, []);

  const change = (e: Edit) => {
    setLive(true);
    edit(e);
  };

  const start = () => {
    replay.stop();
    setLive(true);
    setNote(null);
  };

  const onCase = (c: HardCase) => {
    start();
    setHeld(null);
    openBlank(c.patient, null, c.id);
    setView({ kind: "type", text: c.text });
  };

  const onNew = async () => {
    if (listening.recording) {
      // The page being left keeps its own last words, so nobody waits for those. Only for the microphone to be off.
      void listening.finish();
      await micOff();
    }
    start();
    close();
    await startPage();
    window.scrollTo({ top: 0 });
  };

  const onType = () =>
    unlessPrinted(() => {
      // On a hard case this opens its own words again, so what is typed can't land on that patient by surprise.
      const shownCase = caseOf(getState().visit);
      setView({ kind: "type", text: shownCase ? (getState().visit.segments.at(-1)?.text ?? shownCase.text) : undefined });
    });

  const onWrite = ({ text, doctorOnly }: Typed) => {
    setDraft(null);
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
    setView(null);
  };

  /** Opens a visit of the doctor's own at once, so the sound that follows belongs to it. */
  const openOwn = () => {
    flushSync(() => {
      start();
      close();
      ownVisit();
    });
  };

  const stopListening = async () => {
    const { id } = getState().visit;
    const heard = await listening.finish();
    // Offline, the words are only late. And a page with something on it did hear something.
    const { visit: page } = getState();
    if (!heard && navigator.onLine && page.id === id && !page.segments.length && !soundOwed(page)) setNote("Heard nothing to write.");
  };

  const onMic = () => {
    if (listening.recording && !listening.paused) return void stopListening();
    if (listening.paused) return void listening.start();
    unlessPrinted(() => {
      openOwn();
      void listening.start();
    });
  };

  const onAudio = (file: File) =>
    unlessPrinted(() => {
      openOwn();
      void listening.upload(file).then((heard) => {
        if (!heard) setNote("Heard nothing to write in that file.");
      });
    });

  const onPhoto = (file: File) =>
    unlessPrinted(() => {
      openOwn();
      void addPhoto(file);
    });

  const onMove = (name: string, lines: MedicineLine[]) => {
    setLive(true);
    moveToPage(name, lines);
    setNote(`${lines.map(titleOf).join(", ")} moved to ${name}’s page. It waits at the foot of the screen.`);
  };

  const onPrint = async () => {
    if (replay.visit) return goTo("[data-stop]");
    // The last words count too, so they are read before anything is printed.
    if (listening.recording) await stopListening();
    await settled();
    const { visit: ready, settings: own } = getState();
    // Another patient was opened while the words were being read, and nobody asked to print that one.
    if (ready.id !== visit.id) return;
    if (toCheck(ready, buildFor(ready, own))) return goTo("[data-stop]");
    showPrint();
  };

  const onFinish = async () => {
    hidePrint();
    close();
    const sample = Boolean(visit.sampleId);
    const signed = await finish();
    setLive(true);
    if (sample) setNote("A blank page, ready for a visit of your own.");
    else if (signed) setNote("Visit finished. Its sound and photos are deleted from this device.");
    else setNote("Its last words are still being read. It finishes by itself once they are in.");
  };

  // What was tapped on the first page or the samples page happens here, once this page is up.
  // This page stays alive behind the others, so a panel left open for one patient closes when another one's visit is opened.
  const [left, setLeft] = useState<string | null>(null);
  const leave = useEffectEvent(() => setLeft(visit.id));
  const arrive = useEffectEvent(() => {
    const next = takeArrival();
    setHanding((open) => open && atPrint());
    if (left !== null && left !== visit.id) {
      replay.stop();
      close();
      setNote(null);
    }
    if (!next) return;
    if (next.kind === "speak") onMic();
    else if (next.kind === "type") onType();
    else if (next.kind === "audio") onAudio(next.file);
    else if (next.kind === "photo") onPhoto(next.file);
    else onCase(next.one);
  });
  useEffect(() => {
    // Two effects run in development, and the second one must not find this already gone.
    const id = window.setTimeout(arrive);
    return () => {
      window.clearTimeout(id);
      leave();
    };
  }, []);

  // The print page opened by its own address, after a reload.
  const landOnPrint = useEffectEvent(() => {
    if (!atPrint()) return;
    if (empty) window.history.replaceState(window.history.state, "", "/visit");
    else setHanding(true);
  });
  useEffect(() => {
    if (!ready) return;
    const id = window.setTimeout(landOnPrint);
    return () => window.clearTimeout(id);
  }, [ready]);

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
    if (listening.waiting > 0) return `Writing down the sound. ${waitingWords(listening.waiting)}.`;
    if (photo) return "Reading the photo…";
    if (slow) return "Slow just now. Your words are saved, and you can keep going.";
    if (reading) return "Writing…";
    if (store.lateAt !== null && store.lateAt !== lateSeen) return "A late answer came in for a page that is gone, and was ignored.";
    if (note) return note;
    if (gone?.page === visit.id && !visit.segments.length) return `That page was ${gone.how} in another tab.`;
    // Nothing was written, so there is no time to be proud of.
    if (!visit.sampleId && visit.segments.length > 0 && !hasUnread(visit) && empty && !saidWho(pad)) {
      return pad.tray.length ? "Nothing went on the page. See “Heard, not used”." : "Nothing to write down in that.";
    }
    const took = lastTook(visit);
    if (took) return took;
    if (!empty) return null;
    return (
      <>
        One patient per page. Ask first: <q>May I record this to write your prescription?</q>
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
    gone,
    visit,
    pad,
  ]);

  const letGo = async (first: Promise<void> | void) => {
    await first;
    setHeld(null);
    held?.go();
  };
  const listed = waiting.filter(isListed);
  const waitingFor = (w: Visit) => {
    if (isElsewhere(w.id)) return "open in another tab";
    if (w.grew) return "more was heard";
    if (isStuck(w)) return "not all read yet";
    return stillArriving(w) ? "still being read" : null;
  };
  const panel = held
    ? {
        title: "This page was printed",
        body: <PrintedAsk name={who.name} onNext={() => void letGo(startPage())} onMore={() => void letGo(carryOn())} />,
      }
    : panelFor();
  const askChip = asks > 0 && !listening.recording && !replay.visit && (
    <button
      type="button"
      className="open-asks"
      onClick={() => goTo(".ask") || document.querySelector<HTMLElement>(".notice button")?.focus()}
    >
      <Ask size={18} /> {plural(asks, "question")} on the page
    </button>
  );

  const last = visit.edits.at(-1);
  const printButton = <PrintButton stops={holding} empty={empty || (replay.visit !== null && !stops.length)} onPrint={() => void onPrint()} />;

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
              used={hard ? 0 : ownLetters(visit)}
              draft={draft?.visit === visit.id && (hard || view.text === undefined) ? draft : null}
              onDraft={(typed) => setDraft({ ...typed, visit: visit.id })}
              onWrite={onWrite}
              onPatient={() => open({ kind: "patient" })}
            />
          ),
        };
    }
  }

  return (
    <>
      <div className="screen">
        <TopBar held={listening.recording}>
          <div className="top-acts">
            {!phone && pad.tray.length > 0 && <TrayButton pad={pad} onOpen={() => open({ kind: "tray" })} />}
            {!phone && askChip}
            {last && !replay.visit && (
              <button type="button" className="desk-btn" onClick={() => undoEdit(last)} aria-label="Undo the last change">
                <Undo size={18} /> Undo
              </button>
            )}
            <button type="button" className="desk-btn" onClick={() => void onNew()}>
              <Plus size={18} /> New patient
            </button>
            {!phone && printButton}
          </div>
        </TopBar>

        <main className={panel && !phone ? "work work-beside" : "work"}>
          <div className="paper-side">
            <SheetHead
              visit={visit}
              replay={replay}
              hard={hard}
              twin={isElsewhere(visit.id)}
              onEditCase={onType}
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
              tray={phone}
              people={before}
              onMove={onMove}
              onSame={(one) => {
                setLive(true);
                setPrevious(one);
              }}
              onOther={() => notThese(before.map((f) => f.visit.patient.id))}
            />
          </div>
          <PanelBox phone={phone} title={panel?.title ?? null} onClose={close}>
            {panel?.body}
          </PanelBox>
        </main>
        <footer className="under-slip">
          <DemoNote />
          <Credit />
        </footer>
      </div>

      <div className="dock" ref={dock}>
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
          <Notice
            title="Is this a new patient?"
            text={
              heldOff
                ? `${who.name ? `${who.name}’s page` : "This page"} keeps what came before “${snippet(shown, second)}”, and everything from there on is held off it until you choose.`
                : `“${snippet(shown, second)}” sounds like someone else, and nothing is held off this page. Their own page would start there.`
            }
          >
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
              {who.name ? `No, it’s all ${who.name}’s` : "Same patient"}
            </button>
          </Notice>
        ) : other ? (
          <Notice
            title={`Is some of this for ${other}?`}
            text={`${theirs.map(({ line }) => titleOf(line)).join(", ")} ${theirs.length === 1 ? "was" : "were"} said for ${other}, whose allergies nobody has asked about.`}
          >
            <button
              type="button"
              className="btn btn-main btn-small"
              onClick={() =>
                onMove(
                  other,
                  theirs.map((d) => d.line),
                )
              }
            >
              Start {other}’s page with {theirs.length === 1 ? "it" : "them"}
            </button>
            <button type="button" className="btn btn-small" onClick={() => theirs.forEach((d) => change(d.mine))}>
              {who.name ? `No, it’s all ${who.name}’s` : "Same patient"}
            </button>
          </Notice>
        ) : trouble && ["bad-photo", "parted"].includes(trouble.code) ? (
          <Notice title={trouble.message} onClose={clearTrouble} />
        ) : trouble && trouble.code !== "offline" ? (
          <Notice title={trouble.message} text="Try again, or put the words on the page by hand.">
            <button type="button" className="btn btn-main btn-small" onClick={retryNow}>
              Try again
            </button>
            <Unread visit={visit} onEdit={change} />
          </Notice>
        ) : micLate ? (
          <Notice
            title="The microphone hasn’t started."
            text="Look for a question from the browser and allow it. Or type, or add an audio file or a photo."
          >
            <button type="button" className="btn btn-main btn-small" onClick={onType}>
              Type instead
            </button>
          </Notice>
        ) : listening.cut?.visitId === visit.id ? (
          <Notice title="Recording stopped." text={cutWords(listening.cut, online)}>
            <button type="button" className="btn btn-small" onClick={listening.clearCut}>
              OK
            </button>
          </Notice>
        ) : null}
        {listed.length > 0 && !listening.recording && (
          <nav className="waiting" aria-label="Pages not finished">
            <span>Not finished</span>
            <ul>
              {listed.map((w) => (
                <li key={w.id}>
                  <button
                    type="button"
                    className="desk-btn"
                    onClick={() => {
                      start();
                      close();
                      openWaiting(w.id);
                    }}
                  >
                    {pageName(w)}
                    {waitingFor(w) && <small>{waitingFor(w)}</small>}
                  </button>
                </li>
              ))}
            </ul>
          </nav>
        )}
        <Bar
          recording={listening.recording}
          paused={listening.paused}
          starting={listening.starting}
          level={listening.level}
          clock={listening.clock}
          print={phone && printButton}
          onMic={onMic}
          onType={onType}
          onAudio={onAudio}
          onPhoto={onPhoto}
        >
          <span role="status">{status}</span>
          {phone && askChip}
        </Bar>
      </div>

      <Announcer message={ready ? spokenSummary(pad, holding) : ""} />
      <Handover
        visit={shown}
        pad={pad}
        settings={settings}
        open={handing}
        blocked={holding}
        unread={hasUnread(visit) || soundOwed(visit)}
        asks={asks}
        onClose={hidePrint}
        onPrinted={markPrinted}
        onFinish={() => void onFinish()}
      />
    </>
  );
}

const atPrint = () => window.location.pathname === "/visit/print";

const DOUBLE_MS = 500;
const SAME_SPOT_PX = 10;

/**
 * The second click of a double click is meant for the button under the first one.
 * When that button has gone, the click would land on whatever took its place, and once opened another patient's page.
 */
function stopStrayClicks(): () => void {
  let last: { x: number; y: number; at: number; on: Element | null } | null = null;
  const guard = (e: MouseEvent) => {
    // The keyboard and the page's own clicks have no place on the screen.
    if (!e.detail || !e.isTrusted || !(e.target instanceof Element)) return;
    const on = e.target.closest("label") ?? e.target.closest("button, a, summary, input, textarea");
    const again = last && e.timeStamp - last.at < DOUBLE_MS && Math.hypot(e.clientX - last.x, e.clientY - last.y) < SAME_SPOT_PX;
    if (again && last?.on !== on) {
      e.preventDefault();
      e.stopImmediatePropagation();
    } else last = { x: e.clientX, y: e.clientY, at: e.timeStamp, on };
  };
  document.addEventListener("click", guard, true);
  return () => document.removeEventListener("click", guard, true);
}

/** Brings the first thing that needs an answer into view, and puts the keyboard there. */
function goTo(selector: string): boolean {
  const first = document.querySelector<HTMLElement>(`.paper ${selector}`);
  first?.scrollIntoView({ block: "center", behavior: "smooth" });
  first?.querySelector<HTMLElement>("button")?.focus({ preventScroll: true });
  return first !== null;
}

/** Letters that will share a page with whatever is typed next. */
const ownLetters = (visit: Visit) => (visit.sampleId ? 0 : visit.segments.reduce((n, s) => n + s.text.length, 0));

const saidWho = (pad: Pad) => pad.allergies.length > 0 || Object.values(pad.who ?? {}).some(Boolean);

const hasAnything = (pad: Pad) =>
  pad.medicines.length +
    pad.complaints.length +
    pad.findings.length +
    pad.diagnosis.length +
    pad.tests.length +
    pad.advice.length +
    pad.history.length >
    0 || pad.review.state !== "blank";

/** What a reload did to a recording. The sound was saved, and the doctor has to start the microphone again by hand. */
const cutWords = ({ seconds, reading }: { seconds: number; reading: boolean }, online: boolean): string => {
  if (!reading) return "Check that your last words are on the page, then tap Speak to carry on.";
  const saved =
    seconds === 0
      ? "What you said was saved and is"
      : seconds === 1
        ? "1 second was saved and is"
        : `${seconds} seconds were saved and are`;
  return online ? `${saved} being read.` : `${saved} waiting for the connection.`;
};

const pageAt = (visit: Visit) => `${visit.id}:${visit.revision}`;

/** How long the last words took. Nothing when nobody timed them, because a guess would be worse than no number. */
const lastTook = (visit: Visit): string | null => {
  const t = visit.timings.at(-1);
  const source = visit.segments.find((s) => s.id === t?.segmentId)?.source;
  if (visit.sampleId || !t?.shownAt || t.endedAt === null || t.shownAt < t.endedAt || source === "photo") return null;
  return `On the page ${((t.shownAt - t.endedAt) / 1000).toFixed(1)} seconds after ${source === "mic" ? "the last sound" : "you added it"}.`;
};

const TAMIL = /[\u0B80-\u0BFF]/;
/** Tamil speech is misheard more often than Hindi or English. Typed Tamil isn't heard at all, so it needs no warning. */
const tamilSpeech = (visit: Visit): boolean => {
  const spoken = visit.segments.filter((s) => s.source === "mic" || s.source === "upload");
  return visit.patient.lang === "ta" ? spoken.length > 0 || visit.segments.length === 0 : spoken.some((s) => TAMIL.test(s.text));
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
  twin,
  onEditCase,
  onTry,
}: {
  visit: Visit;
  replay: ReturnType<typeof useReplay>;
  hard: HardCase | null;
  /** Another tab has this page open too. */
  twin: boolean;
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
  const ran = hard && visit.segments.length > 0 ? hard : null;
  const tamil = tamilSpeech(visit) && <span className="tamil"> Tamil speech is still experimental. Please read each line.</span>;
  const started = visit.segments.length + visit.edits.length > 0;
  if (!twin && !visit.sampleId && !ran && !visit.grew && !started && !tamil) return null;
  return (
    <div className="sheet-head">
      {twin ? (
        <p>
          <b>This page is open in another tab too.</b> What you change in one shows in both.{tamil}
        </p>
      ) : visit.sampleId === "repeat" ? (
        <RepeatHint onTry={onTry} />
      ) : visit.sampleId ? (
        <p>
          <b>A finished sample.</b> Tap any line for the words behind it<span className="wide-only">, and hear them</span>.{tamil}
        </p>
      ) : ran ? (
        <p>
          <b>What to look for.</b> {ran.watch}
        </p>
      ) : visit.grew ? (
        <p>
          <b>More was heard after you finished this.</b> Check the page, then print it again.{tamil}
        </p>
      ) : (
        <p>
          {started && "Tap any line for the words behind it, or to change it."}
          {tamil}
        </p>
      )}
      <div className="sheet-acts">
        {ran && (
          <button type="button" className="desk-btn" onClick={onEditCase}>
            Change the words
          </button>
        )}
        {(visit.sampleId || ran) && (
          <Link href="/samples" className="desk-btn">
            All samples
          </Link>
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

/** A printed page left open is how one patient's medicines once printed under the next one's name. */
function PrintedAsk({ name, onNext, onMore }: { name: string; onNext: () => void; onMore: () => void }) {
  return (
    <div className="whose">
      <p>Is this for the next patient, or more for the same one?</p>
      <div className="whose-acts">
        <button type="button" className="btn btn-main" onClick={onNext} autoFocus>
          Next patient
        </button>
        <button type="button" className="btn" onClick={onMore}>
          More for {name || "the same patient"}
        </button>
      </div>
      <p className="quiet">The next patient gets a clean page. This visit is then finished, and its sound is deleted.</p>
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
  useClosesOnLeave(box);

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
