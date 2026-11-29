import { expect, test } from "@playwright/test";

test("unauthenticated browsers cannot open any account screen", async ({ page }) => {
  for (const path of ["/account", "/account/dashboard", "/account/onboarding", "/account/ponds", "/account/activities", "/account/reports", "/account/settings"]) {
    await page.goto(path);
    await expect(page).toHaveURL(/\/login\?status=session$/);
    await expect(page.getByRole("heading", { name: "Sign in" })).toBeVisible();
  }
  await expect(page.getByText("Sign in to continue to your farm.")).toBeVisible();
  await page.getByRole("button", { name: "తెలుగు", exact: true }).click();
  await expect(page.getByRole("heading", { name: "సైన్ ఇన్ చేయండి" })).toBeVisible();
});

test("auth links are reachable and the callback ignores external redirect parameters", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("link", { name: "Sign in", exact: true }).click();
  await page.getByRole("link", { name: "Create an account" }).click();
  await expect(page.getByRole("heading", { name: "Create an account" })).toBeVisible();
  await page.getByRole("link", { name: "Sign in", exact: true }).click();
  await page.getByRole("link", { name: "Forgot password" }).click();
  await expect(page.getByRole("heading", { name: "Forgot password" })).toBeVisible();
  const result = await page.request.get("/auth/confirm?next=https%3A%2F%2Fexample.com", { maxRedirects: 0 });
  expect(result.status()).toBe(303);
  expect(new URL(result.headers().location).pathname).toBe("/login");
  expect(new URL(result.headers().location).hostname).not.toBe("example.com");
  expect(result.headers()["cache-control"]).toContain("no-store");
});

test("signup shows the field that failed validation and keeps the email for correction", async ({ page }) => {
  await page.goto("/signup");
  const submit = page.getByRole("button", { name: "Create an account" });
  test.skip(!(await submit.isEnabled()), "Signup validation requires the public Supabase configuration");
  const email = page.getByLabel("Email address");
  await email.fill("farmer@example");
  await page.getByLabel("Password").fill("LocalTest123!");
  await submit.click();
  await expect(email).toHaveAttribute("aria-invalid", "true");
  await expect(email).toHaveAccessibleDescription("Enter a valid email address.");
  await expect(email).toHaveValue("farmer@example");
});
