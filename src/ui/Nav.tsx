"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { Logo } from "./Logo";
import { ThemeToggle } from "./ThemeToggle";

export const NAV_LINKS = [
  { href: "/report", label: "Report" },
  { href: "/cases", label: "Case files" },
  { href: "/graveyard", label: "Wallet check" },
  { href: "/docs", label: "API" },
  { href: "/method", label: "Method" },
  { href: "/validation", label: "Validation" },
];

export function Nav() {
  const path = usePathname() || "/";
  const [open, setOpen] = useState(false);
  const cur = (h: string) => (path === h || path.startsWith(h + "/") ? "page" : undefined);
  return (
    <header className="nav">
      <div className="wrap nav-row">
        <Link className="brand" href="/" aria-label="Morgue home"><Logo />Morgue</Link>
        <nav className="links" aria-label="Main">
          {NAV_LINKS.map((l) => <Link key={l.href} href={l.href} aria-current={cur(l.href)}>{l.label}</Link>)}
        </nav>
        <span className="sp" />
        <Link className="btn nav-cta" href="/graveyard">Check a wallet</Link>
        <ThemeToggle />
        <button className="icon-btn menu-btn" type="button" aria-expanded={open} aria-controls="mpanel" aria-label={open ? "Close menu" : "Open menu"} onClick={() => setOpen(!open)}>
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">{open ? <path d="M6 6l12 12M18 6L6 18" /> : <path d="M4 8h16M4 16h16" />}</svg>
        </button>
      </div>
      <div className={"mpanel" + (open ? " open" : "")} id="mpanel">
        {NAV_LINKS.map((l) => <Link key={l.href} href={l.href} aria-current={cur(l.href)} onClick={() => setOpen(false)}>{l.label}</Link>)}
      </div>
    </header>
  );
}
