import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";

import { advanceCommand, localDecision } from "../src/lib/ai/conversation";
import type { CommandRequest, CommandSnapshot, ModelCommand } from "../src/lib/ai/contracts";
import { resolveRange } from "../src/lib/ai/normalize";
import { buildReport } from "../src/lib/queries/report";
import { createReportHandler } from "../src/lib/queries/endpoint";
import { reportQuerySchema, reportResponseSchema, reportSchema, type ReportQuery } from "../src/lib/queries/contracts";
import { queryBounds } from "../src/lib/queries/range";
import { chooseDeviceVoice, playbackError } from "../src/lib/speech/playback";
import { voicePhrases } from "../src/lib/speech/tts-contracts";
import { createTtsHandler } from "../src/lib/speech/tts-endpoint";
import { sarvamProvider } from "../src/lib/speech/tts-provider";
import { signSpeech, verifySpeech } from "../src/lib/speech/tts-ticket";
import type { Activity } from "../src/types/farm";

const a = { id: randomUUID(), name: "Pond 1", active: true };
const b = { id: randomUUID(), name: "Pond 2", active: true };
const c = { id: randomUUID(), name: "Pond 3", active: false };
const d = { id: randomUUID(), name: "Pond 4", active: false };
const range = { from: "2026-11-23", to: "2026-11-29" };
const today = new Date("2026-11-29T18:30:00Z");
const farm = { id: randomUUID(), name: "Test Farm" };
const account = randomUUID();
const conversationId = randomUUID();
const secret = "test-key-only";
type NewActivity = { [T in Activity["type"]]: Omit<Extract<Activity, { type: T }>, "id" | "notes" | "createdAt" | "date"> }[Activity["type"]];
function activity(fields: NewActivity, day = "2026-11-26"): Activity {
  return { id: randomUUID(), date: day, notes: "", createdAt: day + "T01:00:00.000Z", ...fields };
}
const feed = [activity({ type: "feed", pondId: a.id, kg: 45 }), activity({ type: "feed", pondId: b.id, kg: 45 }),
  activity({ type: "feed", pondId: c.id, kg: 10 })];
const expenses = [activity({ type: "expense", pondId: null, category: "fuel", inr: 12500.1 }),
  activity({ type: "expense", pondId: a.id, category: "power", inr: 0.2 })];
const sales = [activity({ type: "sales", pondId: b.id, inr: 30_000, kg: 75 })];
const mortality = [activity({ type: "mortality", pondId: a.id, count: 0 }), activity({ type: "mortality", pondId: b.id, count: 7 })];
const water = [activity({ type: "water", pondId: a.id, ph: 7.8, salinity: 17, timeSpecified: true, occurredAt: "2026-11-28T05:30:00.000Z" }, "2026-11-28"),
  activity({ type: "water", pondId: a.id, oxygen: 0, temperature: 29, timeSpecified: true, occurredAt: "2026-11-29T04:30:00.000Z" }, "2026-11-29"),
  activity({ type: "water", pondId: b.id, salinity: 22 })];
const all = [...feed, ...expenses, ...sales, ...mortality, ...water];
const input = (records: Activity[]) => ({ farm: farm.name, ponds: [a, b, c, d], records });
const report = (query: ReportQuery, records: Activity[], language: "en" | "te" = "en") => reportSchema.parse(buildReport(query, input(records), language));

test("aggregates all report kinds with paise accuracy, period differences and tied ponds", () => {
  const feedReport = report({ type: "feed_by_pond", range }, feed);
  assert.equal(feedReport.rows[0].value, 100);
  assert.deepEqual(feedReport.groups[0].rows.map(r => r.rank ?? null), ["highest", "highest", "lowest", null]);
  const difference = buildReport({ type: "feed_total", range, compareRange: { from: "2026-11-16", to: "2026-11-22" } },
    { ...input(feed), comparison: [activity({ type: "feed", pondId: a.id, kg: 25 }, "2026-11-20")] }, "en");
  assert.deepEqual(difference.rows.map(r => r.value), [100, 25, 75]);
  assert.equal(report({ type: "expense_total", range }, expenses).rows[0].value, 12500.3);
  assert.equal(report({ type: "expense_total", farmOnly: true, range }, expenses.slice(0, 1)).rows[0].value, 12500.1);
  assert.equal(report({ type: "expense_by_category", range }, expenses).groups[0].rows.find(r => r.rank === "highest")?.value, 12500.1);
  assert.deepEqual(report({ type: "sales_total", range }, sales).rows.map(r => r.value), [30000, 75, 400]);
  assert.equal(report({ type: "mortality_total", range }, mortality).rows[0].value, 7);
  assert.equal(report({ type: "mortality_total", range, pondId: a.id }, mortality.slice(0, 1)).rows[0].value, 0);
  const summaries = ["farm_summary", "daily_summary", "weekly_summary", "monthly_summary"] as const;
  for (const type of summaries) {
    assert.deepEqual(report({ type, range }, all).rows.map(r => r.value), [100, 12500.3, 7, 30000, 75, 17499.7, 11, 2]);
  }
  const pond = report({ type: "pond_summary", range, pondId: a.id }, all.filter(r => r.pondId === a.id));
  assert.equal(pond.rows[0].value, 45);
  assert.equal(pond.rows[5].value, null);
  const comparison = report({ type: "pond_comparison", range, pondId: a.id, otherPondId: b.id }, feed);
  assert.deepEqual(comparison.rows.map(row => [row.value, row.rank]), [[45, "both"], [45, "both"]]);
});

test("reports use per-measurement timestamps and preserve zero, missing values, units and localization", () => {
  const latest = report({ type: "latest_water_reading", pondId: a.id }, water.slice(0, 2), "te");
  assert.deepEqual(latest.rows.map(({ value, date }) => [value, date ?? null]),
    [[7.8, "2026-11-28"], [0, "2026-11-29"], [29, "2026-11-29"], [17, "2026-11-28"], [null, null]]);
  assert.match(latest.speech.te, /0 మిల్లీగ్రాములు/);
  assert.match(latest.speech.en, /0 milligrams per litre/);
  assert.match(latest.speech.te, /నమోదు కాలేదు/);
  assert.match(report({ type: "expense_total", range }, expenses, "te").speech.en, /12,500\.3 rupees/);
  assert.match(report({ type: "feed_total", range, pondId: d.id }, []).speech.en, /No relevant records were entered/);
  assert.equal(report({ type: "feed_total", range, pondId: d.id }, []).rows[0].value, null);
  const comparison = report({ type: "pond_comparison", range, pondId: a.id, otherPondId: b.id, measurement: "salinity" }, water);
  assert.deepEqual(comparison.rows.map(r => r.value), [17, 22]);
  assert.deepEqual(report({ type: "water_quality_history", range, pondId: a.id, measurement: "ph" }, water.slice(0, 2)).groups[0].rows.map(r => r.value), [7.8]);
  const history = report({ type: "activity_history", range }, Array.from({ length: 23 }, () => activity({ type: "note", pondId: null })));
  assert.equal(history.groups[0].rows.length, 20);
  assert.equal(history.nextPage, 1);
});

test("uses Monday weeks, IST inclusive start and exclusive end, and rejects ambiguous or oversized ranges", () => {
  assert.deepEqual(resolveRange("last month", "2024-03-01"), { from: "2024-02-01", to: "2024-02-29" });
  assert.deepEqual(resolveRange("గత నెల", "2026-11-30"), { from: "2026-10-01", to: "2026-10-31" });
  assert.deepEqual(resolveRange("this week", "2026-11-30"), { from: "2026-11-30", to: "2026-11-30" });
  assert.equal(resolveRange("9/10/2026", "2026-11-30"), undefined);
  assert.deepEqual(queryBounds({ type: "feed_total", range: { from: "2026-11-30", to: "2026-11-30" } }, today).first,
    { start: "2026-11-30T00:00:00+05:30", end: "2026-12-01T00:00:00+05:30" });
  assert.throws(() => queryBounds({ type: "feed_total", range: { from: "2026-01-01", to: "2026-11-30" } }, today), { code: "date_range" });
  assert.throws(() => queryBounds({ type: "feed_total", range: { from: "2026-12-01", to: "2026-12-01" } }, today), { code: "date_range" });
});

test("report follow-ups change pond and date separately and cannot approve a draft", () => {
  const context = { now: today, today: "2026-11-30", ponds: [a, b] };
  function next(transcript: string, previous: CommandSnapshot | null, model?: ModelCommand) {
    const request: CommandRequest = { action: { type: "interpret", transcript }, requestId: randomUUID(),
      conversationId, revision: previous?.revision ?? 0, pendingId: previous?.pending?.id ?? null, language: "te" };
    return advanceCommand(request, previous, context, 15, localDecision(request, previous, [a, b]) ?? model);
  }
  const initial = next("Ee roju total feed entha?", null,
    { intent: "query_farm_data", query_type: "feed_total", entities: [{ field: "date_range", value: "Ee roju" }] });
  const scoped = next("Mari Pond 2?", initial);
  assert.equal(scoped.query?.pond?.id, b.id);
  assert.equal(scoped.query?.from, "2026-11-30");
  const yesterday = next("Ninna?", scoped);
  assert.equal(yesterday.query?.pond?.id, b.id);
  assert.equal(yesterday.query?.from, "2026-11-29");
  assert.equal(yesterday.query?.type, "feed_total");
  const yes = next("Avunu", yesterday);
  assert.equal(yes.query, null);
  assert.equal(yes.preview, null);
  assert.notEqual(yes.status, "confirmed");
  const allPonds = next("What about whole farm?", yesterday);
  assert.equal(allPonds.query?.pond, null);
  const ambiguous = next("Pond 1 feed today or yesterday?", null, { intent: "query_farm_data", query_type: "feed_total",
    entities: [{ field: "pond", value: "Pond 1" }, { field: "date_range", value: "today" }] });
  assert.equal(ambiguous.status, "clarification_required");
});

const url = "http://localhost:3000";
const envelope = (query: object, extra: object = {}) => ({ query, conversationId, requestId: randomUUID(), language: "en", ...extra });
const post = (path: string, body: unknown, origin = url) => new Request(url + path, { method: "POST",
  headers: { "Content-Type": "application/json", origin }, body: JSON.stringify(body) });

test("query route is read-only, scoped, bounded and returns validated private results", async () => {
  let reads = 0;
  let loggedIn = false;
  const handler = createReportHandler({ now: () => today, origin: () => url, limit: () => true,
    getSession: async () => loggedIn ? { accountId: account, farm, ponds: [a, b, c, d],
      read: async (query, bounds) => { reads++; assert.equal(query.type, "feed_total"); assert.ok(bounds?.end); return feed; } } : null });
  const query = { type: "feed_total", range };
  assert.equal((await handler(post("/api/commands/query", envelope(query)))).status, 401);
  loggedIn = true;
  assert.equal((await handler(post("/api/commands/query", envelope(query), "http://other.test"))).status, 403);
  assert.equal((await handler(post("/api/commands/query", envelope({ ...query, sql: "select *" })))).status, 400);
  assert.equal((await handler(post("/api/commands/query", envelope(query, { farmId: randomUUID() })))).status, 403);
  assert.equal((await handler(post("/api/commands/query", envelope({ ...query, pondId: randomUUID() })))).status, 403);
  assert.equal((await handler(post("/api/commands/query", envelope({ type: "pond_comparison", pondId: a.id, otherPondId: randomUUID(), range })))).status, 403);
  assert.equal((await handler(post("/api/commands/query", envelope({ ...query, range: { from: "2024-01-01", to: "2026-11-29" } })))).status, 422);
  assert.equal(reads, 0);
  const response = await handler(post("/api/commands/query", envelope(query)));
  assert.match(response.headers.get("Cache-Control") ?? "", /no-store/);
  const result = reportResponseSchema.parse(await response.json());
  assert.ok(result.ok);
  assert.equal(result.report.rows[0].value, 100);
  assert.equal(reads, 1);
  assert.equal(reportQuerySchema.safeParse({ type: "mortality_total", range, category: "fuel" }).success, false);
});

function wav() {
  const payload = Buffer.alloc(44);
  payload.write("RIFF");
  payload.write("WAVE", 8);
  return payload;
}

test("TTS verifies session, text scope, language, expiration and rate before provider calls", async () => {
  let signedIn: string | null = null;
  let calls = 0;
  let allowed = true;
  const ticket = signSpeech(account, { en: "Recorded feed 100 kilograms.", te: "నమోదైన మేత 100 కిలోలు." }, secret)!;
  const stale = signSpeech(account, voicePhrases.test, secret, Date.now() - 16 * 60_000)!;
  const handler = createTtsHandler({ origin: () => url, getAccount: async () => signedIn,
    getService: () => ({ secret, speaker: "priya", provider: { synthesize: async (text, language, voice) => {
      calls++;
      assert.equal(text, "నమోదైన మేత 100 కిలోలు.");
      assert.equal(language, "te");
      assert.equal(voice, "ratan");
      return Uint8Array.from(wav());
    } } }), rateLimit: () => allowed });
  const input = { language: "te", speaker: "ratan", requestId: randomUUID() };
  assert.equal((await handler(post("/api/tts", { ...input, ticket }))).status, 401);
  signedIn = randomUUID();
  assert.equal((await handler(post("/api/tts", { ...input, ticket }))).status, 409);
  signedIn = account;
  assert.equal((await handler(post("/api/tts", { ...input, text: "Unrestricted" }))).status, 400);
  assert.equal((await handler(post("/api/tts", { ...input, ticket: stale }))).status, 409);
  assert.equal((await handler(post("/api/tts", { ...input, language: "fr", ticket }))).status, 400);
  assert.equal((await handler(post("/api/tts", { ...input, speaker: "unknown", ticket }))).status, 400);
  assert.equal(verifySpeech("x." + ticket.split(".")[1], account, secret), undefined);
  allowed = false;
  assert.equal((await handler(post("/api/tts", { ...input, ticket }))).status, 429);
  assert.equal(calls, 0);
  allowed = true;
  const response = await handler(post("/api/tts", { ...input, ticket }));
  assert.equal(response.headers.get("content-type"), "audio/wav");
  assert.match(response.headers.get("cache-control") ?? "", /no-store/);
  assert.equal((await response.arrayBuffer()).byteLength, 44);
  assert.equal(calls, 1);
});

test("Sarvam validation handles bounded media, provider failures and browser voice privacy", async () => {
  const signal = AbortSignal.timeout(1000);
  const mock: typeof fetch = async (url, init) => {
    assert.equal(url, "https://api.sarvam.ai/text-to-speech");
    assert.equal(new Headers(init?.headers).get("api-subscription-key"), "fixture");
    assert.deepEqual(JSON.parse(String(init?.body)), { text: "Telugu", language_code: "te-IN", model: "bulbul:v3", speaker: "priya", output_audio_codec: "wav" });
    return Response.json({ request_id: "fixture", audios: [wav().toString("base64")] });
  };
  assert.equal((await sarvamProvider("fixture", mock).synthesize("Telugu", "te", "priya", signal)).length, 44);
  await assert.rejects(sarvamProvider("fixture", async () => Response.json({ problem: true }, { status: 429 }))
    .synthesize("Telugu", "te", "priya", signal), { code: "limited" });
  await assert.rejects(sarvamProvider("fixture", async () => Response.json({ request_id: "fixture", audios: [Buffer.alloc(44).toString("base64")] }))
    .synthesize("Telugu", "te", "priya", signal), { code: "provider" });
  const stalled = createTtsHandler({ getAccount: async () => account, getService: () => ({ secret, speaker: "priya",
    provider: { synthesize: () => new Promise(() => {}) } }), timeoutMs: 15 });
  const keepTimer = setTimeout(() => {}, 40);
  try { assert.equal((await stalled(post("/api/tts", { phrase: "test", language: "en", requestId: randomUUID() }))).status, 504); }
  finally { clearTimeout(keepTimer); }
  const english = { lang: "en-IN", localService: true, default: false };
  assert.equal(chooseDeviceVoice([english, { lang: "te-IN", localService: false, default: true }], "te"), undefined);
  assert.equal(chooseDeviceVoice([{ lang: "en-US", localService: true, default: true }, english], "en"), english);
  assert.equal(playbackError(new DOMException("blocked", "NotAllowedError")), "blocked");
});
