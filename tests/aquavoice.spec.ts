import { expect, test, type Page } from "@playwright/test";

import { farmDay } from "../src/lib/farm/dates";

const readAmount = async (page: Page, testId: string) =>
  Number((await page.getByTestId(testId).innerText()).replaceAll(",", "").match(/^[\d.]+/)?.[0]);

async function openDemo(page: Page) {
  await page.goto("/");
  await page.getByRole("button", { name: "Explore Demo" }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
  await expect(page.getByTestId("pond-card")).toHaveCount(3);
}

async function navigate(page: Page, name: string) {
  await page.getByRole("navigation", { name: "Farm navigation" }).getByRole("link", { name, exact: true }).click();
}

test("a confirmed sample updates dashboard, reports and history through edit, deletion and refresh", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem("aquavoice-data:v1"))).toBeNull();
  await page.getByRole("button", { name: "తెలుగు", exact: true }).click();
  await expect(page.locator("html")).toHaveAttribute("lang", "te");
  await page.getByRole("button", { name: "నమూనా సాగును చూడండి" }).click();
  await expect(page.getByRole("heading", { name: /నమస్కారం/ })).toBeVisible();
  await page.getByRole("button", { name: "English", exact: true }).click();
  await expect(page.getByTestId("pond-card")).toHaveCount(3);
  const baseline = await readAmount(page, "dashboard-feed");
  await navigate(page, "Reports");
  const reportBaseline = await readAmount(page, "reports-feed");
  await navigate(page, "Speak");
  await expect(page.getByText("Sample transcripts simulate the voice flow.", { exact: false })).toBeVisible();
  await page.getByTestId("command-feed").click();
  const preview = page.getByRole("region", { name: "Record preview" });
  await expect(preview).toContainText("Pond 2");
  await expect(preview).toContainText("25 kg");
  await expect(preview).toBeFocused();
  await preview.getByRole("button", { name: "Confirm record" }).evaluate((button: HTMLButtonElement) => { button.click(); button.click(); });
  await expect(page.getByTestId("voice-state")).toHaveText("Saved locally");

  await navigate(page, "Home");
  await expect(page.getByTestId("dashboard-feed")).toHaveText(`${baseline + 25} kg`);
  await page.reload();
  await expect(page.getByTestId("dashboard-feed")).toHaveText(`${baseline + 25} kg`);
  await navigate(page, "Reports");
  await expect(page.getByTestId("reports-feed")).toHaveText(`${reportBaseline + 25} kg`);

  await navigate(page, "History");
  await page.getByRole("searchbox", { name: "Search records" }).fill("25 kg");
  await page.getByLabel("Pond", { exact: true }).selectOption("pond-2");
  await page.getByLabel("Activity type", { exact: true }).selectOption("feed");
  await page.getByLabel("From date").fill(farmDay());
  await expect(page.getByRole("article")).toHaveCount(1);
  await page.getByRole("button", { name: "View details" }).click();
  await page.getByRole("button", { name: "Edit activity" }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.getByLabel("Feed (kg)").fill("29");
  await page.getByRole("button", { name: "Save changes" }).click();
  await expect(page.getByText("Activity updated.")).toBeVisible();
  await navigate(page, "Home");
  await expect(page.getByTestId("dashboard-feed")).toHaveText(`${baseline + 29} kg`);
  await navigate(page, "Reports");
  await expect(page.getByTestId("reports-feed")).toHaveText(`${reportBaseline + 29} kg`);
  await navigate(page, "History");
  await page.getByRole("searchbox", { name: "Search records" }).fill("29 kg");
  await page.getByLabel("Pond", { exact: true }).selectOption("pond-2");
  await page.getByLabel("From date").fill(farmDay());
  await page.getByRole("button", { name: "View details" }).click();
  await page.getByRole("button", { name: "Delete activity" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Delete", exact: true }).click();
  await expect(page.getByText("Activity deleted.")).toBeVisible();
  await navigate(page, "Home");
  await expect(page.getByTestId("dashboard-feed")).toHaveText(`${baseline} kg`);
  await navigate(page, "Reports");
  await expect(page.getByTestId("reports-feed")).toHaveText(`${reportBaseline} kg`);

  await page.getByRole("button", { name: "తెలుగు", exact: true }).click();
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("lang", "te");
  await expect(page.getByRole("heading", { name: "సాగు నివేదికలు" })).toBeVisible();
});

test("assistant handles clarification, retry and a question without saving an unconfirmed draft", async ({ page }) => {
  await openDemo(page);
  const feed = await readAmount(page, "dashboard-feed");
  await page.emulateMedia({ reducedMotion: "reduce" });
  await navigate(page, "Ponds");
  await page.getByRole("link", { name: "View details: Pond 2" }).click();
  await page.getByRole("link", { name: "Speak for this pond" }).click();
  await expect(page.getByText("Recording context · Pond 2")).toBeVisible();
  await page.getByRole("button", { name: "Try a sample command" }).click();
  await expect(page.getByTestId("voice-state")).toHaveText("Listening · simulated");
  await expect(page.locator(".voice-wave-active span").first()).toHaveCSS("animation-name", "none");
  await page.getByRole("button", { name: "Cancel sample" }).click();
  await page.getByTestId("command-missing-pond").click();
  await expect(page.getByTestId("voice-state")).toHaveText("Pond needed");
  await page.getByRole("button", { name: "Use Pond 3" }).click();
  await expect(page.getByRole("region", { name: "Record preview" })).toContainText("12 kg");
  await page.getByRole("button", { name: "Cancel", exact: true }).click();
  await page.getByTestId("command-transcription-error").click();
  await expect(page.getByRole("alert").filter({ hasText: "first sample transcription failed" })).toBeVisible();
  await page.getByRole("button", { name: "Retry sample" }).click();
  await expect(page.getByRole("region", { name: "Record preview" })).toContainText("8 kg");
  await page.getByRole("button", { name: "Cancel", exact: true }).click();
  await page.getByTestId("command-feed-total").click();
  await expect(page.getByText(`Today’s recorded feed is ${feed} kg.`)).toBeVisible();
  await navigate(page, "Home");
  await expect(page.getByTestId("dashboard-feed")).toHaveText(`${feed} kg`);
});

test("personal onboarding and pond edits persist separately from the demo", async ({ page }) => {
  await page.goto("/onboarding");
  await page.getByRole("button", { name: "Continue", exact: true }).click();
  await page.getByRole("button", { name: "Continue", exact: true }).click();
  await expect(page.getByText("Enter a name of up to 80 characters.")).toHaveCount(2);
  await page.getByLabel("Farmer name").fill("Leela");
  await page.getByLabel("Farm name").fill("Creek Farm");
  await page.getByLabel("Village or location").fill("Bhimavaram");
  await page.getByRole("button", { name: "Continue", exact: true }).click();
  await page.getByLabel("Pond name").fill("North pond");
  await page.getByLabel("Area in acres").fill("1.25");
  await page.getByRole("button", { name: "Add another pond" }).click();
  await page.getByLabel("Pond name").fill("South pond");
  await page.getByRole("button", { name: "Finish setup" }).click();
  await expect(page.getByRole("heading", { name: "Hello, Leela" })).toBeVisible();
  await expect(page.getByTestId("pond-card")).toHaveCount(2);
  await navigate(page, "Ponds");
  const add = page.getByRole("button", { name: "Add pond", exact: true });
  await add.click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(add).toBeFocused();
  await add.click();
  await page.getByLabel("Pond name").fill("West pond");
  await page.getByRole("button", { name: "Save changes" }).click();
  await page.getByRole("button", { name: "Edit pond: West pond" }).click();
  await page.getByLabel("Pond name").fill("West creek");
  await page.getByRole("button", { name: "Save changes" }).click();
  await page.getByRole("link", { name: "View details: West creek" }).click();
  await expect(page.getByRole("heading", { name: "West creek" })).toBeVisible();
  await expect(page.getByText("Not recorded", { exact: true }).first()).toBeVisible();

  await page.goto("/settings");
  await page.getByRole("button", { name: "Explore Demo" }).click();
  await expect(page.getByTestId("pond-card")).toHaveCount(3);
  await page.goto("/settings");
  await page.getByRole("button", { name: "Reset demo data" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Reset demo data" }).click();
  await expect(page.getByText("Demo data reset.")).toBeVisible();
  await page.getByRole("button", { name: "Open my farm" }).click();
  await page.getByLabel("Village or location").fill("West Godavari");
  await page.getByRole("button", { name: "Save changes" }).click();
  await expect(page.getByText("Farm details saved.")).toBeVisible();
  await page.reload();
  await expect(page.getByLabel("Village or location")).toHaveValue("West Godavari");
  await navigate(page, "Ponds");
  await expect(page.getByTestId("pond-card")).toHaveCount(3);
  await expect(page.getByRole("heading", { name: "West creek" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Pond 1", exact: true })).toHaveCount(0);
});

test("all product screens fit the requested viewport widths and charts expose values", async ({ page }, testInfo) => {
  test.setTimeout(100_000);
  const browserErrors: string[] = [];
  page.on("pageerror", (error) => browserErrors.push(error.message));
  await openDemo(page);
  const widthSamples = [360, 390, 768, 1024, 1440];
  for (const width of widthSamples) {
    await page.setViewportSize({ width, height: 900 });
    await page.getByRole("button", { name: "తెలుగు", exact: true }).first().click();
    const routes = ["/", "/onboarding", "/dashboard", "/assistant", "/ponds", "/ponds/pond-2", "/activities", "/reports", "/settings"];
    for (const route of routes) {
      await page.goto(route);
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
      await expect(page.locator("html")).toHaveAttribute("lang", "te");
      const metrics = await page.evaluate(() => ({ document: document.documentElement.scrollWidth, viewport: window.innerWidth }));
      expect(metrics.document, `${route} at ${width}px`).toBeLessThanOrEqual(metrics.viewport);
      if (route === "/reports") {
        const chart = page.locator(".recharts-responsive-container").first();
        await expect(chart.locator("svg").first()).toBeVisible();
        expect((await chart.boundingBox())?.width ?? 0).toBeGreaterThan(160);
        if (width === 390 || width === 1440) await page.screenshot({ path: testInfo.outputPath(`reports-${width}.png`), fullPage: true });
      }
      if (route === "/dashboard" && (width === 390 || width === 1440)) {
        await page.screenshot({ path: testInfo.outputPath(`dashboard-${width}.png`), fullPage: true });
      }
      if (route === "/dashboard" && width < 1024) {
        const speak = page.getByRole("navigation").getByRole("link", { name: "మాట్లాడండి" });
        expect((await speak.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(44);
        const reports = page.getByRole("link", { name: "సాగు నివేదికలు చూడండి" });
        await reports.evaluate((element) => element.scrollIntoView({ block: "end", behavior: "instant" }));
        const safe = await reports.evaluate((element) => element.getBoundingClientRect().bottom <= (element.ownerDocument.querySelector(".farm-dock")?.getBoundingClientRect().top ?? 0));
        expect(safe).toBe(true);
      }
    }
    await page.getByRole("button", { name: "English", exact: true }).first().click();
  }
  await page.goto("/reports");
  await page.getByText("Show values", { exact: false }).first().click();
  await expect(page.getByRole("table", { name: "Daily feed consumption" })).toBeVisible();
  await page.getByLabel("Date range").selectOption("custom");
  await page.getByLabel("From date").fill("2020-01-01");
  await page.getByLabel("To date").fill("2020-01-02");
  await expect(page.getByTestId("reports-feed")).toHaveText("Not recorded");
  expect(browserErrors).toEqual([]);
});
