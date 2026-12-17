/**
 * The main journeys a judge will try, on the production build with no AI key
 * (offline mode or the server's rules-only path, so the run is deterministic).
 */
import { expect, test } from "@playwright/test";
import { addReply, alert, analyseSample, start } from "./helpers";

test.use({ permissions: ["clipboard-read", "clipboard-write"] });

test("core flow: paste → review → edit → copy (server, rules-only)", async ({ page }) => {
  // Any Content-Security-Policy violation (a blocked script, eval, font…) fails the run.
  await page.addInitScript(() => {
    const w = window as unknown as { __csp: string[] };
    w.__csp = [];
    document.addEventListener("securitypolicyviolation", (e) => w.__csp.push(`${e.violatedDirective} ${e.blockedURI}`));
  });
  await start(page, { offline: false });
  await page.getByLabel(/Paste one project request/).fill("We need a modern website for our café quickly. It should have a menu page and a contact page.");
  await page.getByRole("button", { name: "Analyse request" }).click();
  await expect(page.getByRole("heading", { name: /^Review:/ })).toBeVisible();
  await expect(page.getByText("Rules-only review.")).toBeVisible();
  // Edit: relabel a decision, then check the brief reflects it.
  await page.getByRole("tab", { name: "Brief" }).click();
  const deadline = page.getByLabel("Deadline", { exact: true });
  await deadline.fill("20 January");
  await page.getByRole("tab", { name: /Client questions/ }).click();
  await page.getByRole("tab", { name: "Brief" }).click();
  await expect(deadline).toHaveValue("20 January");
  await page.getByRole("button", { name: /^Copy brief/ }).click();
  await expect(page.getByRole("button", { name: /Copied/ })).toBeVisible();
  expect(await page.evaluate(() => (window as unknown as { __csp: string[] }).__csp)).toEqual([]);
});

test("offline: review, reply → v2 with What changed, lock → scope check → change request", async ({ page }) => {
  let apiCalls = 0;
  page.on("request", (r) => {
    if (r.url().includes("/api/")) apiCalls++;
  });
  await start(page);
  await analyseSample(page);
  await expect(page.getByText("Offline review: rules only, nothing Confirmed.")).toBeVisible();
  await addReply(page, "Thanks! Please build it on WordPress. Two rounds of revisions is fine.");
  await expect(page.getByRole("button", { name: /^v2/ })).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("button", { name: "Lock as agreed" }).click();
  await expect(page.getByRole("tab", { name: "Scope check" })).toHaveAttribute("aria-selected", "true");
  await page.getByLabel("Paste a later message from the client").fill("Can you also add a blog? We need it by 5 January instead.");
  await page.getByRole("button", { name: "Check against the brief" }).click();
  await expect(page.getByRole("heading", { name: /requests? found/ })).toBeVisible();
  await expect(page.getByLabel(/Change-request message/)).toHaveValue(/add a blog/);
  expect(apiCalls).toBe(0); // offline: nothing left the browser
});

test("sample buttons fill the reply and the later message, and the flows run on them", async ({ page }) => {
  await start(page);
  await analyseSample(page);
  await page.getByRole("button", { name: "Paste client reply" }).click();
  await page.getByRole("button", { name: "Use the sample client reply" }).click();
  await expect(page.getByLabel("Client reply")).toHaveValue(/WordPress/);
  await expect(page.getByRole("button", { name: "Use the sample client reply" })).toHaveCount(0);
  await page.getByRole("button", { name: "Update the brief" }).click();
  await expect(page.getByRole("heading", { name: /^What changed in v2/ })).toBeVisible();
  await page.getByRole("button", { name: "Lock as agreed" }).click();
  await page.getByRole("button", { name: "Use a sample client message" }).click();
  await expect(page.getByLabel("Paste a later message from the client")).toHaveValue(/add a blog/);
  await page.getByRole("button", { name: "Check against the brief" }).click();
  await expect(page.getByLabel(/Change-request message/)).toHaveValue(/blog/);
});

test("no sample buttons for a request the user typed", async ({ page }) => {
  await start(page);
  await page.getByLabel(/Paste one project request/).fill("We need a 3 page website for our dental clinic with online booking, launching in March.");
  await page.getByRole("button", { name: "Analyse request" }).click();
  await expect(page.getByRole("heading", { name: /^Review:/ })).toBeVisible();
  await page.getByRole("button", { name: "Paste client reply" }).click();
  await expect(page.getByRole("button", { name: "Use the sample client reply" })).toHaveCount(0);
});

test("Print / Save as PDF prints only the plain-text brief", async ({ page }) => {
  await start(page);
  await analyseSample(page);
  await page.getByRole("tab", { name: "Brief" }).click();
  const printed = page.getByTestId("print-brief");
  await expect(printed).toBeHidden(); // never shown on screen
  await page.emulateMedia({ media: "print" });
  await expect(printed).toBeVisible();
  await expect(page.locator("main")).toBeHidden();
  await expect(printed).toContainText("Project brief");
  await expect(printed).toContainText("To be confirmed"); // offline review: nothing confirmed
  await expect(printed).toContainText("Questions for the client");
  await page.emulateMedia({ media: "screen" });
  await expect(printed).toBeHidden();
});

test("refresh restores the review, the version and the scope check", async ({ page }) => {
  await start(page);
  await analyseSample(page);
  await addReply(page, "We will use WordPress.");
  await page.getByRole("button", { name: "Lock as agreed" }).click();
  await page.reload();
  await expect(page.getByRole("heading", { name: /^Review:/ })).toBeVisible();
  await expect(page.getByRole("button", { name: /^v2/ })).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("tab", { name: "Scope check" })).toBeVisible();
  await page.getByRole("button", { name: /^v1/ }).click();
  await expect(page.getByRole("heading", { name: /^What changed/ })).toHaveCount(0);
});

test("bad input: empty request, empty reply, empty scope message", async ({ page }) => {
  await start(page);
  await page.getByRole("button", { name: "Analyse request" }).click();
  await expect(alert(page)).toContainText("Paste a project request first");
  await analyseSample(page);
  await page.getByRole("button", { name: "Paste client reply" }).click();
  await page.getByRole("button", { name: "Update the brief" }).click();
  await expect(alert(page)).toContainText("Paste the client's reply first");
  await page.getByRole("button", { name: "Cancel" }).click();
  await page.getByRole("button", { name: "Lock as agreed" }).click();
  await page.getByRole("button", { name: "Check against the brief" }).click();
  await expect(alert(page)).toContainText("Paste the client's new message first");
});

test("the same action twice sends one request", async ({ page }) => {
  let calls = 0;
  await page.route("**/api/analyze", async (route) => {
    calls++;
    await new Promise((r) => setTimeout(r, 800));
    await route.continue();
  });
  await start(page, { offline: false });
  await page.getByRole("button", { name: /^Bakery/ }).click();
  // Two clicks in the same task, before React can re-render and disable the button.
  await page.getByRole("button", { name: "Analyse request" }).evaluate((b: HTMLButtonElement) => {
    b.click();
    b.click();
  });
  await expect(page.getByRole("heading", { name: /^Review:/ })).toBeVisible();
  expect(calls).toBe(1);
});

test("server errors and a dropped connection show a message, never a stuck spinner", async ({ page }) => {
  await start(page, { offline: false });
  await page.route("**/api/analyze", (route) => route.fulfill({ status: 500, body: "oops" }));
  await page.getByRole("button", { name: /^Bakery/ }).click();
  await page.getByRole("button", { name: "Analyse request" }).click();
  await expect(alert(page)).toContainText("server returned an error (500)");
  await expect(page.getByRole("button", { name: "Analyse request" })).toBeEnabled();
  await page.route("**/api/analyze", (route) => route.abort("internetdisconnected"));
  await page.getByRole("button", { name: "Analyse request" }).click();
  await expect(alert(page)).toContainText(/Could not reach the server|Failed|network/i);
  await expect(page.getByRole("button", { name: "Analyse request" })).toBeEnabled();
});

test("corrupted saved data falls back to an empty start", async ({ page }) => {
  await page.goto("/");
  await page.evaluate(() => {
    localStorage.setItem("briefready:v1:last", "briefready:v1:broken");
    localStorage.setItem("briefready:v1:broken", "{not json");
  });
  await page.reload();
  await expect(page.getByLabel(/Paste one project request/)).toBeVisible();
});

test("unusual input: emoji, Hindi, one very long line — no crash and no sideways scroll", async ({ page }) => {
  await start(page);
  const text =
    "नमस्ते 🙏 We need a website for our sweet shop 🍬 ASAP! " + "https://example.com/" + "a".repeat(600) + " — budget ₹30,000, deadline 1 March.";
  await page.getByLabel(/Paste one project request/).fill(text);
  await page.getByRole("button", { name: "Analyse request" }).click();
  await expect(page.getByRole("heading", { name: /^Review:/ })).toBeVisible();
  await expect(page.getByText("Offline review: rules only, nothing Confirmed.")).toBeVisible();
  await addReply(page, "हाँ, two rounds of revisions 👍");
  for (const name of ["Review", "Brief", /Checklist/, /Client questions/]) {
    await page.getByRole("tab", { name }).click();
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow, `sideways scroll on ${name}`).toBeLessThanOrEqual(1);
  }
  await page.getByRole("button", { name: "Lock as agreed" }).click();
  await page.getByLabel("Paste a later message from the client").fill("Also add a Hindi version 🙂 " + "b".repeat(400));
  await page.getByRole("button", { name: "Check against the brief" }).click();
  await expect(page.getByRole("heading", { name: /requests? found|No requests/ })).toBeVisible();
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow, "sideways scroll on Scope check").toBeLessThanOrEqual(1);
});

test("browser back and New request return to an empty input without losing saved work", async ({ page }) => {
  await start(page);
  await analyseSample(page);
  await page.getByRole("button", { name: "New request" }).click();
  await expect(page.getByLabel(/Paste one project request/)).toBeVisible();
  await page.goBack().catch(() => {});
  await page.goto("/");
  await expect(page.getByRole("button", { name: "Continue it" })).toBeVisible();
  await page.getByRole("button", { name: "Continue it" }).click();
  await expect(page.getByRole("heading", { name: /^Review:/ })).toBeVisible();
});
