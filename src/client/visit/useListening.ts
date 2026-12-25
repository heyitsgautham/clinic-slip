"use client";

import { useLayoutEffect, useMemo, useRef } from "react";
import { useRecorder } from "@/client/audio";
import type { Segment } from "@/domain/types";
import { hintsFor } from "./settings";
import { addWords, getState, noteSound, now, useStore } from "./store";

/** A time of day as this page's own clock has it. Null when nobody knows it, or when the clock was changed in between. */
const onOurClock = (at: number | null): number | null => (at === null || at > Date.now() ? null : now() - (Date.now() - at));

/** The microphone and sound files, tied to the open visit. */
export function useListening() {
  const { visit, settings } = useStore();
  const hints = useMemo(() => hintsFor(visit, settings), [visit, settings]);

  /** Nobody can say when the last word of a file was spoken, so its wait is counted from when it was added. */
  const file = useRef<{ visitId: string; at: number } | null>(null);
  const onSegment = (segment: Segment, visitId: string, saidAt: number | null) => {
    const added = file.current?.visitId === visitId ? file.current.at : null;
    addWords(visitId, segment, onOurClock(segment.source === "upload" ? added : saidAt));
  };
  const recorder = useRecorder({ visitId: visit.id, segments: visit.segments, hints, onSegment });

  const { unheard } = recorder;
  const recording = recorder.recording || recorder.opening ? visit.id : null;
  useLayoutEffect(() => noteSound(unheard, recording), [unheard, recording]);

  return {
    ...recorder,
    clock: `${Math.floor(recorder.seconds / 60)}:${String(recorder.seconds % 60).padStart(2, "0")}`,
    upload: (chosen: File) => {
      // The page may have been opened a moment ago for this very file, so it is asked for now.
      file.current = { visitId: getState().visit.id, at: Date.now() };
      return recorder.upload(chosen);
    },
  };
}
