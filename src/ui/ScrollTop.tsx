"use client";
export function ScrollTop() {
  return (
    <button type="button" className="btn ghost small-btn" onClick={() => window.scrollTo({ top: 0, behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" })}>
      Back to top <span aria-hidden="true">&uarr;</span>
    </button>
  );
}
