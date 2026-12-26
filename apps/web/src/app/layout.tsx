import type { Metadata, Viewport } from "next";
import { Archivo } from "next/font/google";
import { ThemeKeeper } from "@/components/theme-switch";
import { THEME_SCRIPT } from "@/lib/theme";
import "./globals.css";

// One family in two widths (globals.css): wide for names and titles, narrow for sizes, prices and figures.
const archivo = Archivo({ subsets: ["latin"], axes: ["wdth"], variable: "--font-archivo", display: "swap" });

export const metadata: Metadata = {
  title: "Huzaifa Collection",
  description: "The catalog and its WhatsApp assistant",
};

export const viewport: Viewport = { colorScheme: "dark light" };

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    // The attribute has Next.js open another page at its top at once; only links within a page scroll smoothly.
    <html lang="en" className={`dark ${archivo.variable}`} data-scroll-behavior="smooth" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
      </head>
      <body>
        <ThemeKeeper />
        {children}
      </body>
    </html>
  );
}
