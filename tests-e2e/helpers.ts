import { expect, type Page } from "@playwright/test";

export async function start(page: Page, { offline = true } = {}) {
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  const box = page.getByLabel(/^Offline/);
  if ((await box.isChecked()) !== offline) await box.click();
}

export async function analyseSample(page: Page, sample = "Bakery") {
  await page.getByRole("button", { name: new RegExp(`^${sample}`) }).click();
  await page.getByRole("button", { name: "Analyse request" }).click();
  await expect(page.getByRole("heading", { name: /^Review:/ })).toBeVisible();
}

export async function addReply(page: Page, reply: string) {
  await page.getByRole("button", { name: "Paste client reply" }).click();
  await page.getByLabel("Client reply").fill(reply);
  await page.getByRole("button", { name: "Update the brief" }).click();
  await expect(page.getByRole("heading", { name: /^What changed in v2/ })).toBeVisible();
}

/** The app's own error message (Next.js adds a hidden route-announcer that also has role=alert). */
export const alert = (page: Page) => page.locator("main [role=alert]").first();
