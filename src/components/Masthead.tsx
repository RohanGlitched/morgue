"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";

const LINKS = [
  { href: "/", label: "Report" },
  { href: "/drawers", label: "Drawers" },
  { href: "/graveyard", label: "Your graveyard" },
  { href: "/register", label: "Register" },
  { href: "/docs", label: "Manual" },
  { href: "/pricing", label: "Pricing" },
];

export function Mark() {
  return (
    <svg viewBox="0 0 28 28" aria-hidden="true">
      <rect x="1.5" y="3.5" width="25" height="21" rx="2" fill="none" stroke="currentColor" strokeWidth="1.6" />
      <rect x="4.5" y="6.5" width="19" height="7" rx="1" fill="var(--manila)" stroke="currentColor" strokeWidth="1" />
      <path d="M10 19.5h8" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
    </svg>
  );
}

export function ThemeToggle() {
  const [theme, setTheme] = useState<"light" | "dark" | null>(null);
  useEffect(() => {
    const t = document.documentElement.getAttribute("data-theme") as "light" | "dark" | null;
    setTheme(t ?? (matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light"));
  }, []);
  const next = theme === "dark" ? "light" : "dark";
  return (
    <button
      type="button"
      className="icon-btn"
      aria-label={theme ? `Switch to ${next} room` : "Switch theme"}
      title={theme === "dark" ? "Examination room (light)" : "Cold room (dark)"}
      onClick={() => {
        document.documentElement.setAttribute("data-theme", next);
        try {
          localStorage.setItem("morgue-theme", next);
        } catch {}
        setTheme(next);
      }}
    >
      <svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true">
        <circle cx="10" cy="10" r="7.5" fill="none" stroke="currentColor" strokeWidth="1.6" />
        <path d="M10 2.5a7.5 7.5 0 0 1 0 15z" fill="currentColor" />
      </svg>
    </button>
  );
}

export function Masthead() {
  const path = usePathname();
  const [open, setOpen] = useState(false);
  useEffect(() => setOpen(false), [path]);
  return (
    <header className="masthead">
      <div className="wrap">
        <Link href="/" className="brand" aria-label="Morgue, home">
          <Mark />
          Morgue
        </Link>
        <button type="button" className="icon-btn menu-btn" aria-expanded={open} aria-controls="site-nav" onClick={() => setOpen(!open)}>
          <span className="visually-hidden">Menu</span>
          <svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true">
            <path d={open ? "M4 4l12 12M16 4L4 16" : "M3 6h14M3 10h14M3 14h14"} stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
          </svg>
        </button>
        <nav id="site-nav" className={`nav${open ? " open" : ""}`} aria-label="Main">
          {LINKS.map((l) => (
            <Link key={l.href} href={l.href} aria-current={(l.href === "/" ? path === "/" : path.startsWith(l.href)) ? "page" : undefined}>
              {l.label}
            </Link>
          ))}
        </nav>
        <ThemeToggle />
      </div>
    </header>
  );
}
