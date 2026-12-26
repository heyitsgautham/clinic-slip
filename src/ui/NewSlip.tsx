"use client";

import { useRouter } from "next/navigation";
import { useEffect, useEffectEvent } from "react";
import { arriveWith, type Arrival } from "@/client/visit/arrive";
import { begin, startPage } from "@/client/visit/store";
import { FileWay } from "./Desk";
import { Camera, Mic, Pen, Sound } from "./icons";
import { DemoNote } from "./TopBar";

/** Opens a clean slip with one way of getting the words in already begun. */
function useStart() {
  const router = useRouter();
  useEffect(() => void begin(), []);
  useEffect(() => router.prefetch("/visit"), [router]);
  return async (next: Arrival) => {
    arriveWith(next);
    await startPage();
    router.push("/visit");
  };
}

const SOUND_FILES = "audio/*,video/mp4,.m4a,.ogg,.opus";

/** The same four ways as small buttons, for the first page. */
export function QuickWays() {
  const start = useStart();
  return (
    <div className="quick">
      <button type="button" className="way" onClick={() => void start({ kind: "speak" })}>
        <Mic size={22} /> <span>Start speaking</span>
      </button>
      <button type="button" className="way" onClick={() => void start({ kind: "type" })}>
        <Pen size={22} /> <span>Type or paste</span>
      </button>
      <FileWay label="Audio file" accept={SOUND_FILES} onFile={(file) => void start({ kind: "audio", file })} className="" icon={<Sound size={22} />} />
      <FileWay label="Photo" accept="image/*" onFile={(file) => void start({ kind: "photo", file })} className="" icon={<Camera size={22} />} />
    </div>
  );
}

/** The four ways to start a slip, each with what it is for. */
export function NewSlip() {
  const start = useStart();

  // A recording or a photo copied from another app can be pasted straight onto this page.
  const onPaste = useEffectEvent((e: ClipboardEvent) => {
    const file = e.clipboardData?.files[0];
    if (!file) return;
    e.preventDefault();
    void start({ kind: file.type.startsWith("image/") ? "photo" : "audio", file });
  });
  useEffect(() => {
    const paste = (e: ClipboardEvent) => onPaste(e);
    window.addEventListener("paste", paste);
    return () => window.removeEventListener("paste", paste);
  }, []);

  return (
    <>
      <div className="ways">
        <button type="button" className="way way-speak" onClick={() => void start({ kind: "speak" })}>
          <Mic size={44} />
          <span>Start speaking</span>
          <small>In Hindi, English or Tamil. Ask first: “May I record this to write your prescription?”</small>
        </button>
        <button type="button" className="way" onClick={() => void start({ kind: "type" })}>
          <Pen size={28} />
          <span>Type or paste</span>
          <small>A whole conversation, or shorthand such as Dolo 650 TDS 3 days.</small>
        </button>
        <FileWay
          label="Audio file"
          note="Pick a recording, or paste one here."
          accept={SOUND_FILES}
          onFile={(file) => void start({ kind: "audio", file })}
          className=""
          icon={<Sound size={28} />}
        />
        <FileWay
          label="Photo"
          note="A strip or an old slip, for what the patient already takes."
          accept="image/*"
          onFile={(file) => void start({ kind: "photo", file })}
          className=""
          icon={<Camera size={28} />}
        />
      </div>
      <DemoNote />
    </>
  );
}
