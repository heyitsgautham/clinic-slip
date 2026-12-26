import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Clinic Slip",
    short_name: "Clinic Slip",
    description: "A prescription that writes itself. Demo, invented patients only.",
    start_url: "/",
    display: "standalone",
    background_color: "#e9edf5",
    theme_color: "#1d3f91",
    icons: [{ src: "/icon.svg", sizes: "any", type: "image/svg+xml" }],
  };
}
