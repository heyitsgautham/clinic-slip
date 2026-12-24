"use client";

import { useEffect, useMemo, useRef } from "react";
import { useRecorder } from "@/client/audio";
import type { Segment } from "@/domain/types";
import { hintsFor } from "./settings";
import { addWords, now, useStore } from "./store";

/**
 * The recorder leaves this much quiet after the last sound. Taking it off counts the wait from the last word.
 * The services' own word times are not used, because they drift and once made an answer arrive before it was asked for.
 */
const QUIET_AFTER_MS = 300;

/** The microphone and sound files, tied to the open visit. */
export function useListening() {
  const { visit, settings } = useStore();
  const hints = useMemo(() => hintsFor(visit, settings), [visit, settings]);

  // The recorder's clock starts with the visit's first recording. Only then is the wall time of a last word known exactly.
  const began = useRef<{ visitId: string; at: number } | null>(null);
  const wasOn = useRef(false);
  const uploaded = useRef<number | null>(null);

  const onSegment = (segment: Segment, visitId: string) => {
    const start = began.current;
    const endedAt =
      segment.source === "upload" ? uploaded.current : start?.visitId === visitId ? start.at + segment.endMs - QUIET_AFTER_MS : null;
    addWords(visitId, segment, endedAt);
  };
  const recorder = useRecorder({ visitId: visit.id, segments: visit.segments, hints, onSegment });

  const { recording } = recorder;
  const fresh = visit.segments.length === 0;
  useEffect(() => {
    if (recording && !wasOn.current) began.current = fresh ? { visitId: visit.id, at: now() } : null;
    wasOn.current = recording;
  }, [recording, fresh, visit.id]);

  return {
    ...recorder,
    clock: `${Math.floor(recorder.seconds / 60)}:${String(recorder.seconds % 60).padStart(2, "0")}`,
    upload: (file: File) => {
      uploaded.current = now();
      return recorder.upload(file);
    },
  };
}
