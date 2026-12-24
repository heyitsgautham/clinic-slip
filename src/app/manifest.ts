import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Parcha",
    short_name: "Parcha",
    description: "A prescription that writes itself. Demo, invented patients only.",
    start_url: "/",
    display: "standalone",
    background_color: "#42554f",
    theme_color: "#2f3e39",
    icons: [{ src: "/icon.svg", sizes: "any", type: "image/svg+xml" }],
  };
}
