import { spawn, type ChildProcess } from "node:child_process";
import { generateKeyPairSync, randomUUID, sign } from "node:crypto";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { resolve } from "node:path";

import { expect, test, type Page } from "@playwright/test";

import { commandRequestSchema, commandView, type CommandSnapshot, type ModelCommand } from "../src/lib/ai/contracts";
import { advanceCommand, localDecision } from "../src/lib/ai/conversation";
import { executionRequestSchema, undoRequestSchema } from "../src/lib/commands/contracts";
import { farmDay, shiftDay } from "../src/lib/farm/dates";
import { ttsRequestSchema } from "../src/lib/speech/tts-contracts";
import type { Activity } from "../src/types/farm";

test.use({ launchOptions: { args: ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream"] } });

const appOrigin = "http://127.0.0.1:3220";
const farmId = randomUUID();
const pond = { id: randomUUID(), name: "Pond 2" };
const pondOne = { id: randomUUID(), name: "Pond 1" };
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
    if (url.hostname === "api.openai.com" || url.hostname === "api.sarvam.ai") throw new Error("Use the local speech and command fixtures");
    return originalFetch(input, init);
  };
`;

test.beforeAll(async () => {
  test.setTimeout(35_000);
  const { publicKey, privateKey } = generateKeyPairSync("ec", { namedCurve: "prime256v1" });
  const jwk = { ...publicKey.export({ format: "jwk" }), kid: "aquavoice-test", alg: "ES256", use: "sig" };
  gateway = createServer((req, res) => {
    const url = new URL(req.url ?? "/", "http://127.0.0.1");
    const path = url.pathname;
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
        profile: { name: "Test Farmer" }, ponds: [{ ...pond, crop: {} }, { ...pondOne, crop: {} }], activities: ledger,
      } };
    } else if (path === "/rest/v1/farms") response = [{ id: farmId, name: "Command Test Farm" }];
    else if (path === "/rest/v1/ponds") response = [pondOne, pond].map(item => ({ ...item, status: "active" }));
    else if (path === "/rest/v1/crop_cycles") response = [];
    else if (path === "/rest/v1/aq_activity_records") {
      const pondFilter = url.searchParams.get("payload->>pondId")?.slice(3);
      const boundaries = url.searchParams.getAll("occurred_at");
      response = ledger.filter(row => (!pondFilter || row.pondId === pondFilter) &&
        boundaries.every(boundary => boundary.startsWith("gte.") ? Date.parse(row.createdAt) >= Date.parse(boundary.slice(4))
          : Date.parse(row.createdAt) < Date.parse(boundary.slice(3)))).map(payload => ({ payload }));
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
      OPENAI_TRANSCRIPTION_MODEL: "gpt-4o-mini-transcribe", AQUAVOICE_SITE_URL: appOrigin,
      TTS_PROVIDER: "sarvam", SARVAM_API_KEY: "fixture", AQUAVOICE_EXECUTION_SECRET: "e".repeat(64) },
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

function silentWav() {
  const sampleRate = 8_000;
  const audio = Buffer.alloc(44 + sampleRate * 2);
  audio.write("RIFF", 0);
  audio.writeUInt32LE(audio.length - 8, 4);
  audio.write("WAVEfmt ", 8);
  audio.writeUInt32LE(16, 16);
  audio.writeUInt16LE(1, 20);
  audio.writeUInt16LE(1, 22);
  audio.writeUInt32LE(sampleRate, 24);
  audio.writeUInt32LE(sampleRate * 2, 28);
  audio.writeUInt16LE(2, 32);
  audio.writeUInt16LE(16, 34);
  audio.write("data", 36);
  audio.writeUInt32LE(audio.length - 44, 40);
  return audio;
}

test("signed-in Speak saves a corrected voice command once, recovers the result and updates the ledger", async ({ page }) => {
  test.setTimeout(60_000);
  await page.setViewportSize({ width: 390, height: 844 });
  const phrases = ["ట్వెంటీ ఫైవ్ కేజీ Starter ఫీడ్ వేశాను", "రెండవ చెరువులో", "25 kaadu 35 kg", "అవును, సేవ్ చేయండి."];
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

test("spoken reports keep follow-up scope, pause for the microphone, and recover blocked or failed audio", async ({ page }) => {
  test.setTimeout(60_000);
  await page.setViewportSize({ width: 360, height: 800 });
  const today = farmDay();
  const yesterday = shiftDay(today, -1);
  ledger = [ [pondOne.id, 55, today], [pond.id, 45, today], [pond.id, 40, yesterday] ].map(([pondId, kg, date]) => {
    const time = String(date) + "T04:00:00.000Z";
    return { type: "feed", source: "voice", id: randomUUID(), pondId: String(pondId), kg: Number(kg), date: String(date),
      occurredAt: time, timeSpecified: true, createdAt: time, notes: "" };
  });
  await page.addInitScript(() => {
    localStorage.setItem("aquavoice:device-voice", JSON.stringify({ autoplay: true, language: "en" }));
    const trace: string[] = [];
    let first = true;
    HTMLMediaElement.prototype.play = function () {
      if (first) {
        first = false;
        trace.push("blocked");
        return Promise.reject(new DOMException("Test autoplay restriction", "NotAllowedError"));
      }
      trace.push("play");
      this.dispatchEvent(new Event("playing"));
      return Promise.resolve();
    };
    HTMLMediaElement.prototype.pause = function () {
      trace.push("pause");
      this.dispatchEvent(new Event("pause"));
    };
    HTMLMediaElement.prototype.load = function () {};
    const original = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
    navigator.mediaDevices.getUserMedia = async constraints => { trace.push("microphone"); return original(constraints); };
    Object.defineProperty(window, "aquaAudioTrace", { value: trace });
    Object.defineProperty(window.speechSynthesis, "getVoices", { value: () => [] });
  });
  let current: CommandSnapshot | null = null;
  let recorded = 0;
  let synthesized = 0;
  let saveCalls = 0;
  let releaseAudio: (() => void) | undefined;
  let lateAudioFinished = false;
  const phrases = ["Ee roju total feed entha?", "Mari Pond 2?", "Ninna?", "Ninna?"];
  const context = { ponds: [pondOne, pond], today, now: new Date() };
  await page.route("**/api/transcribe", async route => {
    await route.fulfill({ json: { ok: true, result: { transcript: phrases[recorded++], provider: "fixture", processingMs: 2,
      requestId: route.request().headers()["x-aquavoice-request-id"] } } });
  });
  await page.route("**/api/commands", async route => {
    const request = commandRequestSchema.parse(route.request().postDataJSON());
    const decision = localDecision(request, current, context.ponds) ?? {
      intent: "query_farm_data", query_type: "feed_total", entities: [{ field: "date_range", value: "Ee roju" }],
    };
    current = advanceCommand(request, current, context, 15, decision);
    await route.fulfill({ json: { ok: true, view: commandView(current) } });
  });
  await page.route("**/api/commands/execute", async route => { saveCalls++; await route.abort(); });
  await page.route("**/api/tts", async route => {
    const request = ttsRequestSchema.parse(route.request().postDataJSON());
    expect("ticket" in request).toBe(true);
    synthesized++;
    if (synthesized === 3) { await route.fulfill({ status: 503, json: { ok: false, code: "provider" } }); return; }
    if (synthesized === 4) {
      await new Promise<void>(resolve => { releaseAudio = resolve; });
      await route.fulfill({ contentType: "audio/wav", body: silentWav() }).catch(() => {});
      lateAudioFinished = true;
      return;
    }
    await route.fulfill({ contentType: "audio/wav", body: silentWav() });
  });

  await page.goto(appOrigin + "/login");
  await page.getByLabel("Email address").fill(user.email);
  await page.getByLabel("Password", { exact: true }).fill("fixture-password");
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page).toHaveURL(/\/account\/dashboard$/);
  await page.goto(appOrigin + "/account/assistant");
  await record(page, "Start recording");
  await expect(page.getByRole("heading", { name: "Recorded feed", exact: true })).toBeVisible();
  const visibleTotal = (value: string) => page.getByText(value, { exact: true }).filter({ visible: true });
  await expect(visibleTotal("100 kg")).toBeVisible();
  await expect(page.getByText("Tap Play response to hear the assistant.")).toBeVisible();
  await page.getByRole("button", { name: "Play response", exact: true }).click();
  await page.getByRole("button", { name: "Pause", exact: true }).click();
  await page.getByRole("button", { name: "Resume", exact: true }).click();
  await expect(page.getByRole("button", { name: "Pause", exact: true })).toBeVisible();
  expect(synthesized).toBe(1);
  await record(page, "Record again");
  await expect(visibleTotal("45 kg")).toBeVisible();
  await expect(page.getByRole("button", { name: "Pause", exact: true })).toBeVisible();
  const sequence = await page.evaluate(() => (window as typeof window & { aquaAudioTrace: string[] }).aquaAudioTrace);
  expect(sequence.slice(sequence.lastIndexOf("microphone") - 1, sequence.lastIndexOf("microphone") + 1)).toEqual(["pause", "microphone"]);
  await record(page, "Record again");
  await expect(visibleTotal("40 kg")).toBeVisible();
  await expect(page.getByText("A suitable voice is unavailable. You can read the response here.")).toBeVisible();
  await record(page, "Record again");
  await expect.poll(() => Boolean(releaseAudio)).toBe(true);
  const readTrace = () => page.evaluate(() => (window as typeof window & { aquaAudioTrace: string[] }).aquaAudioTrace);
  const played = (await readTrace()).filter(event => event === "play").length;
  await page.getByRole("button", { name: "Record again", exact: true }).click();
  await expect(page.getByRole("button", { name: "Stop recording", exact: true })).toBeVisible();
  releaseAudio?.();
  await expect.poll(() => lateAudioFinished).toBe(true);
  expect((await readTrace()).filter(event => event === "play")).toHaveLength(played);
  await page.getByRole("button", { name: "Stop recording", exact: true }).click();
  expect(saveCalls).toBe(0);
  expect(ledger).toHaveLength(3);
  const reportLink = page.getByRole("link", { name: "View full report" });
  await expect(reportLink).toHaveAttribute("href", "/account/reports?from=" + yesterday + "&to=" + yesterday + "&pond=" + pond.id);
  await reportLink.click();
  await expect(page.getByTestId("reports-feed")).toHaveText("40 kg");
  ledger = [];
});


test("time recovery and corrected multi-activity text leave the dashboard unchanged until confirmation", async ({ page }) => {
  test.setTimeout(50_000);
  await page.setViewportSize({ width: 390, height: 844 });
  ledger = [];
  const first = "Pond 2 at 25:30 20 kg feed vesanu.";
  const batch = "Pond 2 lo 20 kg feed vesanu. Pond 1 lo 7 kg feed vesanu. ఈ వివరాలన్నీ వేరే వేరుగా రికార్డులుగా గుర్తించి.";
  const single = "ఈరోజు సాయంత్రం Pond 2 lo 35 kg feed vesanu.";
  const context = { ponds: [pondOne, pond], today: farmDay(), now: new Date() };
  let snapshot: CommandSnapshot | null = null;
  let executions = 0;
  await page.route("**/api/transcribe", async route => {
    await route.fulfill({ json: { ok: true, result: { transcript: first, provider: "fixture", processingMs: 2,
      requestId: route.request().headers()["x-aquavoice-request-id"] } } });
  });
  await page.route("**/api/commands", async route => {
    const request = commandRequestSchema.parse(route.request().postDataJSON());
    let model = localDecision(request, snapshot, context.ponds);
    if (request.action.type === "interpret" && (request.action.transcript === batch || request.action.transcript === single)) {
      expect(request.action.replaceDraft).toBe(true);
    }
    if (!model && request.action.type === "interpret") {
      const isFirst = request.action.transcript === first;
      model = { intent: "create_activity", activity_type: "feed", entities: [
        { field: "pond", value: "Pond 2" }, { field: "unit", value: "kg" },
        { field: "quantity", value: isFirst ? "20" : "35" }, { field: "time", value: isFirst ? "25:30" : "ఈరోజు సాయంత్రం" },
      ] };
    }
    snapshot = advanceCommand(request, snapshot, context, 15, model);
    await route.fulfill({ json: { ok: true, view: commandView(snapshot) } });
  });
  await page.route("**/api/commands/execute", async route => {
    const request = executionRequestSchema.parse(route.request().postDataJSON());
    const approved = snapshot?.preview?.activity;
    expect(snapshot?.status).toBe("confirmed");
    expect(request.commandId).toBe(approved?.id);
    if (!approved) throw new Error("Missing confirmed preview");
    executions++;
    const entry: Activity = { ...approved, id: randomUUID(), occurredAt: approved.createdAt, timeSpecified: false };
    ledger = [entry];
    await route.fulfill({ json: { ok: true, state: "saved", activity: entry, undoUntil: null } });
  });

  await page.goto(appOrigin + "/login");
  await page.getByLabel("Email address").fill(user.email);
  await page.getByLabel("Password", { exact: true }).fill("fixture-password");
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page.getByTestId("dashboard-feed")).toHaveText("Not recorded");
  await page.getByRole("link", { name: "Speak", exact: true }).filter({ visible: true }).click();
  await record(page, "Start recording");
  await expect(page.getByRole("heading", { name: "Say a time like 6 PM, or continue without a time." })).toBeVisible();
  await page.getByRole("button", { name: "Continue without time" }).click();
  await expect(page.getByRole("heading", { name: "Review the draft" })).toBeVisible();
  await expect(page.getByText("20 kg", { exact: true })).toBeVisible();
  expect(executions).toBe(0);

  await page.getByRole("button", { name: "Correct text" }).click();
  const corrected = page.getByRole("textbox", { name: "Corrected transcript" });
  await corrected.fill(batch);
  await page.getByRole("button", { name: "Understand corrected text" }).click();
  await expect(page.getByRole("heading", { name: /Record one activity at a time/ })).toBeVisible();
  await expect(page.getByRole("button", { name: "Confirm draft" })).toHaveCount(0);
  expect(ledger).toHaveLength(0);

  await corrected.fill(single);
  await page.getByRole("button", { name: "Understand corrected text" }).click();
  await expect(page.getByRole("heading", { name: "Review the draft" })).toBeVisible();
  await expect(page.getByText("35 kg", { exact: true })).toBeVisible();
  expect(ledger).toHaveLength(0);
  await page.getByRole("button", { name: "Confirm draft" }).click();
  await expect(page.getByRole("heading", { name: "Activity saved", exact: true })).toBeVisible();
  await page.getByRole("link", { name: "Home", exact: true }).filter({ visible: true }).click();
  await expect(page.getByTestId("dashboard-feed")).toHaveText("35 kg");
  await page.reload();
  await expect(page.getByTestId("dashboard-feed")).toHaveText("35 kg");
  expect(ledger).toHaveLength(1);
  expect(executions).toBe(1);
  ledger = [];
});
