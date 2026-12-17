/**
 * npx tsx scripts/screenshots.ts [baseUrl]
 *
 * Saves the README / PDF screenshots to docs/screenshots/. Run it against a
 * production build with the live key (`npm run build && npx next start`), or
 * against the live site. Uses the Bakery sample and its sample reply and later
 * message, so the pictures match what a judge can reproduce in a few clicks.
 */
import { mkdirSync } from "node:fs";
import path from "node:path";
import { chromium, type Page } from "@playwright/test";

const base = process.argv[2] ?? "http://localhost:3000";
const out = path.resolve(import.meta.dirname, "../docs/screenshots");
mkdirSync(out, { recursive: true });

async function analyseBakery(page: Page, inputShot?: string) {
  await page.goto(base);
  await page.getByRole("button", { name: /^Bakery/ }).click();
  if (inputShot) await page.screenshot({ path: path.join(out, inputShot) });
  await page.getByRole("button", { name: "Analyse request" }).click();
  await page.getByRole("heading", { name: /^Review:/ }).waitFor({ timeout: 40_000 });
}

async function main() {
  const browser = await chromium.launch({ channel: process.env.PW_CHANNEL || undefined });

  // Desktop: input, review, reply diff, scope check.
  const desk = await browser.newPage({ viewport: { width: 1280, height: 900 }, reducedMotion: "reduce" });
  await analyseBakery(desk, "1-input.png");
  await desk.getByRole("heading", { name: /^Review:/ }).scrollIntoViewIfNeeded();
  await desk.screenshot({ path: path.join(out, "2-review.png") });

  await desk.getByRole("button", { name: "Paste client reply" }).click();
  await desk.getByRole("button", { name: "Use the sample client reply" }).click();
  await desk.getByRole("button", { name: "Update the brief" }).click();
  const changes = desk.getByRole("heading", { name: /^What changed in v2/ });
  await changes.waitFor({ timeout: 40_000 });
  await changes.scrollIntoViewIfNeeded();
  await desk.screenshot({ path: path.join(out, "3-reply-diff.png") });

  await desk.getByRole("button", { name: "Lock as agreed" }).click();
  await desk.getByRole("button", { name: "Use a sample client message" }).click();
  await desk.getByRole("button", { name: "Check against the brief" }).click();
  const result = desk.locator("#scope-result-heading");
  await result.waitFor({ timeout: 40_000 });
  await desk.setViewportSize({ width: 1280, height: 1500 });
  await result.evaluate((el) => el.scrollIntoView({ block: "start" }));
  await desk.screenshot({ path: path.join(out, "4-scope-check.png") });

  // Phone: the review.
  const phone = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, reducedMotion: "reduce" });
  await analyseBakery(phone);
  await phone.getByRole("heading", { name: /^Review:/ }).scrollIntoViewIfNeeded();
  await phone.screenshot({ path: path.join(out, "5-phone-review.png") });

  await browser.close();
  console.log(`Saved 5 screenshots to ${out}`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
