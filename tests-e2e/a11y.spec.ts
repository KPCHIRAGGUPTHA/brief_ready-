/**
 * WCAG 2.2 AA checks with axe on every screen of the journey (production
 * build, offline mode). Any violation fails the run.
 */
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { addReply, analyseSample, start } from "./helpers";

const TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];

async function expectNoViolations(page: Page, where: string) {
  const { violations } = await new AxeBuilder({ page }).withTags(TAGS).analyze();
  const summary = violations.map((v) => `${v.id} (${v.impact}): ${v.help} — ${v.nodes.slice(0, 3).map((n) => n.target.join(" ")).join(" | ")}`);
  expect(summary, `axe violations on ${where}`).toEqual([]);
}

test("input screen", async ({ page }) => {
  await start(page);
  await expectNoViolations(page, "input");
});

test("review and every tab, reply box, versions, scope check", async ({ page }) => {
  await start(page);
  await analyseSample(page);
  await expectNoViolations(page, "review");
  for (const name of ["Brief", /Checklist/, /Client questions/]) {
    await page.getByRole("tab", { name }).click();
    await expectNoViolations(page, `tab ${name}`);
  }
  await page.getByRole("button", { name: "Paste client reply" }).click();
  await expectNoViolations(page, "reply box");
  await page.getByRole("button", { name: "Cancel" }).click();
  await addReply(page, "Please use WordPress. Two rounds of revisions.");
  await expectNoViolations(page, "v2 with What changed");
  await page.getByRole("button", { name: "Lock as agreed" }).click();
  await page.getByLabel("Paste a later message from the client").fill("Can you also add a blog? We need it by 5 January instead.");
  await page.getByRole("button", { name: "Check against the brief" }).click();
  await expect(page.getByRole("heading", { name: /requests? found/ })).toBeVisible();
  await expectNoViolations(page, "scope check");
});
