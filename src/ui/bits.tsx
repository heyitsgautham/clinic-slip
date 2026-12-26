"use client";

import { useEffect, useState } from "react";
import type { Choice, Evidence, Field, Pad, Segment } from "@/domain/types";
import { momentOf, photoFor, play, soundFor, stopPlaying } from "@/client/visit/sound";
import type { Visit } from "@/client/visit/visit";
import { Ask, Play, Square } from "./icons";

/** Keeps "1 mg" on one line, because a number alone at the end of a line can be misread. */
const holdUnits = (text: string) => text.replace(/(\d) (mg|mcg|ml|g|IU|units?|%)(?![a-z])/gi, "$1\u00a0$2");

/**
 * One value on the paper.
 * Black needs no mark. A doubt is highlighted, and a value nobody said is a gap with its name in it.
 */
export function Bit({ field, gap, className }: { field: Field<unknown>; gap?: string; className?: string }) {
  if (!field.text) {
    return gap ? (
      <span className={`gap ${className ?? ""}`}>
        <span className="sr">not said: </span>
        {gap}
      </span>
    ) : null;
  }
  return (
    <span key={field.text} className={`bit ${field.state === "check" ? "doubt" : ""} ${className ?? ""}`}>
      {holdUnits(field.text)}
      {field.state === "check" && <span className="sr"> (check this)</span>}
    </span>
  );
}

export function Choices({ choices, onPick, current }: { choices: Choice[]; onPick: (value: string) => void; current?: string }) {
  return (
    <div className="choices">
      {choices.map((c) => (
        <button
          key={c.value}
          type="button"
          className="choice"
          aria-pressed={current === undefined ? undefined : c.value === current}
          onClick={() => onPick(c.value)}
        >
          <b>{c.label}</b>
          {c.detail && <small>{c.detail}</small>}
        </button>
      ))}
    </div>
  );
}

export const clock = (ms: number) => {
  const s = Math.floor(ms / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
};

/** The stored words with the used parts marked. The text is always sliced from what was stored. */
function Marked({ text, spans }: { text: string; spans: Evidence[] }) {
  const sorted = [...spans].sort((a, b) => a.start - b.start);
  const parts: React.ReactNode[] = [];
  let at = 0;
  for (const span of sorted) {
    const start = Math.max(at, span.start);
    const end = Math.min(text.length, span.end);
    if (end <= start) continue;
    parts.push(text.slice(at, start), <mark key={start}>{text.slice(start, end)}</mark>);
    at = end;
  }
  parts.push(text.slice(at));
  return <>{parts}</>;
}

const SOURCE: Record<Segment["source"], string> = {
  mic: "Heard",
  upload: "From the audio file",
  text: "Typed or pasted",
  photo: "Read from the photo",
};

/** Every stretch behind one line: the exact words, what the other listener made of them, and the sound. */
export function Proof({ visit, evidence }: { visit: Visit; evidence: Evidence[] }) {
  const used = visit.segments.filter((s) => evidence.some((e) => e.segmentId === s.id));
  const earlier = evidence.filter((e) => !visit.segments.some((s) => s.id === e.segmentId));
  if (!used.length) {
    return (
      <p className="quiet">
        {earlier.length > 0 && visit.previous ? "Carried over from the last prescription." : "You typed this yourself."}
      </p>
    );
  }
  return (
    <ul className="proof">
      {used.map((segment) => (
        <Stretch key={segment.id} visit={visit} segment={segment} spans={evidence.filter((e) => e.segmentId === segment.id)} />
      ))}
    </ul>
  );
}

// A long paste shows only the lines around the quoted words.
const AROUND = 160;

function Stretch({ visit, segment, spans }: { visit: Visit; segment: Segment; spans: Evidence[] }) {
  const from = Math.max(0, Math.min(...spans.map((s) => s.start)) - AROUND);
  const to = Math.min(segment.text.length, Math.max(...spans.map((s) => s.end)) + AROUND);
  const others = segment.heard.filter((h) => h.text && h.text !== segment.text && !h.error);
  const spoken = segment.source === "mic" || segment.source === "upload";
  return (
    <li>
      <blockquote>
        {from > 0 && "… "}
        <Marked text={segment.text.slice(from, to)} spans={spans.map((s) => ({ ...s, start: s.start - from, end: s.end - from }))} />
        {to < segment.text.length && " …"}
      </blockquote>
      {others.map((h) => (
        <p key={h.listener} className="other-ear">
          The second listener heard: “{h.text}”
        </p>
      ))}
      <div className="proof-foot">
        <span>
          {SOURCE[segment.source]}
          {spoken && ` at ${clock(segment.startMs)}`}
        </span>
        {spoken && <Hear visit={visit} segment={segment} spans={spans} />}
      </div>
      {segment.source === "photo" && <Photo segmentId={segment.id} />}
    </li>
  );
}

function Hear({ visit, segment, spans }: { visit: Visit; segment: Segment; spans: Evidence[] }) {
  const [state, setState] = useState<"idle" | "playing" | "gone">("idle");
  useEffect(() => stopPlaying, []);
  const listen = async () => {
    if (state === "playing") return stopPlaying();
    const sound = await soundFor(visit, segment.id);
    if (!sound) return setState("gone");
    setState("playing");
    try {
      const whole = { segmentId: segment.id, start: Math.min(...spans.map((s) => s.start)), end: Math.max(...spans.map((s) => s.end)) };
      await play(sound, momentOf(segment, whole));
      setState("idle");
    } catch {
      setState("gone");
    }
  };
  if (state === "gone") return <span role="status">{visit.signedAt ? "Sound deleted at sign-off" : "No sound was kept for this"}</span>;
  return (
    <button type="button" className="btn btn-small" onClick={listen}>
      {state === "playing" ? <Square size={16} /> : <Play size={16} />}
      {state === "playing" ? "Stop" : "Hear it"}
    </button>
  );
}

function Photo({ segmentId }: { segmentId: string }) {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    let made: string | null = null;
    let left = false;
    void photoFor(segmentId).then((u) => {
      if (left && u) URL.revokeObjectURL(u);
      else setUrl((made = u));
    });
    return () => {
      left = true;
      if (made) URL.revokeObjectURL(made);
    };
  }, [segmentId]);
  // eslint-disable-next-line @next/next/no-img-element -- a local blob, never fetched
  return url ? <img src={url} alt="The photo these words were read from" className="proof-photo" /> : null;
}

/** The way to what was heard and left off the page. On a desk it is in the dock, where it is always in sight. */
export function TrayButton({ pad, onOpen }: { pad: Pad; onOpen: () => void }) {
  const important = pad.tray.some((t) => t.important);
  return (
    <button type="button" className={`tray-tab ${important ? "tray-important" : ""}`} onClick={onOpen}>
      {important && <Ask size={18} />}
      Heard, not used <b>{pad.tray.length}</b>
    </button>
  );
}

/** A box that is open on top of everything also blocks the pages behind it, even once its own page is hidden. So it closes when its page is left. */
export function useClosesOnLeave(box: React.RefObject<HTMLDialogElement | null>) {
  useEffect(() => {
    const dialog = box.current;
    return () => dialog?.close();
  }, [box]);
}

/** Tells a screen reader about new lines and stops, without moving focus or making a sound. */
export function Announcer({ message }: { message: string }) {
  const [said, setSaid] = useState("");
  useEffect(() => {
    // An empty page clears it at once, so nothing here can still name the last patient's medicines.
    const id = window.setTimeout(() => setSaid(message), message ? 400 : 0);
    return () => window.clearTimeout(id);
  }, [message]);
  return (
    <p className="sr" role="status">
      {said}
    </p>
  );
}
