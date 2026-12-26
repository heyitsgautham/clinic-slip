import type { Metadata } from "next";
import { NewSlip } from "@/ui/NewSlip";
import { Shell } from "@/ui/Shell";
import "@/ui/pad.css";
import "@/ui/pages.css";

export const metadata: Metadata = { title: "New slip" };

export default function Page() {
  return (
    <Shell here="new" title="New slip" intro="Choose how the words get in. You can use the other ways too once the slip is open.">
      <NewSlip />
    </Shell>
  );
}
