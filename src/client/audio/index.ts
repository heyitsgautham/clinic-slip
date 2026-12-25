"use client";

import { useEffect, useRef, useSyncExternalStore } from "react";
import { IDLE, Recorder, type RecorderOptions, type RecorderState } from "./recorder";

export type { RecorderOptions, RecorderState } from "./recorder";
export { LONGEST_MINUTES } from "./file";

// One recorder for the page, so a re-render or a change of screen never stops a recording.
let shared: Recorder | null = null;
const recorder = () => (shared ??= new Recorder());

export type RecorderApi = RecorderState & {
  /** Turns the microphone on, or carries on after a phone call. Call it straight from a tap. */
  start: () => Promise<void>;
  /** Stops, then waits up to 20 seconds for the last words. True when anything was heard since start(). */
  finish: () => Promise<boolean>;
  /** Any common sound file up to 15 minutes. Resolves when all of it is back. True when anything was heard. */
  upload: (file: File) => Promise<boolean>;
  /** Sends stretches the server refused, again. For the open visit unless another is named. */
  retry: (visitId?: string) => Promise<void>;
  /** Puts away the trouble message. */
  clear: () => void;
  /** Puts away the note that a reload stopped the recording. start() does it too. */
  clearCut: () => void;
};

const nowhere = () => () => {};

/** The microphone, its queue and its uploads, for one visit at a time. */
export function useRecorder(options: RecorderOptions): RecorderApi {
  const state = useSyncExternalStore(
    typeof window === "undefined" ? nowhere : recorder().watch,
    () => recorder().look(),
    () => IDLE,
  );
  const latest = useRef(options);
  useEffect(() => {
    latest.current = options;
    recorder().configure({ ...options, onSegment: (...said) => latest.current.onSegment(...said) });
  });
  useEffect(() => {
    const r = recorder();
    window.addEventListener("online", r.connection);
    window.addEventListener("offline", r.connection);
    window.addEventListener("pagehide", r.visibility);
    document.addEventListener("visibilitychange", r.visibility);
    return () => {
      window.removeEventListener("online", r.connection);
      window.removeEventListener("offline", r.connection);
      window.removeEventListener("pagehide", r.visibility);
      document.removeEventListener("visibilitychange", r.visibility);
    };
  }, []);
  const { start, finish, upload, retry, clear, clearCut } = typeof window === "undefined" ? NONE : recorder();
  return { ...state, start, finish, upload, retry, clear, clearCut };
}

const NONE = {
  start: async () => {}, finish: async () => false, upload: async () => false, retry: async () => {}, clear: () => {}, clearCut: () => {},
};

/** The sound of a stretch, or of the part between two times inside it, as a WAV. Null once it has been deleted. */
export const soundOf = (segmentId: string, fromMs?: number, toMs?: number) => recorder().soundOf(segmentId, fromMs, toMs);

/** Deletes sound from this device and stops anything still being sent. Call it at sign-off with the visit's id. */
export const deleteSound = (what: { visitId: string } | { segmentIds: string[] } | "everything") => recorder().deleteSound(what);

/**
 * Sends sound that a closed page left without words, for these visits, each under its own id.
 * The words arrive through onSegment. Call it once, when the list of waiting visits has been read back.
 */
export const resendSaved = (visitIds: string[]) => recorder().resendSaved(visitIds);

let playing: HTMLAudioElement | null = null;

/** Plays a stretch, or the part between two times inside it. False when the sound has been deleted. */
export async function playSound(segmentId: string, fromMs?: number, toMs?: number): Promise<boolean> {
  stopSound();
  const sound = await soundOf(segmentId, fromMs, toMs);
  if (!sound) return false;
  const url = URL.createObjectURL(sound);
  const audio = new Audio(url);
  playing = audio;
  try {
    await new Promise<void>((resolve, reject) => {
      audio.onended = audio.onpause = () => resolve();
      audio.onerror = () => reject(new Error("This sound could not be played."));
      audio.play().catch(reject);
    });
  } finally {
    URL.revokeObjectURL(url);
  }
  return true;
}

export function stopSound() {
  playing?.pause();
  playing = null;
}
