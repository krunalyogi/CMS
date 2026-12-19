import type { MetadataRoute } from "next";
import { site } from "@/config";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: `${site.product} - ${site.college}`,
    short_name: site.product,
    description: site.tagline,
    start_url: "/",
    scope: "/",
    display: "standalone",
    orientation: "portrait",
    background_color: "#6558ee",
    theme_color: "#6558ee",
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
