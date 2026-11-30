import { createDemoFarm } from "@/data/demo-farm";
import { activitySchema, pondSchema } from "@/lib/farm/schemas";
import type { Activity, ActivityType, LocalData, Pond, Workspace, WorkspaceKind } from "@/types/farm";
import { daysOfCulture } from "./dates";
import { fromPaise, toPaise } from "./reports";
import { waterKeys } from "./schemas";

export const initialData: LocalData = {
  version: 1, active: null, personal: null, demo: null,
  preferences: { language: "en", voiceStyle: "mixed" },
};

export function activateDemo(data: LocalData, today?: string): LocalData {
  return { ...data, active: "demo", demo: data.demo ?? createDemoFarm(today) };
}

export function replaceWorkspace(data: LocalData, kind: WorkspaceKind, workspace: Workspace): LocalData {
  return { ...data, [kind]: workspace };
}

export function saveActivity(workspace: Workspace, input: Activity, mode: "add" | "edit"): Workspace {
  const result = activitySchema.safeParse(input);
  if (!result.success || (result.data.pondId && !workspace.ponds.some((pond) => pond.id === result.data.pondId))) {
    return workspace;
  }
  const activity = result.data;
  const exists = workspace.activities.some((entry) => entry.id === activity.id);
  if (mode === "add" && !exists) return { ...workspace, activities: [...workspace.activities, activity] };
  if (mode === "edit" && exists) {
    return { ...workspace, activities: workspace.activities.map((entry) => entry.id === activity.id ? activity : entry) };
  }
  return workspace;
}

export function removeActivity(workspace: Workspace, id: string): Workspace {
  return { ...workspace, activities: workspace.activities.filter((entry) => entry.id !== id) };
}

export function savePond(workspace: Workspace, input: Pond): Workspace {
  const result = pondSchema.safeParse(input);
  if (!result.success) return workspace;
  const pond = result.data;
  const exists = workspace.ponds.some((entry) => entry.id === pond.id);
  return {
    ...workspace,
    ponds: exists ? workspace.ponds.map((entry) => entry.id === pond.id ? pond : entry) : [...workspace.ponds, pond],
  };
}

export function sortedActivities(activities: Activity[]) {
  return [...activities].sort((a, b) => b.date.localeCompare(a.date) ||
    (b.occurredAt ?? "").localeCompare(a.occurredAt ?? "") || b.createdAt.localeCompare(a.createdAt));
}

export type ActivityFilter = {
  pond?: string;
  type?: ActivityType | "";
  from?: string;
  to?: string;
};

export function filterActivities(activities: Activity[], { pond, type, from, to }: ActivityFilter) {
  return activities.filter((entry) =>
    (!pond || (pond === "farm" ? entry.pondId === null : entry.pondId === pond)) &&
    (!type || entry.type === type) &&
    (!from || entry.date >= from) &&
    (!to || entry.date <= to));
}

export function activityTotals(activities: Activity[]) {
  const totals = activities.reduce((totals, activity) => {
    if (activity.type === "feed") totals.feed = (totals.feed ?? 0) + activity.kg;
    if (activity.type === "expense") totals.expenses = (totals.expenses ?? 0) + toPaise(activity.inr);
    if (activity.type === "sales") totals.sales = (totals.sales ?? 0) + toPaise(activity.inr);
    if (activity.type === "mortality") totals.mortality = (totals.mortality ?? 0) + activity.count;
    totals.count++;
    return totals;
  }, { feed: null, expenses: null, sales: null, mortality: null, count: 0 } as {
    feed: number | null; expenses: number | null; sales: number | null; mortality: number | null; count: number;
  });
  return { ...totals, expenses: totals.expenses === null ? null : fromPaise(totals.expenses),
    sales: totals.sales === null ? null : fromPaise(totals.sales) };
}

export function dashboardMetrics(workspace: Workspace, today: string) {
  return {
    ...activityTotals(filterActivities(workspace.activities, { from: today, to: today })),
    activePonds: workspace.ponds.filter((pond) => pond.status !== "closed" &&
      (!pond.crop.status || pond.crop.status === "active") && daysOfCulture(pond.crop.stockedOn, today) !== null).length,
  };
}

export function latestWater(activities: Activity[], keys: readonly (typeof waterKeys[number] | "ammonia")[] = waterKeys) {
  const readings = sortedActivities(activities).filter((entry) => entry.type === "water");
  return keys.map((key) => {
    const latest = readings.find((entry) => entry[key] !== undefined);
    return { key, value: latest?.[key], date: latest?.date, pondId: latest?.pondId,
      occurredAt: latest?.timeSpecified ? latest.occurredAt : undefined };
  });
}

export function newId() {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}
