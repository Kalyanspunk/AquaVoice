import assert from "node:assert/strict";
import { createHmac, randomUUID } from "node:crypto";
import test from "node:test";

import { advanceCommand, localDecision, parseDecision } from "../src/lib/ai/conversation";
import { commandView, type CommandRequest, type CommandSnapshot, type EntityFields, type ModelCommand, type PreparedQuery } from "../src/lib/ai/contracts";
import { commandSpeech } from "../src/lib/ai/presentation";
import { createExecutionHandler } from "../src/lib/commands/execution";
import { executionResponseSchema, type ExecutionReference } from "../src/lib/commands/contracts";
import { farmDay, shiftDay } from "../src/lib/farm/dates";
import { accountActivitySchema } from "../src/lib/farm/schemas";
import { workspaceResultSchema } from "../src/lib/farm/repository";
import { buildReport } from "../src/lib/queries/report";
import { queryBounds, weekStart } from "../src/lib/queries/range";
import { reportQueryFromCommand, reportSchema, type ReportQuery } from "../src/lib/queries/contracts";
import { scriptLines, scriptRecords } from "./fixtures/voice-walkthrough";
import { migrateTestDatabase } from "./postgres";

const entities = (fields: EntityFields) => Object.entries(fields).map(([field, value]) => ({ field, value }));
const interpret = (command: unknown) => parseDecision({ command });
const create = (activity_type: string, fields: EntityFields) => interpret({ intent: "create_activity", activity_type, entities: entities(fields) });
const query = (query_type: string, fields: EntityFields) => interpret({ intent: "query_farm_data", query_type, entities: entities(fields) });
const change = (intent: "correct_pending_command" | "clarify_command", fields: EntityFields) =>
  interpret({ intent, ...(intent === "correct_pending_command" ? { activity_type: null } : {}), entities: entities(fields) });

test("voice walkthrough writes and reports fictional records in an isolated PostgreSQL farm", async t => {
  const db = await migrateTestDatabase();
  const account = randomUUID();
  const signingKey = "cd".repeat(32);
  const now = new Date();
  const today = farmDay(now);
  const yesterday = shiftDay(today, -1);
  const daily = { from: today, to: today };
  const weekly = { from: weekStart(today), to: today };
  const ponds = [1, 2, 3].map(n => ({ id: randomUUID(), name: "Pond " + n, active: n === 1 }));
  const [p1, p2, p3] = ponds;
  const context = { now, today, ponds: ponds.map(({ id, name }) => ({ id, name })) };
  let farm = "";
  let conversationId = randomUUID();
  let previous: CommandSnapshot | null = null;

  function fresh() { conversationId = randomUUID(); previous = null; }
  function speak(phrase: string | number, model?: ModelCommand) {
    const transcript = typeof phrase === "number" ? scriptLines[phrase] : phrase;
    assert.ok(transcript, "Missing worksheet utterance");
    const request: CommandRequest = { action: { type: "interpret", transcript }, conversationId, requestId: randomUUID(),
      revision: previous?.revision ?? 0, pendingId: previous?.pending?.id ?? null, language: "te" };
    previous = advanceCommand(request, previous, context, 30, localDecision(request, previous, context.ponds) ?? model);
    return previous;
  }
  const accountRole = () => db.exec("set role authenticated");
  const admin = () => db.exec("reset role");
  async function readWorkspace() {
    const { rows } = await db.query<{ payload: unknown }>("select public.aq_workspace() as payload");
    const workspace = workspaceResultSchema.parse(rows[0].payload).workspace;
    assert.ok(workspace);
    return workspace;
  }
  async function clearTestQuota() {
    await admin();
    await db.query("delete from aquavoice_private.voice_execution_requests where user_id = $1", [account]);
    await accountRole();
  }
  async function stage(snapshot: CommandSnapshot) {
    assert.ok(snapshot.preview);
    const payload = JSON.stringify(snapshot);
    const mac = createHmac("sha256", signingKey).update(["aquavoice-command-v1", account, farm, conversationId, payload].join("\n")).digest("base64url");
    await admin();
    await db.query("insert into aquavoice_private.command_conversations (farm_id,user_id,conversation_id,revision,snapshot,expires_at) values ($1,$2,$3,$4,$5,clock_timestamp() + interval '30 minutes') on conflict (user_id, conversation_id) do update set snapshot = excluded.snapshot, revision = excluded.revision",
      [farm, account, conversationId, snapshot.revision, mac + "." + payload]);
    await accountRole();
    return { conversationId, commandId: snapshot.preview.activity.id, revision: snapshot.revision };
  }
  const session = { async run(operation: string, ref: ExecutionReference & { requestId: string }) {
    const { rows } = await db.query<{ value: unknown }>("select public.aq_voice_execution($1,$2,$3,$4,$5) value",
      [ref.conversationId, ref.commandId, ref.revision, ref.requestId, operation]);
    return rows[0].value;
  } };
  const execute = createExecutionHandler("execute", { getSession: async () => session, configured: () => true, today: () => today });
  const undo = createExecutionHandler("undo", { getSession: async () => session, configured: () => true, today: () => today });
  async function ask(handler: typeof execute, ref: ExecutionReference, confirmUndo = false) {
    const response = await handler(new Request("https://fixture.invalid/api/commands/execute", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...ref, requestId: randomUUID(), ...(confirmUndo ? { confirmed: true } : {}) }),
    }));
    return executionResponseSchema.parse(await response.json());
  }
  async function save(snapshot: CommandSnapshot) {
    assert.equal(snapshot.status, "confirmed");
    const reference = await stage(snapshot);
    const result = await ask(execute, reference);
    assert.ok(result.ok && "activity" in result, JSON.stringify(result));
    return { entry: result.activity, reference };
  }
  async function runReport(input: ReportQuery) {
    const { first } = queryBounds(input, now);
    const { rows } = await db.query<{ payload: unknown }>(
      "select payload from public.aq_activity_records where farm_id=$1 and ($2::timestamptz is null or occurred_at >= $2::timestamptz) and ($3::timestamptz is null or occurred_at < $3::timestamptz) order by occurred_at desc, created_at desc",
      [farm, first?.start ?? null, first?.end ?? null],
    );
    const kinds: Partial<Record<ReportQuery["type"], string>> = {
      feed_total: "feed", feed_by_pond: "feed", expense_total: "expense", expense_by_category: "expense",
      latest_water_reading: "water", pond_comparison: "water", mortality_total: "mortality", sales_total: "sales",
    };
    const records = rows.map(row => accountActivitySchema.parse(row.payload)).filter(row =>
      (!kinds[input.type] || row.type === kinds[input.type]) &&
      (!input.pondId || row.pondId === input.pondId || (input.type === "pond_comparison" && row.pondId === input.otherPondId)) &&
      !(input.type === "expense_total" && input.category && (row.type !== "expense" || row.category !== input.category)));
    return reportSchema.parse(buildReport(input, { farm: "Walkthrough Farm", ponds, records }, "en"));
  }
  function prepareQuestion(line: number, type: string, fields: EntityFields = {}, reset = true): PreparedQuery {
    if (reset) fresh();
    const next = speak(line, query(type, fields));
    assert.equal(next.status, "query_ready", "Worksheet " + line);
    assert.ok(next.query);
    return next.query;
  }

  try {
    await db.query("insert into auth.users (id) values($1)", [account]);
    await db.query("insert into aquavoice_private.voice_execution_key(secret) values($1)", [signingKey]);
    await db.query("select set_config('request.jwt.claim.sub',$1,false)", [account]);
    await accountRole();
    const seed = { profile: { name: "Fixture Farmer" }, farm: { name: "Walkthrough Farm", location: "Bhimavaram" },
      ponds: ponds.map((p, i) => ({ id: p.id, name: p.name, acres: i + 2, crop: i === 0 ? { species: "vannamei" } : {} })) };
    const init = await db.query<{ id: string }>("select public.aq_onboard($1::jsonb, 'te') id", [JSON.stringify(seed)]);
    farm = init.rows[0].id;
    await db.query("select public.aq_save_crop($1,$2::jsonb)", [p1.id, JSON.stringify({ species: "vannamei",
      status: "active", stockedOn: shiftDay(today, -25), initialStock: 100_000 })]);
    await db.query("select public.aq_save_pond($1::jsonb)", [JSON.stringify({ id: p2.id, name: p2.name, acres: 3.5 })]);
    const setup = await readWorkspace();
    assert.equal(setup.ponds.length, 3);
    assert.equal(setup.ponds.find(p => p.id === p1.id)?.crop.initialStock, 100_000);
    assert.equal(setup.ponds.find(p => p.id === p1.id)?.crop.species, "vannamei");
    assert.equal(setup.ponds.find(p => p.id === p2.id)?.acres, 3.5);

    for (const [group, first, last] of [
      ["feed", 8, 14], ["water", 17, 25], ["expense", 28, 36], ["mortality", 41, 44],
      ["treatment", 47, 50], ["sales", 53, 55], ["notes", 60, 64],
    ] as const) {
      await t.test(group + " entries reach the ledger after spoken confirmation", async () => {
        await clearTestQuota();
        for (const row of scriptRecords.filter(r => r.n >= first && r.n <= last)) {
          fresh();
          const draft = speak(row.transcript, create(row.type, row.fields));
          assert.equal(draft.status, "awaiting_confirmation", "Worksheet " + row.n + ": " + JSON.stringify(draft.question));
          if (row.n === 8) {
            assert.deepEqual(await ask(execute, await stage(draft)), { ok: false, code: "unconfirmed" });
            assert.equal((await readWorkspace()).activities.length, 0);
          }
          const { entry } = await save(speak(78));
          const { offset, pond, ...values } = row.expected;
          assert.equal(entry.date, shiftDay(today, offset));
          assert.equal(entry.pondId, pond === null ? null : ponds[pond - 1].id);
          assert.equal(entry.source, "voice");
          for (const [key, expected] of Object.entries(values)) {
            assert.equal(Reflect.get(entry, key), expected, "Worksheet " + row.n + " " + key);
          }
        }
      });
    }

    await t.test("clarifications and cancelled drafts leave the ledger unchanged", async () => {
      const before = (await readWorkspace()).activities.length;
      const samples = [
        [66, 67, create("feed", { quantity: "25", unit: "kg" }), "pond", change("clarify_command", { pond: "రెండో చెరువులో" })],
        [68, 69, create("feed", { pond: "Pond 1" }), "quantity", change("clarify_command", { quantity: "30", unit: "kilograms" })],
        [70, 71, create("expense", { category: "డీజిల్" }), "amount", change("clarify_command", { amount: "1200", currency: "రూపాయలు" })],
        [72, 73, create("water_quality", { pond: "Pond 2", measurement: "pH" }), "ph", change("clarify_command", { ph: "Seven point nine" })],
      ] as const;
      for (const [line, answer, start, field, completion] of samples) {
        fresh();
        const waiting = speak(line, start);
        assert.equal(waiting.question?.field, field, "Worksheet " + line);
        assert.ok(commandSpeech(commandView(waiting))?.te);
        assert.equal(speak(answer, completion).status, "awaiting_confirmation");
        assert.equal(speak(81).status, "cancelled");
      }
      assert.equal((await readWorkspace()).activities.length, before);
    });

    await t.test("corrections, repeated confirmation and guarded Undo", async () => {
      await clearTestQuota();
      const before = (await readWorkspace()).activities.length;
      fresh();
      speak(74, create("feed", { pond: "Pond 2", quantity: "25", unit: "kg" }));
      speak(75, change("correct_pending_command", { quantity: "35", unit: "కిలోలు" }));
      speak(76, change("correct_pending_command", { pond: "Pond 3" }));
      speak(77, change("correct_pending_command", { date: "నిన్న" }));
      const corrected = await save(speak(78));
      assert.equal(corrected.entry.type === "feed" && corrected.entry.kg, 35);
      assert.equal(corrected.entry.pondId, p3.id);
      assert.equal(corrected.entry.date, yesterday);
      fresh();
      speak(79, create("expense", { category: "Diesel", amount: "2000", currency: "rupees" }));
      speak(80, change("correct_pending_command", { amount: "2500", currency: "rupees" }));
      assert.equal(speak(81).status, "cancelled");
      fresh();
      speak(82, create("water_quality", { pond: "Pond 1", ph: "7.5" }));
      speak(83, change("correct_pending_command", { ph: "7.8" }));
      assert.equal(speak(84).status, "cancelled");
      fresh();
      speak(85, create("feed", { pond: "Pond 1", quantity: "5", unit: "kg" }));
      const saved = await save(speak(86));
      assert.notEqual(speak(87).status, "confirmed");
      const duplicate = await ask(execute, saved.reference);
      assert.ok(duplicate.ok && "activity" in duplicate);
      assert.equal(duplicate.state, "already_saved");
      assert.equal(duplicate.activity.id, saved.entry.id);
      assert.deepEqual(await ask(undo, saved.reference), { ok: false, code: "invalid" });
      assert.deepEqual(await ask(undo, saved.reference, true), { ok: true, state: "undone", activityId: saved.entry.id });
      assert.equal((await readWorkspace()).activities.length, before + 1);
    });

    await t.test("queries use actual stored values, including after correction and Undo", async () => {
      const first = (report: Awaited<ReturnType<typeof runReport>>) => report.rows[0].value;
      function reportFor(prepared: PreparedQuery) {
        const input = reportQueryFromCommand(prepared);
        assert.ok(input);
        return runReport(input);
      }
      const spokenReport = (line: number, type: string, fields?: EntityFields) => reportFor(prepareQuestion(line, type, fields));
      assert.equal(first(await spokenReport(15, "feed_total", { date_range: "ఈరోజు" })), 92);
      assert.equal(first(await spokenReport(16, "feed_total", { pond: "Pond 2", date_range: "today" })), 25.5);
      assert.equal(first(await spokenReport(26, "latest_water_reading", { pond: "మొదటి చెరువులో", measurement: "పీహెచ్" })), 7.8);
      assert.deepEqual((await spokenReport(27, "latest_water_reading", { pond: "Pond 3" })).rows.map(r => r.value), [7.9, 5.5, 29, 18, 0.2]);
      assert.equal(first(await spokenReport(37, "expense_total")), 24_500);
      assert.equal(first(await spokenReport(38, "expense_total", { category: "Diesel", date_range: "today" })), 1_500);
      assert.equal(first(await spokenReport(39, "expense_total")), 24_500 + (yesterday >= weekly.from ? 1_000 : 0));
      fresh();
      assert.equal(speak(40, query("expense_by_category", {})).question?.field, "date_range");
      const groups = await runReport({ type: "expense_by_category", range: daily });
      assert.ok(groups.groups[0].rows.some(row => row.rank === "highest" && row.value === 12_000));
      assert.equal(first(await spokenReport(45, "mortality_total")), 30);
      assert.equal(first(await spokenReport(46, "mortality_total", { pond: "Pond 2" })), 15);
      assert.equal((await spokenReport(56, "sales_total")).rows[1].value, 1_000);
      const sales = await spokenReport(57, "sales_total");
      assert.deepEqual(sales.rows.map(row => row.value), [400_000, 1000, 400]);
      fresh();
      assert.equal(speak(58, query("sales_total", { pond: "Pond 2" })).question?.field, "date_range");
      const pondSales = speak("ఈరోజు", change("clarify_command", { date_range: "ఈరోజు" })).query;
      assert.ok(pondSales);
      assert.deepEqual((await reportFor(pondSales)).rows.map(row => row.value), [120_000, 300, 400]);
      assert.equal((await spokenReport(59, "daily_summary")).rows[5].value, 375_500);
      const summary = await spokenReport(102, "daily_summary");
      assert.deepEqual(summary.rows.map(row => row.value), [92, 24_500, 30, 400_000, 1000, 375_500, 38, 1]);
      const history = await spokenReport(65, "activity_history");
      assert.equal(history.nextPage, 1);
      assert.equal(first(history), 38);
      prepareQuestion(90, "feed_total", { date_range: "ఈరోజు" });
      assert.equal(speak(91).query?.pond?.id, p2.id);
      const yesterdayQuery = speak(92).query;
      assert.equal(yesterdayQuery?.from, yesterday);
      assert.equal(yesterdayQuery?.pond?.id, p2.id);
      assert.ok(yesterdayQuery);
      assert.equal(first(await reportFor(yesterdayQuery)), 40);
      assert.equal(first(await spokenReport(93, "feed_total")), 92 + (yesterday >= weekly.from ? 75 : 0));
      const ranking = await spokenReport(94, "feed_by_pond");
      assert.ok(ranking.groups[0].rows.some(row => row.label === "Pond 1" && row.rank === "highest" && row.value === 35));
      assert.equal(first(await spokenReport(95, "expense_total")), 24_500);
      assert.ok((await spokenReport(96, "expense_by_category")).groups[0].rows.some(row => row.value === 12_000));
      fresh();
      assert.equal(speak(97, query("expense_by_category", {})).question?.field, "date_range");
      assert.deepEqual((await spokenReport(98, "latest_water_reading", { pond: "Pond 1" })).rows.slice(0, 2).map(row => row.value), [7.8, 5.2]);
      const comparison = await spokenReport(99, "pond_comparison", { pond: "Pond 1", other_pond: "Pond 2", measurement: "pH" });
      assert.deepEqual(comparison.rows.map(row => row.value), [7.8, 8.2]);
      assert.equal(first(await spokenReport(100, "mortality_total")), 30);
      assert.equal(first(await spokenReport(101, "sales_total")), 400_000);
      const weeklyReport = await spokenReport(103, "weekly_summary");
      assert.equal(weeklyReport.rows[0].value, 92 + (yesterday >= weekly.from ? 75 : 0));
      const month = prepareQuestion(104, "monthly_summary", { date_range: "Last month" });
      assert.ok(month.from && month.to);
      if (yesterday > month.to) assert.equal((await runReport({ type: "monthly_summary", range: { from: month.from, to: month.to } })).recordCount, 0);
    });

    await t.test("invalid, untrusted and multi-entry utterances cannot save", async () => {
      const before = (await readWorkspace()).activities.length;
      const checks = [
        [108, create("feed", { pond: "Pond 99", quantity: "25", unit: "kg" }), "unknownPond"],
        [109, create("feed", { pond: "Pond 1", quantity: "minus 20", unit: "kg" }), "invalid"],
        [110, create("water_quality", { pond: "Pond 2", ph: "25" }), "invalid"],
        [111, create("feed", { pond: "Pond 1" }), "missing"],
        [112, interpret({ intent: "unsupported" }), "unsupported"],
        [113, interpret({ intent: "unsupported" }), "unsupported"],
        [114, undefined, "unsupported"],
        [115, create("feed", { pond: "Pond 2", date: "ఈరోజు" }), "missing"],
        [116, interpret({ intent: "unknown" }), "ambiguousActivity"],
      ] as const;
      for (const [line, model, expected] of checks) {
        fresh();
        const result = speak(line, model);
        assert.equal(result.question?.code ?? result.status, expected, "Worksheet " + line);
        assert.equal(result.preview, null);
      }
      assert.equal((await readWorkspace()).activities.length, before);
    });
  } finally {
    await db.close();
  }
});
