import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Clinic Slip",
    short_name: "Clinic Slip",
    description: "A prescription that writes itself. Demo, invented patients only.",
    start_url: "/",
    display: "standalone",
    background_color: "#42554f",
    theme_color: "#2f3e39",
    icons: [{ src: "/icon.svg", sizes: "any", type: "image/svg+xml" }],
  };
}
