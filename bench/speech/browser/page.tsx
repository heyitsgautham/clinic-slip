// A bare page around the real hook, so the browser check drives exactly what the app ships.
import { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import type { Segment } from "@/domain/types";
import { deleteSound, playSound, resendSaved, soundOf, useRecorder, type RecorderApi } from "@/client/audio";

/** One call of onSegment. The same id comes again when more of the same order was joined to it. */
type Arrival = Segment & { visitId: string; atMs: number; at: number; saidAt: number | null };
const probe = {
  api: null as RecorderApi | null,
  arrivals: [] as Arrival[],
  /** When the microphone opened, on the page's clock. */
  openedMs: 0,
  levels: [] as number[],
  finished: null as boolean | null,
  uploaded: null as boolean | null,
  soundOf, playSound, deleteSound, resendSaved,
};
declare global {
  interface Window {
    probe: typeof probe;
    setVisit: (id: string) => void;
  }
}
window.probe = probe;

function Page() {
  const [visitId, setVisitId] = useState(new URLSearchParams(location.search).get("visit") ?? "visit-1");
  const [segments, setSegments] = useState<Segment[]>([]);
  const api = useRecorder({
    visitId,
    segments,
    hints: (new URLSearchParams(location.search).get("hints") ?? "").split(",").filter(Boolean),
    onSegment: (segment, from, saidAt) => {
      probe.arrivals.push({ ...segment, visitId: from, atMs: performance.now(), at: Date.now(), saidAt });
      setSegments((all) => [...all.filter((s) => s.id !== segment.id), segment].sort((a, b) => a.startMs - b.startMs));
    },
  });
  // The check reads these from outside React.
  useEffect(() => void (window.setVisit = setVisitId), []);
  useEffect(() => {
    probe.api = api;
    if (!api.recording) return;
    probe.openedMs ||= performance.now();
    probe.levels.push(api.level);
  });
  return (
    <>
      <pre>{JSON.stringify({ ...api, segments: segments.length }, null, 1)}</pre>
      {segments.map((s) => <p key={s.id}>{s.text}</p>)}
    </>
  );
}

document.getElementById("start")!.onclick = () => void probe.api!.start();
document.getElementById("finish")!.onclick = () => void probe.api!.finish().then((v) => (probe.finished = v));
document.getElementById("file")!.onchange = (e) => {
  probe.uploaded = null;
  void probe.api!.upload((e.target as HTMLInputElement).files![0]).then((v) => (probe.uploaded = v));
};
createRoot(document.getElementById("root")!).render(<Page />);
