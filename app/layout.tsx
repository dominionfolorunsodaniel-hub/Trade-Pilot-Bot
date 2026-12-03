import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "Trade Pilot Bot", template: "%s · Trade Pilot Bot" },
  description: "Rules-based market analysis and strategy scanning from real market data. No guaranteed results; not financial advice."
};

export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: "#080d17" };

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
