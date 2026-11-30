import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";

import { createExecutionHandler } from "../src/lib/commands/execution";
import type { ExecutionOperation } from "../src/lib/commands/contracts";
import { latestWater } from "../src/lib/farm/data";
import type { Activity } from "../src/types/farm";

const reference = { conversationId: randomUUID(), commandId: randomUUID(), requestId: randomUUID(), revision: 2 };
const pond = { id: randomUUID(), name: "Pond 1" };
const preview = { activity: {
  id: reference.commandId, pondId: pond.id, notes: "", source: "voice",
  date: "2025-08-09", createdAt: "2025-08-09T02:00:00.000Z", type: "feed", kg: 25,
}, pond, dateDefaulted: false };
const post = (body: unknown, origin = "https://test.invalid") => new Request("https://test.invalid/api/commands/execute", {
  method: "POST", headers: { "Content-Type": "application/json", Origin: origin }, body: JSON.stringify(body),
});

test("execution authenticates before reading state and rejects payload injection and cross-origin calls", async () => {
  const anonymous = createExecutionHandler("execute", { getSession: async () => null, configured: () => true });
  const auth = await anonymous(post(reference));
  assert.equal(auth.status, 401);
  assert.equal(auth.headers.get("cache-control"), "private, no-store");
  const scoped = createExecutionHandler("execute", {
    getSession: async () => ({ run: async () => assert.fail("Invalid input reached the database") }),
    configured: () => true,
  });
  assert.equal((await scoped(post({ ...reference, activity: preview.activity }))).status, 400);
  assert.equal((await scoped(post(reference, "https://other.invalid"))).status, 403);
  assert.equal((await scoped(post({ ...reference, extra: "x".repeat(2500) }))).status, 400);
});

test("execution validates the trusted preview again and forwards only the reference", async () => {
  const steps: ExecutionOperation[] = [];
  const saved = { ...preview.activity, id: randomUUID(), occurredAt: "2025-08-09T02:00:00.000Z" };
  const handler = createExecutionHandler("execute", {
    configured: () => true,
    today: () => "2025-08-09",
    getSession: async () => ({ async run(step, args) {
      steps.push(step);
      assert.equal(args.commandId, reference.commandId);
      assert.equal(args.revision, reference.revision);
      if (step === "status") return { ok: true, state: "ready", preview };
      assert.deepEqual(args, reference);
      return { ok: true, state: "saved", activity: saved, undoUntil: null };
    } }),
  });
  const response = await handler(post(reference));
  assert.equal(response.status, 200);
  assert.equal((await response.json()).activity.id, saved.id);
  assert.deepEqual(steps, ["status", "execute"]);

  const changed = createExecutionHandler("execute", {
    configured: () => true,
    getSession: async () => ({ async run(step) {
      assert.equal(step, "status");
      return { ok: true, state: "ready", preview: { ...preview, pond: { ...pond, id: randomUUID() } } };
    } }),
  });
  assert.deepEqual(await (await changed(post(reference))).json(), { ok: false, code: "invalid_activity" });
});

test("Undo requires a separate confirmation and a stalled database reply is bounded", async () => {
  const undo = createExecutionHandler("undo", {
    configured: () => true,
    getSession: async () => ({ run: async () => assert.fail("Undo was sent without confirmation") }),
  });
  assert.equal((await undo(post(reference))).status, 400);
  const timeout = createExecutionHandler("status", {
    configured: () => true, timeoutMs: 15,
    getSession: async () => ({ run: async () => new Promise((done) => setTimeout(done, 50, null)) }),
  });
  const response = await timeout(post(reference));
  assert.equal(response.status, 504);
  assert.deepEqual(await response.json(), { ok: false, code: "timeout" });
});

test("latest pond readings sort by occurrence rather than insertion time and preserve zero", () => {
  const later = { id: randomUUID(), type: "water", pondId: pond.id, date: "2025-08-09", notes: "", timeSpecified: true,
    createdAt: "2025-08-09T15:00:00Z", occurredAt: "2025-08-09T09:00:00Z", ph: 8.2, ammonia: 0 } as const satisfies Activity;
  const backfill = { ...later, id: randomUUID(), occurredAt: "2025-08-09T05:00:00Z", createdAt: "2025-08-09T17:00:00Z",
    ph: 7.2, ammonia: 0.05 };
  const stats = latestWater([backfill, later], ["ph", "ammonia"]);
  assert.equal(stats[0].value, 8.2);
  assert.equal(stats[1].value, 0);
  assert.equal(stats[0].occurredAt, later.occurredAt);
});
