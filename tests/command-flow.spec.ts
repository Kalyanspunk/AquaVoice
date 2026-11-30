import { spawn, type ChildProcess } from "node:child_process";
import { generateKeyPairSync, randomUUID, sign } from "node:crypto";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { resolve } from "node:path";

import { expect, test, type Page } from "@playwright/test";

import { commandRequestSchema, commandView, type CommandSnapshot, type ModelCommand } from "../src/lib/ai/contracts";
import { advanceCommand, localDecision } from "../src/lib/ai/conversation";
import { executionRequestSchema, undoRequestSchema } from "../src/lib/commands/contracts";
import { farmDay } from "../src/lib/farm/dates";
import type { Activity } from "../src/types/farm";

test.use({ launchOptions: { args: ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream"] } });

const appOrigin = "http://127.0.0.1:3220";
const pond = { id: randomUUID(), name: "Pond 2" };
const user = { id: randomUUID(), email: "farmer@example.test", aud: "authenticated", role: "authenticated",
  app_metadata: { provider: "email" }, user_metadata: {}, created_at: "2026-11-01T00:00:00.000Z" };
let gateway: Server;
let app: ChildProcess;
let ledger: Activity[] = [];

// Production builds can inline the public Supabase address. Route that
// server-side traffic to the fixture as well as runtime-configured traffic.
const redirectSupabase = `
  const originalFetch = globalThis.fetch;
  globalThis.fetch = (input, init) => {
    const url = new URL(input instanceof Request ? input.url : input);
    if (url.hostname.endsWith(".supabase.co")) {
      const target = new URL(url.pathname + url.search, process.env.AQUAVOICE_TEST_GATEWAY);
      return originalFetch(input instanceof Request ? new Request(target, input) : target, init);
    }
    if (url.hostname === "api.openai.com") throw new Error("Use the local speech and command fixtures");
    return originalFetch(input, init);
  };
`;

test.beforeAll(async () => {
  test.setTimeout(35_000);
  const { publicKey, privateKey } = generateKeyPairSync("ec", { namedCurve: "prime256v1" });
  const jwk = { ...publicKey.export({ format: "jwk" }), kid: "aquavoice-test", alg: "ES256", use: "sig" };
  gateway = createServer((req, res) => {
    const path = req.url?.split("?")[0];
    let response: object;
    let code = 200;
    if (path === "/auth/v1/.well-known/jwks.json") response = { keys: [jwk] };
    else if (path === "/auth/v1/user") response = user;
    else if (path === "/auth/v1/token") {
      const encode = (value: object) => Buffer.from(JSON.stringify(value)).toString("base64url");
      const now = Math.floor(Date.now() / 1_000);
      const header = encode({ typ: "JWT", alg: "ES256", kid: jwk.kid });
      const payload = encode({ sub: user.id, aud: user.aud, role: user.role, exp: now + 3_600, iat: now,
        iss: "http://127.0.0.1:" + (gateway.address() as AddressInfo).port + "/auth/v1" });
      const unsigned = header + "." + payload;
      const signature = sign("sha256", Buffer.from(unsigned), { key: privateKey, dsaEncoding: "ieee-p1363" }).toString("base64url");
      response = { access_token: unsigned + "." + signature, refresh_token: "fake-refresh-token", token_type: "bearer", expires_in: 3_600, user };
    } else if (path === "/rest/v1/rpc/aq_workspace") {
      response = { language: "en", workspace: {
        farm: { name: "Command Test Farm", location: "Bhimavaram" },
        profile: { name: "Test Farmer" }, ponds: [{ ...pond, crop: {} }], activities: ledger,
      } };
    } else { code = 404; response = { message: "Unrecognized fixture request" }; }
    req.resume();
    res.writeHead(code, { "Content-Type": "application/json" });
    res.end(JSON.stringify(response));
  });
  await new Promise<void>((ready) => gateway.listen(0, "127.0.0.1", ready));
  const gatewayUrl = "http://127.0.0.1:" + (gateway.address() as AddressInfo).port;
  const preload = "data:text/javascript;base64," + Buffer.from(redirectSupabase).toString("base64");
  app = spawn(process.execPath, ["--import", preload, resolve("node_modules/next/dist/bin/next"), "start", "--hostname", "127.0.0.1", "--port", "3220"], {
    env: { ...process.env, NEXT_PUBLIC_SUPABASE_URL: gatewayUrl, AQUAVOICE_TEST_GATEWAY: gatewayUrl,
      NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_local_fixture_development_key",
      OPENAI_API_KEY: "sk-aquavoice_fixture_key_only_1234567890123456",
      AI_COMMAND_PROVIDER: "openai", OPENAI_COMMAND_MODEL: "gpt-4.1-mini", SPEECH_PROVIDER: "openai",
      OPENAI_TRANSCRIPTION_MODEL: "gpt-4o-mini-transcribe", AQUAVOICE_SITE_URL: appOrigin },
    stdio: "ignore", windowsHide: true,
  });
  await expect.poll(async () => {
    try { return (await fetch(appOrigin, { signal: AbortSignal.timeout(1_500) })).status; } catch { return 0; }
  }, { timeout: 25_000 }).toBe(200);
});

test.afterAll(async () => {
  app?.kill();
  if (gateway) await new Promise<void>((done) => { gateway.close(() => done()); gateway.closeAllConnections(); });
});

async function record(page: Page, control: string) {
  await page.getByRole("button", { name: control, exact: true }).click();
  await expect(page.getByRole("button", { name: "Stop recording", exact: true })).toBeVisible();
  await expect(page.getByRole("timer").or(page.getByLabel("Recording duration"))).toContainText("0:01");
  await page.getByRole("button", { name: "Stop recording", exact: true }).click();
  await page.getByRole("button", { name: "Transcribe recording", exact: true }).click();
}

test("signed-in Speak saves a corrected voice command once, recovers the result and updates the ledger", async ({ page }) => {
  test.setTimeout(60_000);
  await page.setViewportSize({ width: 390, height: 844 });
  const phrases = ["ట్వెంటీ ఫైవ్ కేజీ Starter ఫీడ్ వేశాను", "రెండవ చెరువులో", "25 kaadu 35 kg", "Avunu save cheyyi"];
  const model: ModelCommand[] = [
    { intent: "create_activity", activity_type: "feed", entities: [
      { field: "quantity", value: "ట్వెంటీ ఫైవ్ కేజీ" }, { field: "feed_type", value: "Starter" },
    ] },
    { intent: "clarify_command", entities: [{ field: "pond", value: "రెండవ చెరువులో" }] },
    { intent: "correct_pending_command", activity_type: null, entities: [{ field: "quantity", value: "35" }, { field: "unit", value: "kg" }] },
  ];
  const context = { ponds: [pond], today: farmDay(), now: new Date() };
  let uploads = 0;
  let turns = 0;
  let executions = 0;
  let undoneId: string | undefined;
  let snapshot: CommandSnapshot | null = null;
  await page.route("**/api/transcribe", async (route) => {
    const request = route.request();
    expect(request.postDataBuffer()?.length).toBeGreaterThan(100);
    expect(request.headers()["content-type"]).toMatch(/multipart\/form-data/);
    await route.fulfill({ json: { ok: true, result: {
      transcript: phrases[uploads++], provider: "fixture", processingMs: 5, requestId: request.headers()["x-aquavoice-request-id"],
    } } });
  });
  await page.route("**/api/commands", async (route) => {
    const request = commandRequestSchema.parse(route.request().postDataJSON());
    expect(request.revision).toBe(turns);
    expect(request.action.type === "interpret" ? request.action.transcript : "").toBe(phrases[turns]);
    snapshot = advanceCommand(request, snapshot, context, 15, localDecision(request, snapshot) ?? model[turns]);
    turns++;
    await route.fulfill({ json: { ok: true, view: commandView(snapshot) } });
  });
  await page.route("**/api/commands/execute", async (route) => {
    const ref = executionRequestSchema.parse(route.request().postDataJSON());
    expect(snapshot?.status).toBe("confirmed");
    expect(ref.revision).toBe(snapshot?.revision);
    const approved = snapshot?.preview?.activity;
    expect(ref.commandId).toBe(approved?.id);
    if (!approved) throw new Error("A confirmed execution requires a preview");
    executions++;
    if (!ledger.length) ledger = [{ ...approved, id: randomUUID(), occurredAt: approved.createdAt, timeSpecified: false }];
    await route.abort("timedout");
  });
  await page.route("**/api/commands/status", async (route) => {
    executionRequestSchema.parse(route.request().postDataJSON());
    const saved = ledger[0];
    if (!saved) { await route.fulfill({ json: { ok: true, state: "undone", activityId: undoneId } }); return; }
    await route.fulfill({ json: { ok: true, state: "already_saved", activity: saved,
      undoUntil: new Date(Date.now() + 300_000).toISOString() } });
  });
  await page.route("**/api/commands/undo", async (route) => {
    undoRequestSchema.parse(route.request().postDataJSON());
    undoneId = ledger[0]?.id;
    ledger = [];
    await route.fulfill({ json: { ok: true, state: "undone", activityId: undoneId } });
  });

  await page.goto(appOrigin + "/login");
  test.skip(!(await page.getByRole("button", { name: "Sign in", exact: true }).isEnabled()), "The production build needs public Supabase configuration");
  await page.getByLabel("Email address").fill(user.email);
  await page.getByLabel("Password", { exact: true }).fill("fixture-password");
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page).toHaveURL(/\/account\/dashboard$/);
  await page.goto(appOrigin + "/account/assistant");
  await record(page, "Start recording");
  await expect(page.getByRole("heading", { name: "Which pond?" })).toBeVisible();
  await record(page, "Speak your answer");
  await expect(page.getByText("25 kg", { exact: true })).toBeVisible();
  await record(page, "Speak a correction");
  await expect(page.getByText("35 kg", { exact: true })).toBeVisible();
  expect(ledger).toHaveLength(0);
  await record(page, "Record again");
  await expect(page.getByRole("heading", { name: "Activity already saved" })).toBeVisible();
  expect(ledger).toHaveLength(1);
  expect(ledger[0]).toMatchObject({ type: "feed", kg: 35, source: "voice", pondId: pond.id });
  expect(executions).toBe(1);
  expect(uploads).toBe(4);
  expect(turns).toBe(4);

  await page.getByRole("link", { name: "View activity", exact: true }).click();
  await expect(page.getByRole("dialog").getByText("Voice", { exact: true })).toBeVisible();
  await expect(page.getByRole("dialog").getByText("35 kg", { exact: true })).toBeVisible();
  await expect(page.getByRole("dialog").getByText("Starter", { exact: true })).toBeVisible();
  await page.goto(appOrigin + "/account/dashboard");
  await expect(page.getByTestId("dashboard-feed")).toContainText("35 kg");
  await page.goto(appOrigin + "/account/ponds/" + pond.id);
  await expect(page.getByText("35 kg", { exact: true }).first()).toBeVisible();
  await page.goto(appOrigin + "/account/reports");
  await expect(page.getByTestId("reports-feed")).toContainText("35 kg");
  await page.goto(appOrigin + "/account/assistant");
  await page.reload();
  await expect(page.getByRole("heading", { name: "Activity already saved" })).toBeVisible();
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Undo", exact: true }).click();
  await expect(page.getByText("Activity undone.", { exact: true })).toBeVisible();
  await page.goto(appOrigin + "/account/dashboard");
  await expect(page.getByTestId("dashboard-feed")).toHaveText("Not recorded");
  expect(ledger).toHaveLength(0);
  expect(executions).toBe(1);
});
