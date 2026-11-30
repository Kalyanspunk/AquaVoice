import assert from "node:assert/strict";
import test from "node:test";
import { randomUUID } from "node:crypto";

import { workspaceResultSchema } from "@/lib/farm/repository";
import { dashboardMetrics } from "@/lib/farm/data";
import { quotaResultSchema } from "@/lib/speech/endpoint";
import { migrateTestDatabase } from "./postgres";

test("PostgreSQL migration policies, constraints, transactions and idempotency", async (t) => {
  const db = await migrateTestDatabase();
  const userA = randomUUID();
  const userB = randomUUID();
  const userWithoutFarm = randomUUID();
  const pondA = randomUUID();
  const pondB = randomUUID();
  const date = "2025-08-09";
  const base = { id: randomUUID(), type: "feed", pondId: pondA, date, notes: "", createdAt: `${date}T06:00:00Z` };

  async function asUser(user: string | null) {
    await db.exec("reset role");
    await db.query("select set_config('request.jwt.claim.sub', $1, false)", [user ?? ""]);
    await db.exec(user ? "set role authenticated" : "set role anon");
  }
  function onboarding(pondId: string, name: string) {
    return {
      profile: { name },
      farm: { name: `${name} Farm`, location: "Bhimavaram" },
      ponds: [{ id: pondId, name: "Pond 1", acres: 1.25, crop: { species: "vannamei", stockedOn: "2025-07-01" } }],
    };
  }
  async function onboard(user: string, pond: string, name: string) {
    await asUser(user);
    const { rows } = await db.query<{ id: string }>("select public.aq_onboard($1::jsonb, 'te') id", [JSON.stringify(onboarding(pond, name))]);
    return rows[0].id;
  }
  async function write(fields: object, key: string, mode = "add") {
    const { rows } = await db.query<{ id: string }>("select public.aq_write_activity($1::jsonb, $2, 'manual', $3::uuid) id", [
      JSON.stringify({ ...base, ...fields }), mode, key,
    ]);
    return rows[0].id;
  }
  async function count(table: "farms" | "ponds" | "activities" | "feed_entries" | "onboarding_drafts") {
    const { rows } = await db.query<{ count: number }>(`select count(*)::int count from public.${table}`);
    return rows[0].count;
  }

  try {
    await db.query("insert into auth.users(id) values ($1), ($2), ($3)", [userA, userB, userWithoutFarm]);
    await t.test("drafts are private and onboarding retries return the same farm", async () => {
      await asUser(userA);
      await db.query("select public.aq_save_draft($1::jsonb)", [JSON.stringify(onboarding(pondA, "Farmer A"))]);
      assert.equal(await count("onboarding_drafts"), 1);
      const { rows: savedDraft } = await db.query<{ data: unknown }>("select public.aq_workspace() data");
      assert.equal(workspaceResultSchema.parse(savedDraft[0].data).draft?.farm.name, "Farmer A Farm");
      await asUser(userB);
      assert.equal(await count("onboarding_drafts"), 0);
      const first = await onboard(userA, pondA, "Farmer A");
      const retry = await onboard(userA, randomUUID(), "Farmer A");
      assert.equal(first, retry);
      assert.equal(await count("farms"), 1);
      assert.equal(await count("ponds"), 1);
      assert.equal(await count("onboarding_drafts"), 0);
      await onboard(userB, pondB, "Farmer B");
    });

    await t.test("another farmer cannot read, mutate or link the first farmer's rows", async () => {
      await asUser(userA);
      const { rows } = await db.query<{ name: string }>("select name from public.farms");
      assert.deepEqual(rows, [{ name: "Farmer A Farm" }]);
      await assert.rejects(db.query("update public.ponds set name='Updated' where id=$1", [pondB]), { code: "42501" });
      await assert.rejects(db.query("select public.aq_save_pond($1::jsonb)", [JSON.stringify({
        id: pondB, name: "Updated pond", crop: {},
      })]), { code: "42501" });
      await assert.rejects(write({ kg: 25, pondId: pondB }, randomUUID()), { code: "23503" });
      await asUser(userB);
      assert.equal(await count("activities"), 0);
      const { rows: ponds } = await db.query<{ name: string }>("select name from public.ponds");
      assert.deepEqual(ponds, [{ name: "Pond 1" }]);
    });

    await t.test("anonymous callers cannot read tables or run farm RPCs", async () => {
      await asUser(null);
      await assert.rejects(db.query("select id from public.farms"), { code: "42501" });
      await assert.rejects(db.query("select public.aq_workspace()"), { code: "42501" });
      await assert.rejects(db.query("select public.aq_save_draft('{}'::jsonb)"), { code: "42501" });
      await assert.rejects(db.query("select public.aq_claim_transcription($1)", [randomUUID()]), { code: "42501" });
    });

    await t.test("speech quota is private, idempotent and limited per enrolled account", async () => {
      async function claim(id = randomUUID()) {
        const { rows } = await db.query<{ quota: unknown }>("select public.aq_claim_transcription($1) quota", [id]);
        return quotaResultSchema.parse(rows[0].quota);
      }

      await asUser(userWithoutFarm);
      assert.equal((await claim()).state, "forbidden");
      await asUser(userA);
      await assert.rejects(db.query("select * from aquavoice_private.transcription_requests"), { code: "42501" });
      const id = randomUUID();
      assert.equal((await claim(id)).state, "accepted");
      assert.equal((await claim(id)).state, "duplicate");
      for (let i = 0; i < 4; i++) assert.equal((await claim()).state, "accepted");
      const minute = await claim();
      assert.ok(minute.state === "limited" && minute.retryAfter > 0 && minute.retryAfter <= 60);

      await asUser(userB);
      assert.equal((await claim(id)).state, "accepted");
      await db.exec("reset role");
      await db.query(`insert into aquavoice_private.transcription_requests (user_id, request_id, requested_at)
        select $1, gen_random_uuid(), now() - n * interval '2 minutes' from generate_series(1, 23) n`, [userB]);
      await asUser(userB);
      const day = await claim();
      assert.ok(day.state === "limited" && day.retryAfter > 60 && day.retryAfter <= 86_400);
    });

    await t.test("command leases, revisions and quotas isolate farms and preserve a draft after failure", async () => {
      async function farmId() {
        const { rows } = await db.query<{ id: string }>("select id from public.farms");
        return rows[0].id;
      }
      async function begin(farm: string, conversation: string, id: string, revision: number) {
        const { rows } = await db.query<{ result: { state: string; snapshot?: string; retryAfter?: number } }>(
          "select public.aq_begin_command($1,$2,$3,$4) result", [farm, conversation, id, revision],
        );
        return rows[0].result;
      }
      async function finish(farm: string, conversation: string, id: string, revision: number, snapshot?: string) {
        const { rows } = await db.query<{ ok: boolean }>(
          "select public.aq_end_command($1,$2,$3,$4,15,$5) ok", [farm, conversation, id, revision, snapshot ?? null],
        );
        return rows[0].ok;
      }
      await asUser(userA);
      const ownFarm = await farmId();
      const conversation = randomUUID();
      const initialId = randomUUID();
      assert.deepEqual(await begin(ownFarm, conversation, initialId, 0), { state: "accepted", snapshot: null });
      assert.equal((await begin(ownFarm, conversation, randomUUID(), 0)).state, "busy");
      assert.equal(await finish(ownFarm, conversation, randomUUID(), 0, "invalid lease"), false);
      assert.equal(await finish(ownFarm, conversation, initialId, 0, "signed-draft-fixture"), true);
      assert.equal(await finish(ownFarm, conversation, initialId, 0, "repeated"), false);
      assert.deepEqual(await begin(ownFarm, conversation, initialId, 0), { state: "stale", snapshot: "signed-draft-fixture" });
      assert.equal((await begin(ownFarm, conversation, initialId, 1)).state, "duplicate");
      const interrupted = randomUUID();
      assert.equal((await begin(ownFarm, conversation, interrupted, 1)).state, "accepted");
      assert.equal(await finish(ownFarm, conversation, interrupted, 1), true);
      const retry = randomUUID();
      assert.deepEqual(await begin(ownFarm, conversation, retry, 1), { state: "accepted", snapshot: "signed-draft-fixture" });
      assert.equal(await finish(ownFarm, conversation, retry, 1), true);
      for (let index = 0; index < 9; index++) {
        const key = randomUUID();
        assert.equal((await begin(ownFarm, conversation, key, 1)).state, "accepted");
        assert.equal(await finish(ownFarm, conversation, key, 1), true);
      }
      const limited = await begin(ownFarm, conversation, randomUUID(), 1);
      assert.equal(limited.state, "limited");
      assert.ok(limited.retryAfter && limited.retryAfter <= 60);
      await assert.rejects(db.query("select * from aquavoice_private.command_conversations"), { code: "42501" });
      await db.exec("reset role");
      await db.query("update aquavoice_private.command_conversations set expires_at = now() - interval '1 second' where conversation_id = $1", [conversation]);
      await asUser(userA);
      assert.equal((await begin(ownFarm, conversation, randomUUID(), 1)).state, "expired");
      await asUser(userB);
      await assert.rejects(begin(ownFarm, conversation, randomUUID(), 1), { code: "42501" });
      const otherFarm = await farmId();
      assert.equal((await begin(otherFarm, conversation, randomUUID(), 1)).state, "expired");
      assert.deepEqual(await begin(otherFarm, conversation, initialId, 0), { state: "accepted", snapshot: null });
      assert.equal(await count("activities"), 0);
      await asUser(null);
      await assert.rejects(begin(ownFarm, conversation, randomUUID(), 0), { code: "42501" });
    });

    await t.test("failed detail insertion is atomic and a corrected retry can use the same key", async () => {
      await asUser(userA);
      const key = randomUUID();
      await assert.rejects(write({ kg: -5 }, key), { code: "23514" });
      assert.equal(await count("activities"), 0);
      assert.equal(await count("feed_entries"), 0);
      const id = await write({ kg: 25 }, key);
      assert.equal(await write({ kg: 25, createdAt: "2025-08-09T08:00:00Z" }, key), id);
      await assert.rejects(write({ kg: 26 }, key), { code: "22023" });
      assert.equal(await count("activities"), 1);
      assert.equal(await count("feed_entries"), 1);
      const { rows: snapshot } = await db.query<{ data: unknown }>("select public.aq_workspace() data");
      const state = workspaceResultSchema.parse(snapshot[0].data);
      assert.equal(state.language, "te");
      assert.equal(dashboardMetrics(state.workspace!, date).feed, 25);
      await write({ id, kg: 33 }, key, "edit");
      const { rows } = await db.query<{ kg: number }>("select quantity_kg::int kg from public.feed_entries");
      assert.equal(rows[0].kg, 33);
      await asUser(userB);
      assert.equal(await count("feed_entries"), 0);
      await assert.rejects(write({ id, kg: 33, pondId: pondB }, randomUUID(), "edit"), { code: "42501" });
      const { rows: forbiddenDelete } = await db.query<{ removed: boolean }>("select public.aq_delete_activity($1) removed", [id]);
      assert.equal(forbiddenDelete[0].removed, false);
      await asUser(userA);
      await db.query("select public.aq_delete_activity($1)", [id]);
      assert.equal(await count("feed_entries"), 0);
      await assert.rejects(write({ kg: 25 }, key), { code: "22023" });
    });

    await t.test("crop/pond relationships, detail types and partial readings are enforced", async () => {
      await asUser(userB);
      const { rows: cycleB } = await db.query<{ id: string }>("select id from public.crop_cycles");
      await asUser(userA);
      await assert.rejects(write({ kg: 25, cropCycleId: cycleB[0].id }, randomUUID()), { code: "23503" });
      await assert.rejects(write({ type: "water" }, randomUUID()), { code: "23514" });
      const id = await write({ type: "water", ph: 7.8, oxygen: 0 }, randomUUID());
      const { rows: values } = await db.query<{ salinity_ppt: number | null; oxygen: number }>("select salinity_ppt, dissolved_oxygen_mg_l::int oxygen from public.water_readings");
      assert.deepEqual(values, [{ salinity_ppt: null, oxygen: 0 }]);
      await db.exec("reset role");
      await assert.rejects(db.query("insert into public.feed_entries(activity_id, quantity_kg) values($1,1)", [id]), { code: "23503" });
      await assert.rejects(db.query("insert into public.crop_cycles(pond_id,stocking_date,status) values($1,'2025-07-03','active')", [pondA]), { code: "23505" });
      await assert.rejects(db.query(`insert into public.activities(farm_id,created_by,activity_type,occurred_at,notes,source,idempotency_key)
        select farm_id,$1,'note',now(),'Note','manual',$2 from public.ponds where id=$3`, [userB, randomUUID(), pondA]), { code: "23503" });
    });
  } finally {
    await db.close();
  }
});
