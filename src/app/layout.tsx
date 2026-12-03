import type { Metadata, Viewport } from "next";
import { Bricolage_Grotesque, Schibsted_Grotesk } from "next/font/google";
import "./tokens.css";
import "@/ui/ui.css";
import { Nav, Footer } from "@/ui";
import { getReport } from "@/server/data";
import { d } from "@/ui/fmt";

const display = Bricolage_Grotesque({ subsets: ["latin"], variable: "--font-display", display: "swap", axes: ["opsz"] });
const text = Schibsted_Grotesk({ subsets: ["latin"], variable: "--font-text", display: "swap" });

const SITE = process.env.MORGUE_SITE_URL || "http://localhost:3102";
export const metadata: Metadata = {
  metadataBase: new URL(SITE),
  title: { default: "Morgue: how Solana tokens die", template: "%s · Morgue" },
  description: "For every notable dead Solana token, Morgue records how it died, when, and which wallets took the profit. Built on Coingecko's onchain data.",
  openGraph: { siteName: "Morgue", type: "website" },
};
export const viewport: Viewport = { themeColor: [{ media: "(prefers-color-scheme: light)", color: "#f5f8fb" }, { media: "(prefers-color-scheme: dark)", color: "#0d1520" }] };
const themeScript = `try{var t=localStorage.getItem("morgue-theme");if(t==="light"||t==="dark")document.documentElement.setAttribute("data-theme",t)}catch(e){}`;

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const r = await getReport();
  const snap = r ? `${r.preliminary ? "Preliminary cohort" : "Cohort"}: ${r.n.admitted} tokens, rules v${r.rules}, snapshot ${d(r.snapshotAt)}.` : undefined;
  return (
    <html lang="en" className={`${display.variable} ${text.variable}`} suppressHydrationWarning>
      <head><script dangerouslySetInnerHTML={{ __html: themeScript }} /></head>
      <body>
        <a className="skip" href="#main">Skip to content</a>
        <Nav />
        <main id="main">{children}</main>
        <Footer snapshot={snap} />
      </body>
    </html>
  );
}
