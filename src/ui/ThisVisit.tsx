"use client";

import { useEffect } from "react";
import { begin, useStore } from "@/client/visit/store";
import { plural } from "./format";

/** The gap between two moments, or why there isn't one. */
function Took({ from, to }: { from: number | null; to?: number }) {
  if (from === null || (to !== undefined && to < from)) return <span className="not-measured">not measured</span>;
  if (!to) return <span className="not-measured">not yet</span>;
  return <>{((to - from) / 1000).toFixed(1)} s</>;
}

/** Real times from the visit now open in this browser. Nothing here is typical or averaged across people. */
export function ThisVisit() {
  const { visit, ready } = useStore();
  useEffect(() => {
    void begin();
  }, []);
  const rows = visit.sampleId ? [] : visit.timings;
  if (!ready || !rows.length) {
    return (
      <p className="not-measured">
        Not measured. The samples hold stored answers, so they have no times. Speak or type a visit of your own, then come back here.
      </p>
    );
  }
  const kind = new Map(visit.segments.map((s) => [s.id, s]));
  return (
    <>
      <p>
        Your open visit has {plural(rows.length, "piece")} of speech or text. Each time is counted from the last sound of that piece, or
        from when you added it, on this device’s own clock. In a noisy room the last sound can come later than the last word.
      </p>
      <div className="wide-table" tabIndex={0} role="region" aria-label="Times for this visit">
        <table>
          <thead>
            <tr>
              <th scope="col">Piece</th>
              <th scope="col">Began with</th>
              <th scope="col">Words back</th>
              <th scope="col">On the page</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((t, i) => {
              const segment = kind.get(t.segmentId);
              const text = segment?.text ?? "";
              const typed = segment?.source === "text";
              return (
                <tr key={t.segmentId}>
                  <td>{i + 1}</td>
                  <td>{text.length > 48 ? `${text.slice(0, 45)}…` : text || "No words"}</td>
                  <td>{typed ? "typed" : <Took from={t.endedAt} to={t.heardAt} />}</td>
                  <td>
                    <Took from={t.endedAt} to={t.shownAt} />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </>
  );
}
