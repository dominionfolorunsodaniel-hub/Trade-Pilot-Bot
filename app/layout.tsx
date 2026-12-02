import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Trade Pilot Bot",
  description: "AI-powered market education, chart analysis, and paper-trading tools."
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
