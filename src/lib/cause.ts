import { CAUSES, type VerdictCode } from "@/core/causes";
import type { IndexEntry } from "@/core/types";

/** CSS colour for a cause. Mapped to the design system's tokens in flows.css (--c-*). */
export const causeColor = (code: string) => `var(--c-${code === "W1" || code === "W2" ? "W" : code})`;

export function causeLabel(e: Pick<IndexEntry, "code" | "status" | "pending">): string {
  if (e.pending) return "Held for examination";
  if (e.status === "undetermined") return "Undetermined";
  const base = CAUSES[e.code as VerdictCode].short;
  return e.status === "possible" ? `Possibly ${base.charAt(0).toLowerCase()}${base.slice(1)}` : base;
}
