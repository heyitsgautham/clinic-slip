"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { arriveWith } from "@/client/visit/arrive";
import { begin, openSample } from "@/client/visit/store";
import { CASES } from "@/samples/cases";
import { SAMPLES } from "@/samples/visits";

export function Samples() {
  const router = useRouter();
  useEffect(() => void begin(), []);
  return (
    <>
      <section aria-labelledby="finished">
        <h2 id="finished">Finished visits</h2>
        <ul className="rows">
          {SAMPLES.map((s) => (
            <li key={s.id}>
              <button
                type="button"
                className="row"
                onClick={() => {
                  openSample(s.id);
                  router.push("/visit");
                }}
              >
                <b>{s.title}</b>
                <span>{s.about}</span>
              </button>
            </li>
          ))}
        </ul>
      </section>
      <section aria-labelledby="hard">
        <h2 id="hard">Hard cases</h2>
        <p>These have no stored answer. You see the words first, can change them, and each run is live.</p>
        <ul className="rows">
          {CASES.map((c) => (
            <li key={c.id}>
              <button
                type="button"
                className="row"
                onClick={() => {
                  arriveWith({ kind: "case", one: c });
                  router.push("/visit");
                }}
              >
                <b>{c.title}</b>
                <span>{c.watch}</span>
              </button>
            </li>
          ))}
        </ul>
      </section>
    </>
  );
}
