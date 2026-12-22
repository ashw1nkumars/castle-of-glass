// Screenshots of the built app for visual review: node scripts/shots.mjs [outDir]
import { mkdirSync } from "node:fs";
import { chromium } from "playwright";

const out = process.argv[2] ?? "shots";
const url = process.env.APP_URL ?? "http://localhost:4173/";
mkdirSync(out, { recursive: true });

const browser = await chromium.launch({ args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] });
const page = await browser.newPage({ viewport: { width: 1440, height: 860 } });
page.on("console", (m) => m.type() === "error" && console.log("console error:", m.text()));
page.on("pageerror", (e) => console.log("page error:", e.message));
await page.goto(url);
await page.waitForTimeout(4000);
await page.screenshot({ path: `${out}/start.png` });
await page.mouse.move(598, 585); // hover e2: attention from that square
await page.waitForTimeout(800);
await page.screenshot({ path: `${out}/overlays.png` });
await page.mouse.click(598, 585); // select the e2 pawn
await page.waitForTimeout(500);
await page.screenshot({ path: `${out}/selected.png` });
await page.mouse.click(592, 430); // move it to e4
await page.waitForTimeout(6000);
await page.screenshot({ path: `${out}/after.png` });
await browser.close();
