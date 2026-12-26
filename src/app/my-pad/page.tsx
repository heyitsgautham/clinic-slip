import type { Metadata } from "next";
import { MyPad } from "@/ui/MyPad";
import { Shell } from "@/ui/Shell";
import "@/ui/pad.css";
import "@/ui/print/print.css";
import "@/ui/pages.css";

export const metadata: Metadata = { title: "My pad" };

export default function Page() {
  return (
    <Shell
      here="my-pad"
      className="page-split"
      title="My pad"
      intro="Change it on the left and see your slip on the right. All of it stays in this browser."
    >
      <MyPad />
    </Shell>
  );
}
