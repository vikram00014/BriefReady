import { expect, test, type Locator, type Page } from "@playwright/test";
import type axeCore from "axe-core";

declare global {
  interface Window { axe: typeof axeCore }
}

async function tabTo(page: Page, target: Locator) {
  for (let i = 0; i < 100; i++) {
    if (await target.evaluate(el => el === document.activeElement)) return;
    await page.keyboard.press("Tab");
  }
  throw new Error("Keyboard focus did not reach " + await target.textContent());
}

async function scan(page: Page) {
  await page.addScriptTag({ path: require.resolve("axe-core/axe.min.js") });
  const violations = await page.evaluate(async () => {
    const result = await window.axe.run(document, { runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"] } });
    return result.violations.filter(v => v.impact === "critical" || v.impact === "serious")
      .map(v => [v.id, v.nodes.map(n => n.target)]);
  });
  expect(violations).toEqual([]);
}

test("keyboard review, modal focus, local fallback and accessible copy", async ({ page, browserName }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.addInitScript(() => Object.defineProperty(navigator, "clipboard", { value: undefined }));
  await page.route("**/api/analyze", route => route.fulfill({ status: 429, json: { ok: false, allowManualFallback: true } }));
  await page.goto("/");
  if (browserName === "chromium") await scan(page);
  await tabTo(page, page.getByLabel("Client request", { exact: true }));
  await page.keyboard.insertText("Build four pages. Make the design modern. Budget is $500.");
  await tabTo(page, page.getByRole("button", { name: /Create project brief/i }));
  await page.keyboard.press("Enter");
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  if (browserName === "chromium") await scan(page);
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await tabTo(page, page.getByRole("button", { name: /Create project brief/i }));
  await page.keyboard.press("Enter");
  await tabTo(page, dialog.getByRole("button", { name: /Send to Gemini/i }));
  await page.keyboard.press("Enter");
  await expect(page.getByText("Manual mode", { exact: true })).toBeVisible();
  const trigger = page.getByRole("button", { name: "Show source" }).first();
  await tabTo(page, trigger);
  await page.keyboard.press("Enter");
  await expect(dialog.getByRole("button", { name: "Close original message" })).toBeFocused();
  for (const key of ["Tab", "Tab", "Shift+Tab"]) {
    await page.keyboard.press(key);
    expect(await dialog.evaluate(el => document.activeElement === document.body || el.contains(document.activeElement))).toBe(true);
  }
  if (browserName === "chromium") await scan(page);
  await page.keyboard.press("Escape");
  await expect(trigger).toBeFocused();
  const review = page.getByRole("tab", { name: /Requirements/ });
  await tabTo(page, review);
  await page.keyboard.press("ArrowRight");
  await expect(page.getByRole("tab", { name: /Client questions/ })).toBeFocused();
  if (browserName === "chromium") await scan(page);
  await page.keyboard.press("ArrowRight");
  const title = page.getByLabel(/Editable Project Title/i);
  await tabTo(page, title);
  await page.keyboard.press("Control+a");
  await page.keyboard.insertText("Keyboard review");
  if (browserName === "chromium") await scan(page);
  await tabTo(page, page.getByRole("button", { name: /Copy brief/i }));
  await page.keyboard.press("Enter");
  await expect(page.locator("button[data-copied]")).toBeVisible();
  await tabTo(page, title);
  await page.keyboard.press("Control+a");
  await page.keyboard.press("Control+v");
  await expect(title).toHaveValue(/# Keyboard review/);
});

test("blocked draft storage retains a draft in the tab and discloses its lifetime", async ({ page }) => {
  await page.addInitScript(() => Object.defineProperty(window, "indexedDB", {
    get() { throw new DOMException("Storage unavailable", "SecurityError"); },
  }));
  await page.goto("/");
  await page.getByRole("button", { name: /Business website/i }).click();
  await page.getByRole("button", { name: /review privately without AI/i }).click();
  await page.getByRole("button", { name: "Save draft" }).click();
  await expect(page.getByText(/This draft stays in this tab/)).toBeVisible();
  page.once("dialog", dialog => dialog.accept());
  await page.getByRole("button", { name: "New project", exact: true }).click();
  await page.getByRole("button", { name: /My projects/i }).click();
  await page.getByRole("button", { name: "Open", exact: true }).click();
  await expect(page.getByText("Manual mode", { exact: true })).toBeVisible();
  await page.reload();
  await expect(page.getByRole("button", { name: /My projects/i })).toHaveCount(0);
});

test("information pages pass serious and critical accessibility checks", async ({ page, browserName }) => {
  test.skip(browserName !== "chromium", "The automated accessibility audit uses Chrome");
  for (const path of ["/about", "/evaluation"]) {
    await page.goto(path);
    await scan(page);
  }
});
