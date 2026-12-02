import type { Metadata, Viewport } from "next";
import { Courier_Prime, Public_Sans } from "next/font/google";
import "./globals.css";
import { Masthead } from "@/components/Masthead";
import { Footer } from "@/components/Footer";

const sans = Public_Sans({ subsets: ["latin"], variable: "--font-public-sans", display: "swap" });
const typed = Courier_Prime({ subsets: ["latin"], weight: ["400", "700"], variable: "--font-courier-prime", display: "swap" });

const SITE = process.env.MORGUE_SITE_URL || "http://localhost:3102";

export const metadata: Metadata = {
  metadataBase: new URL(SITE),
  title: { default: "Morgue: causes of death on Solana", template: "%s · Morgue" },
  description:
    "The Solana coroner's office. How notable Solana tokens died, what most probably caused it, when, and which wallets realized the profit. Death certificates, a public register and a graveyard for your own wallet.",
  openGraph: { siteName: "Morgue", type: "website" },
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#E2E8E4" },
    { media: "(prefers-color-scheme: dark)", color: "#243034" },
  ],
};

const themeScript = `try{var t=localStorage.getItem("morgue-theme");if(t==="light"||t==="dark")document.documentElement.setAttribute("data-theme",t)}catch(e){}`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${sans.variable} ${typed.variable}`} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body>
        <a className="skip" href="#main">
          Skip to content
        </a>
        <Masthead />
        <main id="main">{children}</main>
        <Footer />
      </body>
    </html>
  );
}
