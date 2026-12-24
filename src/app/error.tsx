"use client";

import { setAsideAndReload } from "@/client/visit/store";
import "@/ui/pages.css";

/** Shown only if a page breaks while drawing. The words are already saved, so nobody should have to say them again. */
export default function Broken({ retry }: { error: unknown; retry: () => void }) {
  return (
    <div className="page">
      <main className="page-sheet">
        <h1>This page could not be drawn</h1>
        <p className="page-intro">
          What was said is saved on this device. Try again, or put this page to the side and carry on with a new one.
        </p>
        <div className="panel-acts" style={{ display: "flex", gap: "0.5rem", marginTop: "1.5rem" }}>
          <button type="button" className="btn btn-main" onClick={() => retry()}>
            Try again
          </button>
          <button type="button" className="btn" onClick={() => void setAsideAndReload()}>
            Start a new page
          </button>
        </div>
      </main>
    </div>
  );
}
