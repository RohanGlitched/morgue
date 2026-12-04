import { CAUSES, MECHANISMS } from "@/core/causes";
import type { CaseFile } from "@/core/types";
import { dateTime } from "@/lib/format";

export const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL || "https://morgue-pi.vercel.app";

export function causeSentence(c: Pick<CaseFile, "verdict" | "pending">): string {
  if (c.pending) return "Held for examination";
  const v = c.verdict;
  if (v.status === "undetermined") return "Undetermined";
  const p = v.top ? v.posterior[v.top] ?? 0 : 0;
  const name = v.top ? CAUSES[v.top].name : "Undetermined";
  return `${v.status === "possible" ? "Possible" : "Probable"} cause: ${name} (rule score ${p.toFixed(2)}, uncalibrated)`;
}

export interface Citation {
  text: string;
  markdown: string;
  bibtex: string;
}

export function buildCitation(c: CaseFile, accessed = new Date()): Citation {
  const url = `${SITE_URL}/case/${c.mint}`;
  const day = accessed.toISOString().slice(0, 10);
  const year = new Date(c.diedAt * 1000).getUTCFullYear();
  const rules = (c as any).rules ?? "1.0";
  const body = `${causeSentence(c)}. Died ${dateTime(c.diedAt)}, ${MECHANISMS[c.mechanism].name.toLowerCase()}. Rules v${rules}. Data provided by Coingecko.`;
  const text = `Morgue (${year}). Case ${c.caseNo}: $${c.symbol} (${c.mint}). ${body} ${url} (accessed ${day}). Record hash sha256:${c.hash.slice(0, 16)}.`;
  const markdown = `[Morgue, case ${c.caseNo}: $${c.symbol}](${url}). ${body} Mint \`${c.mint}\`. Accessed ${day}. Record hash \`sha256:${c.hash.slice(0, 16)}\`.`;
  const key = `morgue${c.caseNo.replace(/\D/g, "")}`;
  const BS = String.fromCharCode(92);
  const esc = (s: string) => s.replace(/[{}&%$#_^~]/g, (m) => BS + m);
  const bibtex = `@misc{${key},
  title        = {Case ${c.caseNo}: ${BS}$${esc(c.symbol)}},
  author       = {{Morgue}},
  year         = {${year}},
  howpublished = {${BS}url{${url}}},
  note         = {${esc(body)} Mint ${c.mint}. Record hash sha256:${c.hash.slice(0, 16)}. Accessed ${day}.}
}`;
  return { text, markdown, bibtex };
}
