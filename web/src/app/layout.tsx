import "@mantine/core/styles.css";
import "@mantine/notifications/styles.css";
import "./globals.css";
import type { Metadata } from "next";
import { ColorSchemeScript } from "@mantine/core";
import type { ReactNode } from "react";
import { Providers } from "./providers";

export const metadata: Metadata = {
  title: "Napoleonic — Austerlitz (1805)",
  description:
    "Historical Napoleonic hex-and-counter wargame engine, playable UI, and RSI evolution platform.",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <ColorSchemeScript defaultColorScheme="light" />
      </head>
      <body>
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
