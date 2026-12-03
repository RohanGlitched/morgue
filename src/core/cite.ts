/** Citation strings for a case file (plain text, Markdown, BibTeX). Pure. */
import { CAUSES, RULES_VERSION, type VerdictCode } from "./causes";
import type { Citation } from "./types";

const SITE = "https://morgue-pi.vercel.app";
const day = (t: number) => new Date(t * 1000).toISOString().slice(0, 10);

export function caseCitation(c: { caseNo: string; mint: string; symbol: string; diedAt: number; code: VerdictCode; status: string; hash: string; retrievedAt: number }): Citation {
  const url = `${SITE}/case/${c.mint}`;
  const cause = c.status === "undetermined" ? "Undetermined" : CAUSES[c.code].short;
  const text = `Morgue (2026). Case ${c.caseNo}: ${c.symbol}, ${cause} (${c.status}), died ${day(c.diedAt)}. Rules v${RULES_VERSION}, certificate hash ${c.hash.slice(0, 16)}. Data provided by Coingecko. ${url}`;
  const markdown = `[Morgue case ${c.caseNo}: ${c.symbol}](${url}): ${cause} (${c.status}), died ${day(c.diedAt)}; rules v${RULES_VERSION}; certificate hash \`${c.hash.slice(0, 16)}\`. Data provided by [Coingecko](https://www.coingecko.com/en/api).`;
  const key = `morgue${c.caseNo.replace(/\D/g, "")}`;
  const bibtex = `@misc{${key},
  title = {Morgue case ${c.caseNo}: ${c.symbol.replace(/[{}]/g, "")}},
  author = {{Morgue}},
  year = {2026},
  howpublished = {\\url{${url}}},
  note = {${cause} (${c.status}); died ${day(c.diedAt)}; rules v${RULES_VERSION}; certificate hash ${c.hash.slice(0, 16)}; retrieved ${day(c.retrievedAt)}. Data provided by Coingecko}
}`;
  return { text, markdown, bibtex };
}
