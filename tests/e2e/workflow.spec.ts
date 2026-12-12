import { expect, test } from "@playwright/test";

test("Core BriefReady workflow: Home -> Privacy review -> 3-Stage Review/Client questions/Brief -> Edit & Copy", async ({
  page,
  context,
}, testInfo) => {
  await page.route("**/api/analyze", route => route.fulfill({
    status: 429, json: { ok: false, allowManualFallback: true, message: "Quota unavailable" },
  }));
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.goto("/");

  // 1. Clean modern home page with zero login
  await expect(page.getByRole("heading", { name: /Turn a client message/i })).toBeVisible();
  await page.screenshot({
    path: testInfo.outputPath("v2-home.png"),
    fullPage: false,
  });

  // 2. Load Business website example & open Privacy review dialog
  await page.getByRole("button", { name: /Business website/i }).click();
  await page.getByRole("button", { name: /Create project brief/i }).click();

  const dialog = page.locator("dialog[open]");
  await expect(dialog).toBeVisible();
  await dialog.getByRole("button", { name: /Send to Gemini/i }).click();

  // 3. Stage 1 (Review) opens with side-by-side Original message & extracted requirements
  await expect(page.getByRole("tab", { name: /Requirements/i })).toBeVisible({ timeout: 25_000 });
  await expect(
    page.getByRole("complementary", { name: /Original source/i }).getByText(/Source evidence/i)
  ).toBeVisible();
  await page.screenshot({
    path: testInfo.outputPath("v2-review.png"),
    fullPage: false,
  });

  // 4. Stage 2 (Clarify) shows client questions + Scope changes
  await page.getByRole("tab", { name: /Client questions/i }).click();
  await expect(page.getByRole("heading", { name: /Questions to ask your client/i })).toBeVisible();
  await page.screenshot({
    path: testInfo.outputPath("v2-clarify.png"),
    fullPage: false,
  });

  // 5. Stage 3 (Final brief) edit title & verify clipboard matches edited brief
  await page.getByRole("tab", { name: /Project brief/i }).click();
  const titleInput = page.getByLabel(/Editable Project Title/i);
  await titleInput.fill("Artisan Bakery Launch Brief");
  await page.getByRole("button", { name: /Copy brief/i }).click();

  const clipboardText = await page.evaluate(() => navigator.clipboard.readText());
  expect(clipboardText).toContain("# Artisan Bakery Launch Brief");
  expect(clipboardText).toContain("To be confirmed");

  // 6. Help -> Reliability & Privacy pages load cleanly
  await page.goto("/evaluation");
  await expect(page.getByRole("heading", { name: /How reliable is BriefReady/i })).toBeVisible();
  await page.getByText("Development benchmarks and technical comparison").click();
  await expect(page.getByText(/Plain AI prompt vs\. BriefReady verified review/i)).toBeVisible();
  await page.goto("/about");
  await expect(page.getByRole("heading", { name: /How your project data is handled/i })).toBeVisible();
});

test("Manual review fallback works offline on 390px mobile viewport", async ({ page, context }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");

  await context.setOffline(true);
  await page.getByRole("button", { name: /Business website/i }).click();
  await page.getByRole("button", { name: /review privately without AI/i }).click();

  await expect(page.getByText(/Manual mode/i)).toBeVisible();
  await page.getByRole("button", { name: /Add item/i }).click();
  await page.getByLabel(/Requirement statement/i).fill("Deliver 4 responsive pages");
  await page.getByRole("button", { name: /Add requirement/i }).click();
  await expect(page.getByRole("button",{name:/^Confirmed Builder Deliver 4 responsive pages/})).toBeVisible();
  await page.getByRole("button",{name:/Edit requirement: Deliver 4 responsive pages/}).click();
  await page.getByRole("combobox",{name:"Owner",exact:true}).selectOption("client");
  await page.getByRole("button",{name:"Save",exact:true}).click();
  const card = page.getByRole("listitem").filter({hasText:"Deliver 4 responsive pages"}).filter({visible:true});
  await expect(card).toContainText("Edited");
  await card.getByRole("button",{name:"Confirm",exact:true}).click();
  await page.getByRole("tab",{name:"Project brief"}).click();
  await page.getByRole("button",{name:"Preview export"}).click();
  const markdown = await page.locator("pre").innerText();
  expect(markdown.split("## Deliverables")[1]!.split("## Timeline")[0]).not.toContain("Deliver 4 responsive pages");
  expect(markdown.split("### Client")[1]).toContain("Deliver 4 responsive pages");
});

test("import preserves existing work and the offline sample exports Markdown", async ({page}) => {
  await page.goto("/");
  const input = page.getByLabel("Client request",{exact:true});
  await input.fill("Keep this original message.");
  await page.locator('input[type="file"]').setInputFiles({name:"large.txt",mimeType:"text/plain",buffer:Buffer.from("A".repeat(12001))});
  await expect(input).toHaveValue("Keep this original message.");
  await expect(page.getByText(/This file contains 12001 characters/)).toBeVisible();
  page.once("dialog", dialog => dialog.accept());
  await page.locator('input[type="file"]').setInputFiles({name:"brief.txt",mimeType:"text/plain",buffer:Buffer.from("Design a commuter map.")});
  await expect(input).toHaveValue("Design a commuter map.");
  page.once("dialog", dialog => dialog.accept());
  await page.getByRole("button",{name:/open sample walkthrough without ai/i}).click();
  await expect(page.getByText(/Sample walkthrough · Suggestions generated/)).toBeVisible();
  await page.getByRole("tab",{name:/Project brief/}).click();
  const download = page.waitForEvent("download");
  await page.getByRole("button",{name:/\.md|download|markdown/i}).first().click();
  expect((await download).suggestedFilename()).toMatch(/\.md$/);
});

test("privacy approval matches the actual outbound clarification context", async ({page}) => {
  await page.goto("/");
  await page.getByLabel("Client request",{exact:true}).fill("Design a poster. Contact mapdesk@example.org for the artwork.");
  await page.getByRole("button",{name:/create project brief/i}).click();
  const preview = page.locator("#approved-payload-preview");
  await expect(preview).not.toHaveValue(/example.org/);
  await preview.fill("Send it to name@example.org.");
  await expect(page.getByRole("button",{name:/send to Gemini/i})).toBeDisabled();
  await page.getByRole("dialog").getByRole("button",{name:/review manually without ai/i}).click();
  await page.getByRole("tab",{name:/Client questions/}).click();
  await page.getByText("Check a follow-up for extra work").click();
  await page.getByLabel("Follow-up client message").fill("Please add a second poster. Send it to desk@example.org.");
  await page.getByRole("button",{name:"Preview scope changes"}).click();
  const dialog = page.getByRole("dialog");
  const approvedText = await dialog.locator("textarea").inputValue();
  await dialog.getByText("Review what will be sent").click();
  await expect(dialog.locator("pre")).toHaveCount(0);
  const claims = await dialog.locator("ul").first().locator("li span").allTextContents();
  const questions = await dialog.locator("ul").last().locator("li span").allTextContents();
  expect(questions.length).toBeGreaterThan(0);
  const posted = page.waitForRequest(req => req.url().endsWith("/api/clarify"));
  await page.route("**/api/clarify", route => route.fulfill({status:503,json:{ok:false,message:"Provider unavailable"}}));
  await dialog.getByRole("button",{name:/send to Gemini/i}).click();
  const payload = (await posted).postDataJSON();
  expect(payload.redactedClarificationText).toBe(approvedText);
  expect(payload.existingClaims.map((item: {statement:string}) => item.statement)).toEqual(claims);
  expect(payload.openIssues.map((item: {question:string}) => item.question)).toEqual(questions);
  expect(JSON.stringify(payload)).not.toContain("example.org");
});

test("original request supports filters, saved work, undo and a printable brief", async ({page,context}) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.goto("/");
  const click = (name:string) => page.getByRole("button",{name,exact:true}).click();
  const tab = (name:string) => page.getByRole("tab",{name}).click();
  await page.getByLabel("Client request",{exact:true}).fill("Build a modern website quickly.");
  await click("Review privately without AI");
  for (const name of ["Confirmed","Missing","Optional","Excluded","Unclear","All"]) {
    await click(name);
    await expect(page.getByRole("button",{name,exact:true})).toHaveAttribute("aria-pressed","true");
  }
  await expect(page.locator("aside mark")).toContainText("modern website");
  await tab("Client questions");
  await click("Copy questions for client");
  await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toContain("1.");
  await page.getByRole("button",{name:"Record an answer"}).first().click();
  await page.getByLabel("Answer",{exact:true}).fill("अभी तय नहीं हुआ");
  await tab("Project brief");
  await page.getByText("Add budget",{exact:true}).click();
  await page.locator('details[open] textarea[name=term]').fill("Up to ₹45,000");
  await click("Confirm budget");
  await click("Undo last change");
  await expect(page.getByText("Add budget",{exact:true})).toBeVisible();
  await click("Redo change");
  await click("Preview export");
  await expect(page.locator("pre")).toContainText("₹45,000");
  await expect(page.locator("pre")).not.toContainText("REQ-");
  await page.emulateMedia({media:"print"});
  await expect(page.getByText("Up to ₹45,000",{exact:true}).first()).toBeVisible();
  await page.emulateMedia({media:"screen"});
  await click("Back to editor");
  await tab("Client questions");
  await expect(page.getByLabel("Answer",{exact:true})).toHaveValue("अभी तय नहीं हुआ");
  page.once("dialog", d => d.dismiss());
  await click("New project");
  await click("Save draft");
  await expect(page.getByRole("button",{name:"Save draft"})).toHaveCount(0);
  page.once("dialog", d => d.accept());
  await click("New project");
  await page.getByRole("button",{name:/My projects/}).click();
  page.once("dialog", d => d.accept());
  await page.getByRole("button",{name:/^Delete /}).click();
  await expect(page.getByRole("button",{name:/My projects/})).toHaveCount(0);
});

test("manual masks protect earlier statements and context can be omitted", async ({page}) => {
  await page.goto("/");
  await page.getByLabel("Client request",{exact:true}).fill("Build a shop for Lotus. We’ll design the checkout.");
  await page.getByRole("button",{name:"Review privately without AI"}).click();
  await page.getByRole("tab",{name:"Client questions"}).click();
  await page.getByText("Check a follow-up for extra work").click();
  await page.getByLabel("Follow-up client message").fill("Add Lotus rewards.");
  await page.getByRole("button",{name:"Preview scope changes"}).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByText("Review what will be sent").click();
  await dialog.getByLabel(/word or client name/i).fill("Lotus");
  await dialog.getByRole("button",{name:"Hide phrase"}).click();
  await expect(dialog.locator("details")).not.toContainText("Lotus");
  await dialog.getByRole("checkbox").uncheck();
  await page.route("**/api/clarify", route => route.abort());
  const request = page.waitForRequest("**/api/clarify");
  await dialog.getByRole("button",{name:"Send to Gemini"}).click();
  const payload = (await request).postDataJSON();
  expect(payload.existingClaims).toEqual([]);
  expect(payload.openIssues).toEqual([]);
  expect(JSON.stringify(payload)).not.toContain("Lotus");
  await expect(page.getByLabel("Follow-up client message")).toHaveValue("Add Lotus rewards.");
});
