import type { Metadata, Viewport } from "next";
import { Mona_Sans } from "next/font/google";
import "@/styles/tokens.css";
import "@/styles/base.css";
import "@/styles/shell.css";
import "@/styles/cover.css";
import "@/styles/sections.css";
import "@/styles/map.css";

const mona = Mona_Sans({ subsets: ["latin", "latin-ext"], axes: ["wdth"], variable: "--font-mona", display: "swap" });

export const metadata: Metadata = {
  title: "ATMOS, an instrument for reading the sky",
  description: "Live conditions, a 24-hour timeline, a vertical section of the atmosphere, radar and official warnings for any place on Earth.",
};
export const viewport: Viewport = {
  viewportFit: "cover",
  themeColor: [{ media: "(prefers-color-scheme: light)", color: "#F4F3EF" }, { media: "(prefers-color-scheme: dark)", color: "#151515" }],
};

// Restore the last resolved theme before first paint so a night-time visit never flashes white.
const restore = `try{var t=localStorage.getItem("atmos:tone");if(t)document.documentElement.dataset.theme=t}catch(e){}`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={mona.variable} suppressHydrationWarning>
      <head><script dangerouslySetInnerHTML={{ __html: restore }} /></head>
      <body>{children}</body>
    </html>
  );
}
