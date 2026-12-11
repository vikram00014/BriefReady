import { test, expect } from "@playwright/test";

for (const width of [320, 390, 768, 1280]) {
  test(`offline local review at ${width}px`, async ({page, context}) => {
    const errors: string[] = [];
    page.on("pageerror", error => errors.push(error.message));
    await page.setViewportSize({width, height: 840});
    await page.goto("/");
    await page.getByLabel("Client request", { exact: true }).fill("Create three trail maps. Our park provides the route data.");
    await context.setOffline(true);
    await page.getByRole("button", {name: /Or review manually without AI/i}).click();
    await expect(page.getByText("Manual mode", {exact: true})).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    expect(errors).toEqual([]);
  });
}
