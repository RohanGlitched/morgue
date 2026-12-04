"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Logo } from "./Logo";
import { ThemeToggle } from "./ThemeToggle";

export const NAV_LINKS = [
  { href: "/report", label: "Report" },
  { href: "/cases", label: "Case files" },
  { href: "/wallet", label: "Wallet check" },
  { href: "/api", label: "API" },
  { href: "/method", label: "Method" },
  { href: "/validation", label: "Validation" },
];

export function Nav() {
  const path = usePathname() || "/";
  const [open, setOpen] = useState(false);
  const btn = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  useEffect(() => setOpen(false), [path]);
  // Escape closes the menu and returns focus to its button; Tab cycles inside the open menu
  useEffect(() => {
    if (!open) return;
    const items = () => [btn.current, ...Array.from(panel.current?.querySelectorAll<HTMLElement>("a[href]") ?? [])].filter(Boolean) as HTMLElement[];
    panel.current?.querySelector<HTMLElement>("a[href]")?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") { setOpen(false); btn.current?.focus(); return; }
      if (e.key !== "Tab") return;
      const list = items(); if (!list.length) return;
      const i = list.indexOf(document.activeElement as HTMLElement);
      if (e.shiftKey && (i <= 0)) { e.preventDefault(); list[list.length - 1].focus(); }
      else if (!e.shiftKey && (i === list.length - 1 || i === -1)) { e.preventDefault(); list[0].focus(); }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open]);
  const cur = (h: string) => (path === h || path.startsWith(h + "/") ? "page" : undefined);
  return (
    <header className="nav">
      <div className="wrap nav-row">
        <Link className="brand" href="/" aria-label="Morgue home"><Logo />Morgue</Link>
        <nav className="links" aria-label="Main">
          {NAV_LINKS.map((l) => <Link key={l.href} href={l.href} aria-current={cur(l.href)}>{l.label}</Link>)}
        </nav>
        <span className="sp" />
        <Link className="btn nav-cta" href="/wallet">Check a wallet</Link>
        <ThemeToggle />
        <button ref={btn} className="icon-btn menu-btn" type="button" aria-expanded={open} aria-controls="mpanel" aria-label={open ? "Close menu" : "Open menu"} onClick={() => setOpen(!open)}>
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">{open ? <path d="M6 6l12 12M18 6L6 18" /> : <path d="M4 8h16M4 16h16" />}</svg>
        </button>
      </div>
      <div ref={panel} className={"mpanel" + (open ? " open" : "")} id="mpanel">
        {NAV_LINKS.map((l) => <Link key={l.href} href={l.href} aria-current={cur(l.href)} onClick={() => setOpen(false)}>{l.label}</Link>)}
      </div>
    </header>
  );
}
