"use client";

import { useEffect, useRef } from "react";
import type { Pad, PatientLang } from "@/domain/types";
import type { Settings } from "@/client/visit/settings";
import { saveSettings, setPatient } from "@/client/visit/store";
import type { Visit } from "@/client/visit/visit";
import { isInApp } from "@/client/visit/mic";
import { toLookAt } from "./doubt";
import { useClosesOnLeave } from "./bits";
import { plural } from "./format";
import { Back, Printer, Tick } from "./icons";
import { PrintPages } from "./print/PrintPages";

/** The page as it will leave the room. It is always laid out, so the browser's own print command works too. */
export function Handover({
  visit,
  pad,
  settings,
  open,
  blocked,
  unread,
  asks,
  onClose,
  onPrinted,
  onFinish,
}: {
  visit: Visit;
  pad: Pad;
  settings: Settings;
  open: boolean;
  /** How many stops are open. Nothing prints while there are any. */
  blocked: number;
  /** Some words have not been read yet, so the sheet may be missing a line. */
  unread: boolean;
  /** Questions still open. They don't stop a print, but the paper says so. */
  asks: number;
  onClose: () => void;
  /** The sheet went to the printer, from here or from the browser's own menu. */
  onPrinted: () => void;
  onFinish: () => void;
}) {
  const box = useRef<HTMLDialogElement>(null);
  const printed = Boolean(visit.printedAt);
  const look = toLookAt(pad);
  useClosesOnLeave(box);

  useEffect(() => {
    const dialog = box.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  useEffect(() => {
    const after = () => !blocked && onPrinted();
    window.addEventListener("afterprint", after);
    return () => window.removeEventListener("afterprint", after);
  }, [blocked, onPrinted]);

  const pages = blocked ? (
    <p className="print-blocked">
      Nothing was printed.{" "}
      {blocked === 1 ? "One thing on this prescription still needs" : `${blocked} things on this prescription still need`} the doctor’s
      answer.
    </p>
  ) : (
    <PrintPages visit={visit} pad={pad} settings={settings} />
  );

  const print = () => {
    // Some browsers never say when printing ended, so asking for it counts.
    onPrinted();
    window.print();
  };

  const noPrint = open && isInApp(navigator.userAgent);
  const warnings = [
    unread && "Some words have not been read yet, so this sheet may be missing something. Check it against what was said.",
    asks > 0 && `${plural(asks, "question")} still open. The paper marks ${asks === 1 ? "it" : "them"} for the chemist to confirm.`,
    look > 0 && `“Heard, not used” still has ${plural(look, "thing")} to look at. Both halves say the doctor has something to confirm.`,
  ].filter(Boolean);

  return (
    <>
      <dialog
        ref={box}
        className="handover"
        aria-label="Print"
        onCancel={(e) => {
          e.preventDefault();
          onClose();
        }}
      >
        {open && (
          <>
            <div className="hand-tools">
              <button type="button" className="desk-btn" onClick={onClose}>
                <Back /> <span>Back</span>
              </button>
              <Pick<PatientLang>
                label="Patient reads"
                value={visit.patient.lang}
                options={[
                  { value: "hi", label: "हिन्दी", lang: "hi" },
                  { value: "ta", label: "தமிழ்", lang: "ta" },
                  { value: "en", label: "English" },
                ]}
                onPick={(lang) => setPatient({ ...visit.patient, lang })}
              />
              <Pick
                label="Paper"
                value={settings.paper}
                options={[
                  { value: "A5", label: "A5" },
                  { value: "A4", label: "A4" },
                ]}
                onPick={(paper) => saveSettings({ ...settings, paper })}
              />
              <Pick
                label="Letterhead"
                value={settings.stock}
                options={[
                  { value: "plain", label: "Print it" },
                  { value: "preprinted", label: "Already on the paper" },
                ]}
                onPick={(stock) => saveSettings({ ...settings, stock })}
              />
              {settings.stock === "preprinted" && (
                <label className="hand-margin">
                  <span>Top margin, mm</span>
                  <input
                    type="number"
                    className="field"
                    min={0}
                    max={120}
                    step={5}
                    value={settings.topMarginMm}
                    onChange={(e) => {
                      const mm = Number(e.target.value);
                      if (mm >= 0 && mm <= 120) saveSettings({ ...settings, topMarginMm: mm });
                    }}
                  />
                </label>
              )}
            </div>
            <Fitted paper={settings.paper}>{pages}</Fitted>
            <div className="hand-foot">
              <p role="status" className={warnings.length ? "hand-warn" : undefined}>
                {warnings.length
                  ? warnings.join(" ")
                  : noPrint
                    ? "This app’s browser can’t print. Open the link in Chrome or Safari to print or save a PDF."
                    : printed
                      ? "Printed? Finish the visit to delete its sound."
                      : "This is the paper as it will come out."}
              </p>
              <button type="button" className={`btn ${printed ? "" : "btn-main"}`} onClick={print} disabled={blocked > 0} autoFocus>
                <Printer /> Print
              </button>
              <button type="button" className={`btn ${printed ? "btn-main" : ""}`} onClick={onFinish} disabled={blocked > 0}>
                <Tick />
                <span>
                  Finish<span className="wide-only">, next patient</span>
                </span>
              </button>
            </div>
          </>
        )}
      </dialog>
      {!open && <div className="print-only">{pages}</div>}
    </>
  );
}

const SHEET_PX = { A5: (148 / 25.4) * 96, A4: (210 / 25.4) * 96 };
const LARGEST = 1.2;

/** Shows whole sheets at whatever size fits, without changing what prints. */
export function Fitted({ paper, children }: { paper: Settings["paper"]; children: React.ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const watch = new ResizeObserver(() => {
      const style = getComputedStyle(el);
      const room = el.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
      el.style.setProperty("--fit", String(Math.min(LARGEST, room / SHEET_PX[paper])));
    });
    watch.observe(el);
    return () => watch.disconnect();
  }, [paper]);
  return (
    <div className="hand-view" ref={box} tabIndex={0} role="region" aria-label="The printed sheets">
      {children}
    </div>
  );
}

function Pick<T extends string>({
  label,
  value,
  options,
  onPick,
}: {
  label: string;
  value: T;
  options: { value: T; label: string; lang?: string }[];
  onPick: (value: T) => void;
}) {
  return (
    <fieldset className="pick-desk">
      <legend>{label}</legend>
      <div>
        {options.map((o) => (
          <label key={o.value}>
            <input type="radio" name={label} checked={o.value === value} onChange={() => onPick(o.value)} />
            <span lang={o.lang}>{o.label}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}
