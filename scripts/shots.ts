/**
 * Screenshots of key screens at 1440 and 390, light and dark, into shots/ (gitignored).
 * Usage: tsx scripts/shots.ts [baseUrl] [path1,path2,...] [--open-drawer]
 * Also reports horizontal overflow (scrollWidth > innerWidth) per page.
 */
import { chromium } from "playwright";
import { mkdirSync } from "node:fs";
import path from "node:path";

const base = process.argv[2] || "http://localhost:3102";
const paths = (process.argv[3] || "home").split(",").map((p) => (p === "home" ? "/" : "/" + p.replace(/^\//, "")));
const extra = process.argv.slice(4);
const out = path.join(__dirname, "..", "shots");
mkdirSync(out, { recursive: true });

(async () => {
  const browser = await chromium.launch();
  for (const scheme of ["light", "dark"] as const) {
    for (const w of [1440, 390]) {
      const ctx = await browser.newContext({ viewport: { width: w, height: w > 500 ? 900 : 844 }, colorScheme: scheme, deviceScaleFactor: 1 });
      const page = await ctx.newPage();
      const errors: string[] = [];
      page.on("pageerror", (e) => errors.push(String(e)));
      page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
      for (const p of paths) {
        await page.goto(base + p, { waitUntil: "networkidle", timeout: 120000 });
        await page.waitForTimeout(400);
        const name = (p === "/" ? "home" : p.replace(/^\//, "").replace(/[/?=&]/g, "_")).slice(0, 60);
        const sw = await page.evaluate(() => [document.documentElement.scrollWidth, window.innerWidth]);
        await page.screenshot({ path: path.join(out, `${name}-${w}-${scheme}.png`), fullPage: !extra.includes("--viewport") });
        if (extra.includes("--open-drawer")) {
          const d = page.locator("button.drawer").first();
          if (await d.count()) {
            await d.click();
            await page.waitForTimeout(700);
            await page.screenshot({ path: path.join(out, `${name}-${w}-${scheme}-drawer.png`), fullPage: false });
            await page.keyboard.press("Escape");
            await page.waitForTimeout(300);
          }
        }
        console.log(`${name} ${w} ${scheme} scrollWidth=${sw[0]} innerWidth=${sw[1]}${sw[0] > sw[1] ? "  OVERFLOW" : ""}`);
      }
      if (errors.length) console.log("  console errors:", errors.slice(0, 5));
      await ctx.close();
    }
  }
  await browser.close();
})();
