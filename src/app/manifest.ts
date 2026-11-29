import type { MetadataRoute } from "next";

import { productConfig } from "@/config/product";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: productConfig.name,
    short_name: productConfig.name,
    description: productConfig.tagline,
    start_url: "/",
    display: "standalone",
    background_color: productConfig.backgroundColor,
    theme_color: productConfig.themeColor,
    orientation: "portrait-primary",
    lang: "en-IN",
    icons: [
      {
        src: "/icons/icon-192.svg",
        sizes: "192x192",
        type: "image/svg+xml",
        purpose: "any",
      },
      {
        src: "/icons/icon-512.svg",
        sizes: "512x512",
        type: "image/svg+xml",
        purpose: "any",
      },
      {
        src: "/icons/icon-512.svg",
        sizes: "512x512",
        type: "image/svg+xml",
        purpose: "maskable",
      },
    ],
  };
}
