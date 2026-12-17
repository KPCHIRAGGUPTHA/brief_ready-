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

for (const theme of ["dark", "light"] as const) {
  test.describe(`${theme} theme`, () => {
    test.beforeEach(async ({ page }) => {
      await page.addInitScript((t) => localStorage.setItem("briefready:v1:theme", t), theme);
    });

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
  });
}

test("keyboard only: analyse, move between tabs with arrows, open and close the reply box", async ({ page }) => {
  await start(page);
  await page.getByRole("button", { name: /^Bakery/ }).focus();
  await page.keyboard.press("Enter");
  await page.getByLabel(/Paste one project request/).focus();
  await page.keyboard.press("Control+Enter");
  const heading = page.getByRole("heading", { name: /^Review:/ });
  await expect(heading).toBeFocused(); // focus moves to the result
  await page.getByRole("tab", { name: "Review" }).focus();
  await page.keyboard.press("ArrowRight");
  await expect(page.getByRole("tab", { name: "Brief" })).toBeFocused();
  await expect(page.getByRole("tab", { name: "Brief" })).toHaveAttribute("aria-selected", "true");
  await page.keyboard.press("End");
  await expect(page.getByRole("tab", { name: /Client questions/ })).toBeFocused();
  await page.getByRole("button", { name: "Paste client reply" }).focus();
  await page.keyboard.press("Enter");
  await expect(page.getByLabel("Client reply")).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(page.getByLabel("Client reply")).toHaveCount(0);
});

test("every element reached with Tab shows a visible focus indicator", async ({ page }) => {
  await start(page);
  await analyseSample(page);
  await page.locator("body").focus();
  const missing: string[] = [];
  const seen = new Set<string>();
  for (let i = 0; i < 60; i++) {
    await page.keyboard.press("Tab");
    const info = await page.evaluate(() => {
      const el = document.activeElement as HTMLElement | null;
      if (!el || el === document.body) return null;
      const look = (e: Element) => {
        const s = getComputedStyle(e);
        return `${s.outlineStyle}|${s.outlineWidth}|${s.outlineColor}|${s.boxShadow}|${s.borderColor}|${s.backgroundColor}`;
      };
      const focused = look(el);
      el.blur();
      const plain = look(el);
      el.focus();
      return { id: `${el.tagName}#${el.id}.${el.textContent?.trim().slice(0, 25)}`, changed: focused !== plain };
    });
    if (!info || seen.has(info.id)) continue;
    seen.add(info.id);
    if (!info.changed) missing.push(info.id);
  }
  expect(seen.size).toBeGreaterThan(10);
  expect(missing).toEqual([]);
});

test("theme switch: a labelled switch, applied at once, kept after a reload", async ({ page }) => {
  await start(page);
  const sw = page.getByRole("switch", { name: "Dark theme" });
  await expect(sw).toHaveAttribute("aria-checked", "true");
  await sw.click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
  await expect(sw).toHaveAttribute("aria-checked", "false");
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
  await page.getByRole("switch", { name: "Dark theme" }).press("Enter"); // keyboard works too
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
});
