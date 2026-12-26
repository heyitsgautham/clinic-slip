import type { Metadata } from "next";
import { Samples } from "@/ui/Samples";
import { Shell } from "@/ui/Shell";
import "@/ui/pad.css";
import "@/ui/pages.css";

export const metadata: Metadata = { title: "Samples" };

export default function Page() {
  return (
    <Shell here="samples" title="Samples" intro="Every person here is invented. Open one, change it, and print it.">
      <Samples />
    </Shell>
  );
}
