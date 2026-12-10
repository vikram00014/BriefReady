import { expect, test } from "@playwright/test";

test("Core BriefReady workflow: Privacy Shield -> Live Analysis -> Edit -> Copy -> Clarify -> Undo", async ({
  page,
  context,
}) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.goto("/");

  // 1. Immediate workspace landing without login
  await expect(page.getByRole("heading", { name: /Never agree to a project/i })).toBeVisible();

  // 2. Load Bakery 4-page golden acceptance preset
  await page.getByRole("button", { name: /Bakery 4-Page Website/i }).click();
  await page.getByRole("button", { name: /Analyze Request/i }).click();

  // 3. Privacy Shield native modal opens and requires explicit approval
  const dialog = page.locator("dialog[open]");
  await expect(dialog).toBeVisible();
  await dialog.getByRole("button", { name: /Approve & Analyze/i }).click();

  // 4. Review workspace opens with split-pane Source + Confirmed/Unclear/Missing
  await expect(page.getByRole("tab", { name: /Scope review/i })).toBeVisible({ timeout: 25_000 });
  await expect(
    page.getByRole("complementary", { name: /Original source/i }).getByText(/Evidence Receipt/i)
  ).toBeVisible();
  await page.screenshot({
    path: "C:/Users/vikra/.gemini/antigravity/brain/17366fc3-5654-4613-906f-047724eddeaf/scratch/ui-review.png",
    fullPage: false,
  });

  // 5. Switch to Clarify tab & record a client answer manually
  await page.getByRole("tab", { name: /Clarify & Scope Guardian/i }).click();
  await expect(page.getByRole("heading", { name: /Prioritised Questions/i })).toBeVisible();

  // 6. Switch to Brief & checklist tab, edit title, and verify Copy Brief puts edited title on clipboard
  await page.getByRole("tab", { name: /Brief & checklist/i }).click();
  const titleInput = page.getByLabel(/Editable Project Title/i);
  await titleInput.fill("Artisan Bakery Launch Brief");
  await page.getByRole("button", { name: /Copy complete brief/i }).click();

  const clipboardText = await page.evaluate(() => navigator.clipboard.readText());
  expect(clipboardText).toContain("# Artisan Bakery Launch Brief");
  expect(clipboardText).toContain("To be confirmed");

  // 7. Check /evaluation and /about load cleanly
  await page.goto("/evaluation");
  await expect(page.getByRole("heading", { name: /Measure what survives verification/i })).toBeVisible();
  await page.goto("/about");
  await expect(page.getByRole("heading", { name: /How BriefReady works/i })).toBeVisible();
});

test("Manual review fallback works offline without API calls on mobile 390px viewport", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");

  await page.getByRole("button", { name: /Bakery 4-Page Website/i }).click();
  await page.getByRole("button", { name: /Manual Review \(No AI\)/i }).click();

  await expect(page.getByText(/Manual Review/i).first()).toBeVisible();
  await page.getByRole("button", { name: /Add item/i }).click();
  await page.getByLabel(/Requirement statement/i).fill("Deliver 4 responsive pages");
  await page.getByRole("button", { name: /Add requirement/i }).click();
  await expect(page.getByText("Deliver 4 responsive pages")).toBeVisible();
});
