import { test, expect } from "@playwright/test";

const requests = [
  "Build a modern website quickly.",
  "Create an online tea shop. We’ll design the checkout. No shipping at launch.",
  "Build a fitness app. Include offline sync. Do not include offline sync.",
  "Design तीन posters for a café. Maybe add an animated logo.",
  "Edit four podcasts. We provide the recordings. Budget up to €600.",
];
for (const [index, width] of [320, 390, 768, 1024, 1440].entries()) {
  test(`offline local review at ${width}px`, async ({page, context}) => {
    const errors: string[] = [];
    page.on("pageerror", error => errors.push(error.message));
    await page.setViewportSize({width, height: 840});
    await page.goto("/");
    await page.getByLabel("Client request", { exact: true }).fill(requests[index]!);
    await context.setOffline(true);
    await page.getByRole("button", {name: /review privately without AI/i}).click();
    await expect(page.getByText("Manual mode", {exact: true})).toBeVisible();
    for (const name of ["Requirements","Client questions","Project brief"]) {
      await page.getByRole("tab",{name}).click();
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    }
    expect(errors).toEqual([]);
  });
}
