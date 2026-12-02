/**
 * Ticker and name text is chosen by whoever launched the token. Morgue prints it as data, but withholds
 * slurs: the matched part is reduced to its first letter and dots. The mint stays the identifier.
 */
const SLURS = /n+[i1!]+g+(?:[e3]+r+|[a@]+h?|u+h?)s?|f+[a@]+g+(?:[o0]+t+)?s?|k+[i1]+k+[e3]+s?|r+[e3]+t+[a@]+r+d+s?/gi;

export function withhold(s: string): string {
  return s.replace(SLURS, (m) => m[0] + "•".repeat(Math.max(2, m.length - 1)));
}

export const isWithheld = (s: string) => withhold(s) !== s;
