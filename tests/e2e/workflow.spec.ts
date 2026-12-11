import { expect, test } from "@playwright/test";

test("Core BriefReady workflow: Home -> Privacy review -> 3-Stage Review/Clarify/Brief -> Edit & Copy", async ({
  page,
  context,
}, testInfo) => {
  await page.route("**/api/analyze", route => route.fulfill({
    status: 429, json: { ok: false, allowManualFallback: true, message: "Quota unavailable" },
  }));
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.goto("/");

  // 1. Clean modern home page with zero login
  await expect(page.getByRole("heading", { name: /Know what your client really wants/i })).toBeVisible();
  await page.screenshot({
    path: testInfo.outputPath("v2-home.png"),
    fullPage: false,
  });

  // 2. Load Business website example & open Privacy review dialog
  await page.getByRole("button", { name: /Business website/i }).click();
  await page.getByRole("button", { name: /Review project request/i }).click();

  const dialog = page.locator("dialog[open]");
  await expect(dialog).toBeVisible();
  await dialog.getByRole("button", { name: /Continue with review/i }).click();

  // 3. Stage 1 (Review) opens with side-by-side Original message & extracted requirements
  await expect(page.getByRole("tab", { name: /1.*Review/i })).toBeVisible({ timeout: 25_000 });
  await expect(
    page.getByRole("complementary", { name: /Original source/i }).getByText(/Source evidence/i)
  ).toBeVisible();
  await page.screenshot({
    path: testInfo.outputPath("v2-review.png"),
    fullPage: false,
  });

  // 4. Stage 2 (Clarify) shows client questions + Scope changes
  await page.getByRole("tab", { name: /2.*Clarify/i }).click();
  await expect(page.getByRole("heading", { name: /Questions to ask your client/i })).toBeVisible();
  await page.screenshot({
    path: testInfo.outputPath("v2-clarify.png"),
    fullPage: false,
  });

  // 5. Stage 3 (Final brief) edit title & verify clipboard matches edited brief
  await page.getByRole("tab", { name: /3.*Final brief/i }).click();
  const titleInput = page.getByLabel(/Editable Project Title/i);
  await titleInput.fill("Artisan Bakery Launch Brief");
  await page.getByRole("button", { name: /Copy complete brief/i }).click();

  const clipboardText = await page.evaluate(() => navigator.clipboard.readText());
  expect(clipboardText).toContain("# Artisan Bakery Launch Brief");
  expect(clipboardText).toContain("To be confirmed");

  // 6. Help -> Reliability & Privacy pages load cleanly
  await page.goto("/evaluation");
  await expect(page.getByRole("heading", { name: /How reliable is BriefReady/i })).toBeVisible();
  await expect(page.getByText(/Plain AI prompt vs\. BriefReady verified review/i)).toBeVisible();
  await page.goto("/about");
  await expect(page.getByRole("heading", { name: /How your project data is handled/i })).toBeVisible();
});

test("Manual review fallback works offline on 390px mobile viewport", async ({ page, context }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");

  await context.setOffline(true);
  await page.getByRole("button", { name: /Business website/i }).click();
  await page.getByRole("button", { name: /Or review manually without AI/i }).click();

  await expect(page.getByText(/Manual mode/i)).toBeVisible();
  await page.getByRole("button", { name: /Add item/i }).click();
  await page.getByLabel(/Requirement statement/i).fill("Deliver 4 responsive pages");
  await page.getByRole("button", { name: /Add requirement/i }).click();
  await expect(page.getByText("Deliver 4 responsive pages")).toBeVisible();
});

test("import preserves existing work and the offline sample exports Markdown", async ({page}) => {
  await page.goto("/");
  const input = page.getByLabel("Client request",{exact:true});
  await input.fill("Keep this original message.");
  await page.locator('input[type="file"]').setInputFiles({name:"large.txt",mimeType:"text/plain",buffer:Buffer.from("A".repeat(12001))});
  await expect(input).toHaveValue("Keep this original message.");
  await expect(page.getByText(/This file contains 12001 characters/)).toBeVisible();
  await page.locator('input[type="file"]').setInputFiles({name:"brief.txt",mimeType:"text/plain",buffer:Buffer.from("Design a commuter map.")});
  await expect(input).toHaveValue("Design a commuter map.");
  await page.getByRole("button",{name:/open sample walkthrough without ai/i}).click();
  await expect(page.getByText(/Sample walkthrough · Suggestions generated/)).toBeVisible();
  await page.getByRole("tab",{name:/Final brief/}).click();
  const download = page.waitForEvent("download");
  await page.getByRole("button",{name:/\.md|download|markdown/i}).first().click();
  expect((await download).suggestedFilename()).toMatch(/\.md$/);
});

test("privacy approval matches the actual outbound clarification context", async ({page}) => {
  await page.goto("/");
  await page.getByLabel("Client request",{exact:true}).fill("Design a poster. Contact mapdesk@example.org for the artwork.");
  await page.getByRole("button",{name:/review project request/i}).click();
  const preview = page.locator("#approved-payload-preview");
  await expect(preview).not.toHaveValue(/example.org/);
  await preview.fill("Send it to name@example.org.");
  await expect(page.getByRole("button",{name:/continue with review/i})).toBeDisabled();
  await page.getByRole("dialog").getByRole("button",{name:/review manually without ai/i}).click();
  await page.getByRole("tab",{name:/Clarify/}).click();
  await page.getByLabel("Follow-up client message").fill("Please add a second poster. Send it to desk@example.org.");
  await page.getByRole("button",{name:"Preview scope changes"}).click();
  const dialog = page.getByRole("dialog");
  const approvedText = await dialog.locator("textarea").inputValue();
  const approvedContext = JSON.parse(await dialog.locator("pre").innerText());
  const posted = page.waitForRequest(req => req.url().endsWith("/api/clarify"));
  await page.route("**/api/clarify", route => route.fulfill({status:503,json:{ok:false,message:"Provider unavailable"}}));
  await dialog.getByRole("button",{name:/continue with review/i}).click();
  const payload = (await posted).postDataJSON();
  expect(payload.redactedClarificationText).toBe(approvedText);
  expect(payload.existingClaims).toEqual(approvedContext.existingClaims);
  expect(payload.openIssues).toEqual(approvedContext.openIssues);
  expect(JSON.stringify(payload)).not.toContain("example.org");
});
