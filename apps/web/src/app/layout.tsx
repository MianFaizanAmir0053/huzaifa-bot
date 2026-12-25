import type { Metadata, Viewport } from "next";
import { Archivo } from "next/font/google";
import "./globals.css";

// One family in two widths (globals.css): wide for names and titles, narrow for sizes, prices and figures.
const archivo = Archivo({ subsets: ["latin"], axes: ["wdth"], variable: "--font-archivo", display: "swap" });

export const metadata: Metadata = {
  title: "Huzaifa Collection",
  description: "The catalog and its WhatsApp assistant",
};

export const viewport: Viewport = { themeColor: "#000000", colorScheme: "dark" };

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    // The attribute has Next.js open another page at its top at once; only links within a page scroll smoothly.
    <html lang="en" className={`dark ${archivo.variable}`} data-scroll-behavior="smooth">
      <body>{children}</body>
    </html>
  );
}
