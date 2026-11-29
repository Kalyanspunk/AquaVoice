import type { Metadata, Viewport } from "next";

import { productConfig } from "@/config/product";
import { DocumentLanguage } from "@/lib/farm/store";

import "./globals.css";

export const metadata: Metadata = {
  title: {
    default: `${productConfig.name} — ${productConfig.tagline}`,
    template: `%s | ${productConfig.name}`,
  },
  description: productConfig.description,
  applicationName: productConfig.name,
  manifest: "/manifest.webmanifest",
  icons: {
    icon: [
      { url: "/icons/icon-192.svg", type: "image/svg+xml", sizes: "192x192" },
      { url: "/icons/icon-512.svg", type: "image/svg+xml", sizes: "512x512" },
    ],
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: productConfig.themeColor,
  colorScheme: "light",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" data-scroll-behavior="smooth">
      <body><DocumentLanguage />{children}</body>
    </html>
  );
}
