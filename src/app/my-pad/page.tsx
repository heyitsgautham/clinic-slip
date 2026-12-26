import type { Metadata } from "next";
import { MyPad } from "@/ui/MyPad";
import { Shell } from "@/ui/Shell";
import "@/ui/pad.css";
import "@/ui/pages.css";

export const metadata: Metadata = { title: "My pad" };

export default function Page() {
  return (
    <Shell
      here="my-pad"
      title="My pad"
      intro="Your letterhead, your paper and your usual words. All of it stays in this browser, and nothing here is needed to start."
    >
      <MyPad />
    </Shell>
  );
}
