"use client";

import { createContext, useContext, useEffect, useSyncExternalStore } from "react";
import { usePathname } from "next/navigation";

import { createDemoFarm } from "@/data/demo-farm";
import { activateDemo, initialData, removeActivity, replaceWorkspace, saveActivity, savePond } from "@/lib/farm/data";
import type { FarmRepository, OnboardingDraft, RepositoryError } from "@/lib/farm/repository";
import { localDataSchema, preferencesSchema, workspaceSchema } from "@/lib/farm/schemas";
import type { Activity, ApplicationPreferences, LocalData, Workspace, WorkspaceKind } from "@/types/farm";

export const STORAGE_KEY = "aquavoice-data:v1";
const LEGACY_LANGUAGE_KEY = "aquavoice-language";

export type FarmSnapshot = {
  data: LocalData;
  ready: boolean;
  issue: RepositoryError | null;
  draft?: OnboardingDraft;
};

export const FarmAccountContext = createContext<{
  state: FarmSnapshot; repository: FarmRepository; reload: () => Promise<void>; requestPending: boolean; readFailed: boolean;
  syncActivity: (change: Activity | string) => void;
} | null>(null);

const serverSnapshot: FarmSnapshot = { data: initialData, ready: false, issue: null };
const getServerSnapshot = () => serverSnapshot;
const skipSubscribe = () => () => {};
let snapshot: FarmSnapshot | undefined;
const listeners = new Set<() => void>();

function readStorage(): FarmSnapshot {
  try {
    const storage = window.localStorage;
    const legacy = storage.getItem(LEGACY_LANGUAGE_KEY);
    const data: LocalData = {
      ...initialData,
      preferences: { ...initialData.preferences, language: legacy === "te" ? "te" : "en" },
    };
    const stored = storage.getItem(STORAGE_KEY);
    if (!stored) return { data, ready: true, issue: null };
    try {
      const parsed = localDataSchema.safeParse(JSON.parse(stored));
      return parsed.success
        ? { data: parsed.data, ready: true, issue: null }
        : { data, ready: true, issue: "invalid" };
    } catch {
      return { data, ready: true, issue: "invalid" };
    }
  } catch {
    return { data: initialData, ready: true, issue: "unavailable" };
  }
}

function getSnapshot() {
  snapshot ??= readStorage();
  return snapshot;
}

function notify() {
  listeners.forEach((listener) => listener());
}

function syncFromStorage(event: StorageEvent) {
  if (event.key === STORAGE_KEY || event.key === LEGACY_LANGUAGE_KEY || event.key === null) {
    snapshot = readStorage();
    notify();
  }
}

function subscribe(listener: () => void) {
  if (!listeners.size) window.addEventListener("storage", syncFromStorage);
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
    if (!listeners.size) window.removeEventListener("storage", syncFromStorage);
  };
}

export function useFarmStore() {
  const account = useContext(FarmAccountContext);
  const local = useSyncExternalStore(account ? skipSubscribe : subscribe, account ? getServerSnapshot : getSnapshot, getServerSnapshot);
  const state = account?.state ?? local;
  return {
    ...state, workspace: state.data.active ? state.data[state.data.active] : null,
    mode: account ? "account" as const : "local" as const, reload: account?.reload, syncActivity: account?.syncActivity,
    requestPending: account?.requestPending ?? false, readFailed: account?.readFailed ?? false,
  };
}

export function useFarmRepository() {
  return useContext(FarmAccountContext)?.repository ?? LocalDemoRepository;
}

function updateData(update: (previous: LocalData) => LocalData) {
  const current = getSnapshot();
  const data = update(current.data);
  if (data === current.data) return false;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
    snapshot = { data, ready: true, issue: null };
  } catch {
    snapshot = { data, ready: true, issue: "unavailable" };
  }
  notify();
  return true;
}

export function exploreDemo() {
  updateData((data) => activateDemo(data));
}

export function resetDemo() {
  updateData((data) => data.demo ? { ...data, demo: createDemoFarm() } : data);
}

export function switchWorkspace(kind: WorkspaceKind) {
  updateData((data) => data[kind] ? { ...data, active: kind } : data);
}

export function finishOnboarding(workspace: Workspace) {
  const validated = workspaceSchema.safeParse(workspace);
  return validated.success && updateData((data) =>
    data.personal ? { ...data, active: "personal" } :
      { ...data, personal: validated.data, active: "personal" });
}

function updateWorkspace(kind: WorkspaceKind, update: (workspace: Workspace) => Workspace) {
  return updateData((data) => {
    const workspace = data[kind];
    if (!workspace || data.active !== kind) return data;
    const next = update(workspace);
    if (next === workspace) return data;
    const validated = workspaceSchema.safeParse(next);
    return validated.success ? replaceWorkspace(data, kind, validated.data) : data;
  });
}

export function updatePreferences(preferences: Partial<ApplicationPreferences>) {
  return updateData((data) => {
    const validated = preferencesSchema.safeParse({ ...data.preferences, ...preferences });
    return validated.success ? { ...data, preferences: validated.data } : data;
  });
}

function updateActive(update: (workspace: Workspace) => Workspace) {
  const kind = getSnapshot().data.active;
  return kind ? updateWorkspace(kind, update) : false;
}

export const LocalDemoRepository: FarmRepository = {
  async onboard(workspace, language) {
    updatePreferences({ language });
    return finishOnboarding(workspace);
  },
  async saveDraft() { return false; },
  async saveProfile(profile, farm) {
    return updateActive((workspace) => ({ ...workspace, profile: { ...workspace.profile, ...profile }, farm: { ...workspace.farm, ...farm } }));
  },
  async setLanguage(language) { return updatePreferences({ language }); },
  async savePond(pond) { return updateActive((workspace) => savePond(workspace, pond)); },
  async saveCrop(pondId, crop) {
    return updateActive((workspace) => {
      const pond = workspace.ponds.find(({ id }) => id === pondId);
      return pond ? savePond(workspace, { ...pond, crop }) : workspace;
    });
  },
  async createActivity(command) {
    if (command.source === "voice" && getSnapshot().data.active !== "demo") return false;
    return updateActive((workspace) => saveActivity(workspace, { ...command.activity, id: command.idempotencyKey }, "add"));
  },
  async editActivity(activity) { return updateActive((workspace) => saveActivity(workspace, activity, "edit")); },
  async deleteActivity(id) { return updateActive((workspace) => removeActivity(workspace, id)); },
};

export function DocumentLanguage() {
  const { data, mode } = useFarmStore();
  const pathname = usePathname();
  const { language } = data.preferences;
  useEffect(() => {
    if (mode === "account" || !pathname.startsWith("/account")) document.documentElement.lang = language;
  }, [language, mode, pathname]);
  return null;
}
