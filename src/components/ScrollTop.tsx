"use client";
export function ScrollTop() {
  return (
    <button
      type="button"
      className="btn ghost small-btn"
      style={{ marginLeft: "auto" }}
      onClick={() => window.scrollTo({ top: 0, behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" })}
    >
      Back to top
    </button>
  );
}
