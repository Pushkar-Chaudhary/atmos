"use client";
import { Search as SearchIcon } from "lucide-react";
import { useAtmos, type Theme } from "@/store/atmos";

const NAV = [["#hours", "Hours"], ["#week", "Week"], ["#air", "Air"], ["#map", "Map"], ["#warnings", "Warnings"]] as const;
const NEXT: Record<Theme, Theme> = { auto: "paper", paper: "ink", ink: "auto" };
const NAME: Record<Theme, string> = { auto: "Follow the sun", paper: "Paper", ink: "Ink" };

export function Header() {
  const { units, setUnits, theme, setTheme, setSearch } = useAtmos();
  return (
    <header className="top">
      <a className="mark" href="#top" aria-label="ATMOS, back to top">
        <svg viewBox="0 0 20 20" width="18" height="18" aria-hidden="true">
          <path d="M4 14a6 6 0 0 1 12 0" fill="currentColor" /><path d="M0 14.5h20" stroke="currentColor" />
        </svg>
        Atmos
      </a>
      <nav aria-label="Sections">
        {NAV.map(([href, label]) => <a key={href} href={href}>{label}</a>)}
      </nav>
      <div className="top-tools">
        <button className="tool" onClick={() => setTheme(NEXT[theme])} aria-label={`Appearance: ${NAME[theme]}. Change to ${NAME[NEXT[theme]]}.`}>{NAME[theme]}</button>
        <button className="tool" onClick={() => setUnits(units === "metric" ? "imperial" : "metric")} aria-label={`Units: ${units}. Switch units.`}>
          {units === "metric" ? "°C" : "°F"}
        </button>
        <button className="tool tool-search" onClick={() => setSearch(true)} aria-label="Search for a place" aria-keyshortcuts="/ Control+K">
          <SearchIcon size={17} strokeWidth={1.6} aria-hidden="true" /><span>Find a place</span>
        </button>
      </div>
    </header>
  );
}
