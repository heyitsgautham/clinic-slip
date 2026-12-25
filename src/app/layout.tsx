import type { Metadata, Viewport } from "next";
import { Anek_Devanagari, Anek_Latin, Anek_Tamil } from "next/font/google";
import { KeepOffline } from "@/ui/KeepOffline";
import "./globals.css";

// One family drawn for all three scripts, so a Hindi line sits level with an English one.
// next/font downloads it once at build time and serves it from this site.
const latin = Anek_Latin({ subsets: ["latin"], axes: ["wdth"], variable: "--face-latin" });
const devanagari = Anek_Devanagari({ subsets: ["devanagari"], axes: ["wdth"], variable: "--face-deva" });
const tamil = Anek_Tamil({ subsets: ["tamil"], axes: ["wdth"], variable: "--face-tamil" });

export const metadata: Metadata = {
  title: { default: "Clinic Slip, a prescription that writes itself", template: "%s, Clinic Slip" },
  description: "Talk to the patient. The prescription fills in while you speak, and every line shows the words behind it.",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#2f3e39",
  interactiveWidget: "resizes-content",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${latin.variable} ${devanagari.variable} ${tamil.variable}`} suppressHydrationWarning>
      <body>
        {children}
        <KeepOffline />
      </body>
    </html>
  );
}
