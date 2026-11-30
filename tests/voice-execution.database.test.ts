import assert from "node:assert/strict";
import { createHmac, randomUUID } from "node:crypto";
import test from "node:test";

import { executionRequestSchema, executionResponseSchema, type ExecutionOperation } from "../src/lib/commands/contracts";
import { createExecutionHandler } from "../src/lib/commands/execution";
import { dashboardMetrics, filterActivities, latestWater } from "../src/lib/farm/data";
import { workspaceResultSchema } from "../src/lib/farm/repository";
import { dailySeries } from "../src/lib/farm/reports";
import { accountActivitySchema } from "../src/lib/farm/schemas";
import { createReportHandler } from "../src/lib/queries/endpoint";
import { reportResponseSchema } from "../src/lib/queries/contracts";
import { migrateTestDatabase } from "./postgres";

test("voice command migration enforces confirmed writes, tenant scope, idempotency and audited Undo", async (t) => {
  const db = await migrateTestDatabase();
  const user = randomUUID(), farmerB = randomUUID();
  const pond = randomUUID(), pondB = randomUUID(), otherPond = randomUUID();
  const secret = "ab".repeat(32);
  const date = "2025-08-09";
  const initialTime = "2025-08-09T03:00:00.000Z";
  let farm: string, farmB: string;

  async function admin() { await db.exec("reset role"); }
  async function as(owner: string | null) {
    await admin();
    await db.query("select set_config('request.jwt.claim.sub',$1,false)", [owner ?? ""]);
    await db.exec(owner ? "set role authenticated" : "set role anon");
  }
  async function onboard(owner: string, first: string, spare?: string) {
    await as(owner);
    const ponds = [first, spare].filter(Boolean).map((id, index) => ({
      id, name: "Pond " + (index + 1), crop: { species: "vannamei", stockedOn: "2025-07-01" },
    }));
    const { rows } = await db.query<{ id: string }>("select public.aq_onboard($1::jsonb, 'te') id", [
      JSON.stringify({ profile: { name: "Farmer" }, farm: { name: "Voice Test Farm", location: "Bhimavaram" }, ponds }),
    ]);
    return rows[0].id;
  }
  async function workspace() {
    const { rows } = await db.query<{ value: unknown }>("select public.aq_workspace() value");
    const result = workspaceResultSchema.parse(rows[0].value).workspace;
    assert.ok(result);
    return result;
  }
  function activity(fields: object) {
    return { id: randomUUID(), source: "voice", pondId: pond, date, createdAt: initialTime, notes: "", ...fields };
  }
  async function stage(fields: object, options: {
    time?: string; state?: string; revision?: number; expiry?: Date; forged?: boolean; scope?: string;
  } = {}) {
    const draft = activity(fields);
    const conversationId = randomUUID();
    const revision = options.revision ?? 1;
    const data = { revision, expiresAt: (options.expiry ?? new Date(Date.now() + 10 * 60_000)).toISOString(),
      status: options.state ?? "confirmed", pending: null, replacement: null, query: null, question: null, notice: null,
      preview: { activity: draft, pond: draft.pondId ? { id: draft.pondId, name: "Pond 1" } : null, time: options.time, dateDefaulted: false },
    };
    const payload = JSON.stringify(data);
    const mac = createHmac("sha256", options.forged ? "invalid-signing-key" : secret)
      .update(["aquavoice-command-v1", user, options.scope ?? farm, conversationId, payload].join("\n")).digest("base64url");
    await admin();
    await db.query("insert into aquavoice_private.command_conversations (farm_id,user_id,conversation_id,revision,snapshot,expires_at) values ($1,$2,$3,$4,$5,clock_timestamp() + interval '15 minutes')",
      [farm, user, conversationId, revision, mac + "." + payload]);
    await as(user);
    return executionRequestSchema.parse({ conversationId, commandId: draft.id, revision, requestId: randomUUID() });
  }
  type Reference = Awaited<ReturnType<typeof stage>>;
  async function rpc(operation: ExecutionOperation, item: Reference): Promise<unknown> {
    const { rows } = await db.query<{ value: unknown }>("select public.aq_voice_execution($1,$2,$3,$4,$5) value", [
      item.conversationId, item.commandId, item.revision, item.requestId, operation,
    ]);
    return rows[0].value;
  }
  async function execute(item: Reference) { return executionResponseSchema.parse(await rpc("execute", item)); }
  function okActivity(result: Awaited<ReturnType<typeof execute>>) {
    assert.ok(result.ok && "activity" in result, JSON.stringify(result));
    return result.activity;
  }

  try {
    await db.query("insert into auth.users(id) values($1),($2)", [user, farmerB]);
    farm = await onboard(user, pond, otherPond);
    farmB = await onboard(farmerB, pondB);
    await admin();
    await db.query("insert into aquavoice_private.voice_execution_key(secret) values($1)", [secret]);
    await as(user);

    await t.test("accepts only current, scoped, unexpired, cryptographically confirmed commands", async () => {
      const unapproved = await stage({ type: "feed", kg: 25 }, { state: "awaiting_confirmation" });
      assert.deepEqual(await execute(unapproved), { ok: false, code: "unconfirmed" });
      const cancelled = await stage({ type: "feed", kg: 25 }, { state: "cancelled" });
      assert.deepEqual(await execute(cancelled), { ok: false, code: "unconfirmed" });
      const expired = await stage({ type: "feed", kg: 25 }, { expiry: new Date(Date.now() - 1_000) });
      assert.deepEqual(await execute(expired), { ok: false, code: "expired" });
      const forged = await stage({ type: "feed", kg: 25 }, { forged: true });
      assert.deepEqual(await execute(forged), { ok: false, code: "unconfirmed" });
      const wrongScope = await stage({ type: "feed", kg: 25 }, { scope: farmB });
      assert.deepEqual(await execute(wrongScope), { ok: false, code: "unconfirmed" });
      const current = await stage({ type: "feed", kg: 35 }, { revision: 4 });
      assert.deepEqual(await execute({ ...current, revision: 3 }), { ok: false, code: "stale" });
      await as(farmerB);
      assert.deepEqual(await execute(current), { ok: false, code: "expired" });
      await assert.rejects(db.query("select * from aquavoice_private.voice_execution_key"), { code: "42501" });
      await as(null);
      await assert.rejects(rpc("execute", current), { code: "42501" });
      await as(user);
      await assert.rejects(db.query("select public.aq_write_activity($1::jsonb,'add','voice',$2)", [
        JSON.stringify(activity({ type: "feed", kg: 30 })), randomUUID(),
      ]), { code: "42501" });
      assert.equal((await workspace()).activities.length, 0);
    });

    await t.test("writes and reads all seven activity types through the real transaction", async () => {
      const cases = [
        { type: "feed", kg: 25, feedType: "Starter", feedingTime: "08:30:00" },
        { type: "water", ph: 7.5, oxygen: 0, salinity: 18 },
        { type: "expense", pondId: null, inr: 1500.25, category: "fuel", description: "Diesel" },
        { type: "mortality", count: 0, suspectedReason: "Low oxygen reported" },
        { type: "medicine", product: "Reported product", dose: "", quantity: 1.25, unit: "L", purpose: "Farmer report" },
        { type: "sales", pondId: null, kg: 30, inr: 15000.5, buyer: "Buyer A" },
        { type: "note", pondId: null, notes: "Aerator inspected" },
      ];
      for (const fields of cases) {
        const ref = await stage(fields, fields.type === "water" ? { time: "10:15:00" } : {});
        const response = await execute(ref);
        const saved = okActivity(response);
        for (const [key, value] of Object.entries(fields)) {
          if (key !== "dose") assert.equal(Reflect.get(saved, key), value, key);
        }
        assert.equal(saved.source, "voice");
        assert.equal(saved.date, date);
        if (saved.type === "feed") {
          assert.equal(saved.occurredAt, "2025-08-09T03:00:00.000000Z");
          assert.ok(saved.cropCycleId);
          assert.equal(saved.timeSpecified, true);
        }
        if (saved.type === "water") {
          assert.equal(saved.occurredAt, "2025-08-09T04:45:00.000000Z");
          assert.equal(saved.ammonia, undefined);
        }
      }
      const state = await workspace();
      assert.equal(state.activities.length, 7);
      const metrics = dashboardMetrics(state, date);
      assert.equal(metrics.feed, 25);
      assert.equal(metrics.expenses, 1500.25);
      const pondHistory = filterActivities(state.activities, { pond });
      assert.equal(pondHistory.length, 4);
      assert.deepEqual(dailySeries(pondHistory, "feed", date, date), [{ key: date, value: 25 }]);
      assert.equal(latestWater(pondHistory).find(({ key }) => key === "oxygen")?.value, 0);
      await as(farmerB);
      assert.equal((await workspace()).activities.length, 0);
      const view = await db.query<{ count: number }>("select count(*)::int count from public.aq_activity_records");
      assert.equal(view.rows[0].count, 0);
      await as(user);
    });

    await t.test("report endpoint reads the real RLS ledger view within farm-local time boundaries", async () => {
      let caller = user;
      const report = createReportHandler({
        now: () => new Date("2025-08-09T14:00:00.000Z"),
        getSession: async () => ({
          accountId: caller, farm: { id: caller === user ? farm : farmB, name: "Voice Test Farm" },
          ponds: [{ id: caller === user ? pond : pondB, name: "Pond 1", active: true }],
          async read(query, bounds) {
            assert.ok(bounds);
            const { rows } = await db.query<{ payload: unknown }>(
              "select payload from public.aq_activity_records where farm_id = $1 and occurred_at >= $2::timestamptz and occurred_at < $3::timestamptz and payload->>'pondId' = $4 and payload->>'type' = 'feed' order by occurred_at",
              [caller === user ? farm : farmB, bounds.start, bounds.end, query.pondId],
            );
            return rows.map(row => accountActivitySchema.parse(row.payload));
          },
        }),
      });
      const request = (pondId: string) => new Request("https://test.invalid/api/commands/query", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ language: "te", conversationId: randomUUID(), requestId: randomUUID(),
          query: { type: "feed_total", range: { from: date, to: date }, pondId } }),
      });
      const response = reportResponseSchema.parse(await (await report(request(pond))).json());
      assert.ok(response.ok);
      assert.equal(response.report.rows[0].value, 25);
      assert.match(response.report.speech.te, /25 కిలోలు/);
      assert.equal((await workspace()).activities.length, 7);
      caller = farmerB;
      await as(farmerB);
      assert.equal((await report(request(pond))).status, 403);
      const empty = reportResponseSchema.parse(await (await report(request(pondB))).json());
      assert.ok(empty.ok);
      assert.equal(empty.report.rows[0].value, null);
      await as(user);
    });

    await t.test("rolls back parent and receipt when detail or relationships are invalid", async () => {
      const foreign = await stage({ type: "feed", kg: 5, pondId: pondB });
      assert.deepEqual(await execute(foreign), { ok: false, code: "invalid_activity" });
      const current = await workspace();
      const wrongCrop = current.ponds.find(({ id }) => id === otherPond)?.crop.id;
      assert.ok(wrongCrop);
      const mismatched = await stage({ type: "feed", kg: 9, cropCycleId: wrongCrop });
      assert.deepEqual(await execute(mismatched), { ok: false, code: "invalid_activity" });
      const detailFailure = await stage({ type: "water", ph: 20, oxygen: 5 });
      assert.deepEqual(await execute(detailFailure), { ok: false, code: "invalid_activity" });
      assert.equal((await workspace()).activities.length, 7);
      await admin();
      const { rows } = await db.query<{ count: number }>(
        "select count(*)::int count from aquavoice_private.activity_requests where request_id = $1", [detailFailure.commandId],
      );
      assert.equal(rows[0].count, 0);
      await as(user);
    });

    await t.test("recovery, duplicate submission, editing, removal and Undo preserve exact ledger totals", async () => {
      const corrected = await stage({ type: "feed", kg: 35, feedingTime: "17:00:00" }, { revision: 3 });
      const handler = createExecutionHandler("execute", {
        configured: () => true, today: () => date,
        getSession: async () => ({ run: (operation, reference) => rpc(operation, reference) }),
      });
      const buildRequest = () => new Request("https://test.invalid/api/commands/execute", {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corrected),
      });
      const responses = await Promise.all([handler(buildRequest()), handler(buildRequest())]);
      const outcome = await Promise.all(responses.map(async (response) => executionResponseSchema.parse(await response.json())));
      const entries = outcome.map(okActivity);
      assert.equal(entries[0].id, entries[1].id);
      assert.deepEqual(outcome.map((item) => item.ok && item.state).sort(), ["already_saved", "saved"]);
      const recovered = executionResponseSchema.parse(await rpc("status", { ...corrected, requestId: randomUUID() }));
      assert.equal(okActivity(recovered).id, entries[0].id);
      assert.equal(dashboardMetrics(await workspace(), date).feed, 60);

      const repeatedIntentionally = await stage({ type: "feed", kg: 35, feedingTime: "19:00:00" });
      const second = okActivity(await execute(repeatedIntentionally));
      assert.notEqual(second.id, entries[0].id);
      assert.equal(dashboardMetrics(await workspace(), date).feed, 95);
      assert.deepEqual(await rpc("undo", { ...corrected, requestId: randomUUID() }), { ok: false, code: "undo_unavailable" });
      const undone = { ok: true, state: "undone", activityId: second.id };
      const undoRef = { ...repeatedIntentionally, requestId: randomUUID() };
      assert.deepEqual(await rpc("undo", undoRef), undone);
      assert.deepEqual(await rpc("undo", undoRef), undone);
      assert.deepEqual(await execute(repeatedIntentionally), undone);
      assert.equal(dashboardMetrics(await workspace(), date).feed, 60);

      const changed = await stage({ type: "feed", kg: 5 });
      const saved = okActivity(await execute(changed));
      await db.query("select public.aq_write_activity($1::jsonb, 'edit', 'manual', $2)", [JSON.stringify({ ...saved, kg: 9 }), saved.id]);
      assert.deepEqual(await rpc("undo", { ...changed, requestId: randomUUID() }), { ok: false, code: "undo_unavailable" });
      assert.equal(dashboardMetrics(await workspace(), date).feed, 69);
      await db.query("select public.aq_delete_activity($1)", [saved.id]);
      assert.deepEqual(await execute(changed), { ok: true, state: "removed", activityId: saved.id });
      assert.equal(dashboardMetrics(await workspace(), date).feed, 60);
    });
  } finally {
    await db.close();
  }
});
