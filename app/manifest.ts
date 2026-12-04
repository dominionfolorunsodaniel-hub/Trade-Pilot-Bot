import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return { name: "Trade Pilot Bot", short_name: "TradePilot", start_url: "/dashboard", display: "standalone", background_color: "#080d17", theme_color: "#080d17",
    icons: [{ src: "/icon.svg", sizes: "any", type: "image/svg+xml", purpose: "any" }] };
}
