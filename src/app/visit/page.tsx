import type { Metadata } from "next";
import { PadScreen } from "@/ui/PadScreen";
import "@/ui/pad.css";
import "@/ui/print/print.css";

export const metadata: Metadata = { title: "Visit" };

// Runs before the first paint. The key is the one src/client/visit/store.ts sets.
const RETURNING = `try{localStorage.getItem("parcha-returning")&&(document.documentElement.dataset.returning="")}catch{}`;

export default function Page() {
  return (
    <>
      <script dangerouslySetInnerHTML={{ __html: RETURNING }} />
      <PadScreen />
    </>
  );
}
