import type { z } from "zod";
import type {
  activitySchema, cropSchema, farmSchema, localDataSchema, pondSchema, preferencesSchema,
  profileSchema, workspaceSchema,
} from "@/lib/farm/schemas";

export type FarmerProfile = z.infer<typeof profileSchema>;
export type Farm = z.infer<typeof farmSchema>;
export type CropCycle = z.infer<typeof cropSchema>;
export type Pond = z.infer<typeof pondSchema>;
export type Activity = z.infer<typeof activitySchema>;
export type ActivityType = Activity["type"];
export type FeedEntry = Extract<Activity, { type: "feed" }>;
export type WaterReading = Extract<Activity, { type: "water" }>;
export type Expense = Extract<Activity, { type: "expense" }>;
export type MortalityEntry = Extract<Activity, { type: "mortality" }>;
export type MedicineEntry = Extract<Activity, { type: "medicine" }>;
export type SalesEntry = Extract<Activity, { type: "sales" }>;
export type ApplicationPreferences = z.infer<typeof preferencesSchema>;
export type Workspace = z.infer<typeof workspaceSchema>;
export type LocalData = z.infer<typeof localDataSchema>;
export type WorkspaceKind = NonNullable<LocalData["active"]>;

export type VoiceCommand =
  | "feed" | "feed-telugu" | "ph" | "diesel" | "mortality" | "feed-total"
  | "medicine" | "sales" | "note" | "missing-pond" | "transcription-error";
