import assert from "node:assert/strict";
import test from "node:test";

import { createDemoFarm } from "@/data/demo-farm";
import { activateDemo, dashboardMetrics, filterActivities, initialData, latestWater, removeActivity, saveActivity, savePond } from "@/lib/farm/data";
import { daysOfCulture, farmDay, shiftDay } from "@/lib/farm/dates";
import { dailySeries, expensesByCategory, feedByPond } from "@/lib/farm/reports";
import { localDataSchema, workspaceSchema } from "@/lib/farm/schemas";
import { handleDemoCommand } from "@/lib/voice/demo";
import type { Activity } from "@/types/farm";

const today = "2026-11-29";
const common = { id: "example", date: today, createdAt: `${today}T10:30:00.000Z`, notes: "", pondId: "pond-2" };
const input = { id: common.id, date: today, createdAt: common.createdAt, ponds: ["pond-1", "pond-2", "pond-3"] };

test("demo is opt-in, versioned, persistent and separate from the personal workspace", () => {
  assert.equal(initialData.demo, null);
  const personal = { profile: { name: "Leela" }, farm: { name: "My farm", location: "" }, ponds: [], activities: [] };
  const activated = activateDemo({ ...initialData, personal, active: "personal" }, today);
  assert.equal(activated.active, "demo");
  assert.equal(activated.personal, personal);
  assert.equal(activated.demo?.ponds.length, 3);
  assert.equal(activateDemo(activated, shiftDay(today, 1)).demo, activated.demo);
  assert.deepEqual(localDataSchema.parse(JSON.parse(JSON.stringify(activated))), activated);
  assert.equal(localDataSchema.safeParse({ ...activated, version: 2 }).success, false);
});

test("activity add, edit and delete change totals, while duplicate adds are idempotent", () => {
  const farm = createDemoFarm(today);
  const baseline = dashboardMetrics(farm, today);
  const feed: Activity = { ...common, type: "feed", kg: 25 };
  const added = saveActivity(farm, feed, "add");
  assert.equal(dashboardMetrics(added, today).feed, (baseline.feed ?? 0) + 25);
  assert.equal(dashboardMetrics(added, today).count, baseline.count + 1);
  assert.equal(saveActivity(added, feed, "add"), added);
  const edited = saveActivity(added, { ...feed, kg: 20 }, "edit");
  assert.equal(dashboardMetrics(edited, today).feed, (baseline.feed ?? 0) + 20);
  assert.deepEqual(dashboardMetrics(removeActivity(edited, feed.id), today), baseline);
});

test("invalid and orphaned records do not enter the workspace", () => {
  const farm = createDemoFarm(today);
  assert.equal(saveActivity(farm, { ...common, type: "feed", kg: -5 }, "add"), farm);
  assert.equal(saveActivity(farm, { ...common, type: "feed", kg: 5, pondId: "foreign-pond" }, "add"), farm);
  assert.equal(saveActivity(farm, { ...common, type: "water" }, "add"), farm);
  assert.equal(workspaceSchema.safeParse({ ...farm, activities: [...farm.activities, farm.activities[0]] }).success, false);
  const changed = savePond(farm, { ...farm.ponds[1], name: "East Pond" });
  assert.equal(changed.ponds.length, 3);
  assert.equal(changed.ponds[1].name, "East Pond");
  assert.equal(changed.activities, farm.activities);
});

test("farm date boundaries use IST and pond culture uses calendar days", () => {
  assert.equal(farmDay(new Date("2026-11-28T18:29:59Z")), "2026-11-28");
  assert.equal(farmDay(new Date("2026-11-28T18:30:00Z")), today);
  assert.equal(daysOfCulture("2026-11-25", today), 4);
  assert.equal(daysOfCulture("2026-12-01", today), null);
  assert.equal(dashboardMetrics(createDemoFarm(today), today).activePonds, 3);
});

test("reports distinguish actual zero readings from missing data and respect date and pond filters", () => {
  const farm = createDemoFarm(today);
  const pond = farm.ponds[0];
  const selected = filterActivities(farm.activities, { pond: pond.id, from: shiftDay(today, -2), to: today });
  assert.equal(dailySeries(selected, "feed", shiftDay(today, -2), today).length, 3);
  assert.deepEqual(dailySeries(selected, "mortality", shiftDay(today, -2), today).map(({ value }) => value), [0, null, null]);
  const reading = latestWater([{ ...common, type: "water", ph: 7.8, oxygen: 0 }]);
  assert.equal(reading.find(({ key }) => key === "oxygen")?.value, 0);
  assert.equal(reading.find(({ key }) => key === "salinity")?.value, undefined);
  assert.equal(feedByPond(selected, farm.ponds)[1].value, null);
  assert.equal(expensesByCategory(filterActivities(farm.activities, { pond: "farm" })).find(({ key }) => key === "fuel")?.value, 950);
});

test("sample commands handle mixed and Telugu transcripts, clarification, retry and questions", () => {
  for (const command of ["feed", "feed-telugu"] as const) {
    const result = handleDemoCommand(command, input);
    assert.equal(result.kind, "record");
    if (result.kind === "record") {
      assert.equal(result.record.pondId, "pond-2");
      assert.equal(result.record.type === "feed" && result.record.kg, 25);
    }
  }
  assert.deepEqual(handleDemoCommand("missing-pond", input), { kind: "clarify" });
  assert.equal(handleDemoCommand("missing-pond", { ...input, chosenPond: "pond-3" }).kind, "record");
  assert.equal(handleDemoCommand("missing-pond", { ...input, chosenPond: "other" }).kind, "clarify");
  assert.deepEqual(handleDemoCommand("transcription-error", input), { kind: "error", reason: "transcription" });
  assert.equal(handleDemoCommand("transcription-error", { ...input, retry: true }).kind, "record");
  assert.equal(handleDemoCommand("feed-total", input).kind, "query");
  assert.equal(handleDemoCommand("diesel", { ...input, ponds: [] }).kind, "record");
  for (const command of ["medicine", "sales", "note"] as const) {
    const result = handleDemoCommand(command, input);
    assert.equal(result.kind, "record");
    if (result.kind === "record") assert.equal(result.record.type, command);
  }
});
