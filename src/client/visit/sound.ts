// Where the sound and photos behind a line are found, played and deleted.

import { deleteSound, soundOf } from "@/client/audio";
import type { Evidence, Segment } from "@/domain/types";
import { soundUrl } from "@/samples/sounds";
import * as db from "./db";
import type { Visit } from "./visit";

/** The sound of one stretch, or null when it has been deleted or was never recorded. */
export async function soundFor(visit: Visit, segmentId: string): Promise<Blob | null> {
  if (!visit.sampleId) return soundOf(segmentId);
  // Read whole, because Safari won't play a file handed over in one piece when it asked for part of it.
  const file = await fetch(soundUrl(segmentId)).catch(() => null);
  return file?.ok ? file.blob() : null;
}

export async function photoFor(segmentId: string): Promise<string | null> {
  const saved = await db.read("photos", segmentId);
  return saved instanceof Blob ? URL.createObjectURL(saved) : null;
}

export const keepPhoto = (segmentId: string, photo: Blob) => db.write("photos", segmentId, photo);
export const dropPhoto = (segmentId: string) => db.drop("photos", segmentId);

/** Deletes every sound and photo behind a visit, including any still waiting to be sent. */
export async function deleteSoundOf(visit: Visit): Promise<void> {
  const segmentIds = visit.segments.map((s) => s.id);
  await Promise.all([deleteSound({ visitId: visit.id }), deleteSound({ segmentIds }), ...segmentIds.map(dropPhoto)]);
}

export const eraseSound = () => deleteSound("everything");

/** The part of a stretch where these words were said, when a listener gave times for each word. */
export function momentOf(segment: Segment, evidence: Evidence): { startMs: number; endMs: number } | null {
  const timed = segment.heard.find((h) => h.words?.length && h.text === segment.text);
  if (!timed?.words) return null;
  let from = 0;
  const said = timed.words.flatMap((w) => {
    const start = segment.text.indexOf(w.text, from);
    if (start < 0) return [];
    from = start + w.text.length;
    return start < evidence.end && from > evidence.start ? [w] : [];
  });
  if (!said.length) return null;
  const EDGE_MS = 250;
  return { startMs: Math.max(0, said[0].startMs - EDGE_MS), endMs: said[said.length - 1].endMs + EDGE_MS };
}

let playing: HTMLAudioElement | null = null;

/** Plays one moment, and stops whatever was playing before it. Resolves when it ends. */
export function play(sound: Blob, moment: { startMs: number; endMs: number } | null): Promise<void> {
  playing?.pause();
  const url = URL.createObjectURL(sound);
  const audio = new Audio(url);
  playing = audio;
  return new Promise<void>((resolve, reject) => {
    audio.onended = () => resolve();
    audio.onpause = () => resolve();
    audio.onerror = () => reject(new Error("This sound could not be played."));
    if (moment) {
      audio.currentTime = moment.startMs / 1000;
      audio.ontimeupdate = () => {
        if (audio.currentTime * 1000 >= moment.endMs) audio.pause();
      };
    }
    audio.play().catch(reject);
  }).finally(() => URL.revokeObjectURL(url));
}

export const stopPlaying = () => playing?.pause();
