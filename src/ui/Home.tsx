"use client";

import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { arriveWith, type Arrival } from "@/client/visit/arrive";
import { begin, isListed, openSample, openWaiting, startPage, useStore } from "@/client/visit/store";
import { pageName } from "@/client/visit/who";
import { SAMPLES } from "@/samples/visits";
import slip from "../../public/slip.png";
import { Credit } from "./Credit";
import { FileWay } from "./Desk";
import { Camera, Mic, Pen, Sound } from "./icons";
import { DemoNote, TopBar } from "./TopBar";

/** The cover of the pad: start a visit, go back to one, or open a sample. */
export function Home() {
  const router = useRouter();
  const { visit, waiting, ready } = useStore();
  useEffect(() => void begin(), []);
  useEffect(() => router.prefetch("/visit"), [router]);

  const start = async (next: Arrival) => {
    arriveWith(next);
    await startPage();
    router.push("/visit");
  };
  const open = (go: () => void) => {
    go();
    router.push("/visit");
  };
  const unfinished = ready ? [visit, ...waiting].filter((v) => !v.sampleId && isListed(v)) : [];

  return (
    <div className="home">
      <div className="cover">
        <TopBar />
        <main className="cover-in">
          <div className="cover-words">
            <h1>Talk to your patient, and the slip writes itself</h1>
            <p>Speak in Hindi, English or Tamil. Anything it isn’t sure of becomes a question before you print.</p>
            <button type="button" className="start" onClick={() => void start({ kind: "speak" })}>
              <Mic size={26} /> Start speaking
            </button>
            <div className="start-other">
              <button type="button" className="way" onClick={() => void start({ kind: "type" })}>
                <Pen size={22} /> <span>Type or paste</span>
              </button>
              <FileWay
                label="Audio file"
                accept="audio/*,video/mp4,.m4a,.ogg,.opus"
                onFile={(file) => void start({ kind: "audio", file })}
                className=""
                icon={<Sound size={22} />}
              />
              <FileWay label="Photo" accept="image/*" onFile={(file) => void start({ kind: "photo", file })} className="" icon={<Camera size={22} />} />
            </div>
            <p className="cover-demo">A demo that can be wrong. Use invented patients only.</p>
          </div>
          <button type="button" className="cover-slip" onClick={() => open(() => openSample("first"))}>
            <Image src={slip} alt="Open a finished sample: five medicines for Kamla B., one of them with a question" priority sizes="(max-width: 1019px) 100vw, 52vw" />
          </button>
        </main>
      </div>
      <div className="home-rest">
        {unfinished.length > 0 && (
          <section aria-labelledby="unfinished">
            <h2 id="unfinished">Not finished</h2>
            <ul className="rows">
              {unfinished.map((v) => (
                <li key={v.id}>
                  <button type="button" className="row" onClick={() => open(() => v.id !== visit.id && openWaiting(v.id))}>
                    <b>{pageName(v)}</b>
                  </button>
                </li>
              ))}
            </ul>
          </section>
        )}
        <section aria-labelledby="samples">
          <h2 id="samples">See a finished visit</h2>
          <ul className="rows">
            {SAMPLES.map((s) => (
              <li key={s.id}>
                <button type="button" className="row" onClick={() => open(() => openSample(s.id))}>
                  <b>{s.title}</b>
                  <span>{s.about}</span>
                </button>
              </li>
            ))}
          </ul>
          <Link href="/samples" className="btn">
            Try the hard cases
          </Link>
        </section>
        <footer className="home-foot">
          <DemoNote />
          <Credit />
        </footer>
      </div>
    </div>
  );
}
