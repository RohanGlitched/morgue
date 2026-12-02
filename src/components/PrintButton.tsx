"use client";
export function PrintButton() {
  return (
    <button type="button" className="btn small-btn" onClick={() => window.print()}>
      Print certificate
    </button>
  );
}
