import { z } from "zod";

import { accountActivitySchema, cropSchema, farmSchema, pondSchema, preferencesSchema, profileSchema, workspaceSchema } from "./schemas";
import type { Activity, CropCycle, Farm, FarmerProfile, Pond, Workspace } from "@/types/farm";
import type { WelcomeLanguage } from "@/types/localization";

const languageSchema = preferencesSchema.shape.language;
const accountPond = pondSchema.extend({ id: z.uuid() });

const draftSchema = z.object({ profile: profileSchema, farm: farmSchema, ponds: z.array(accountPond).max(200) });
export type OnboardingDraft = z.infer<typeof draftSchema>;
export const workspaceResultSchema = z.object({ workspace: workspaceSchema.nullable(), language: languageSchema, draft: draftSchema.nullish() });
export type WorkspaceResult = z.infer<typeof workspaceResultSchema>;

export const farmCommandSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("onboard"), profile: profileSchema, farm: farmSchema, ponds: z.array(accountPond).max(200), language: languageSchema }),
  z.object({ kind: z.literal("draft"), draft: draftSchema }),
  z.object({ kind: z.literal("profile"), profile: profileSchema, farm: farmSchema }),
  z.object({ kind: z.literal("language"), language: languageSchema }),
  z.object({ kind: z.literal("pond"), pond: accountPond }),
  z.object({ kind: z.literal("crop"), pondId: z.uuid(), crop: cropSchema }),
  z.object({ kind: z.literal("create"), activity: accountActivitySchema, source: z.enum(["manual", "voice"]), idempotencyKey: z.uuid() }),
  z.object({ kind: z.literal("edit"), activity: accountActivitySchema }),
  z.object({ kind: z.literal("delete"), id: z.uuid() }),
]);

export type FarmCommand = z.infer<typeof farmCommandSchema>;
export type ActivityCommand = Extract<FarmCommand, { kind: "create" }>;
export type RepositoryError = "session" | "unavailable" | "configuration" | "invalid" | "conflict" | "refresh";
export type RepositoryResult =
  | { ok: true; data: WorkspaceResult }
  | { ok: false; reason: RepositoryError };

export interface FarmRepository {
  onboard(workspace: Workspace, language: WelcomeLanguage): Promise<boolean>;
  saveDraft(draft: OnboardingDraft): Promise<boolean>;
  saveProfile(profile: FarmerProfile, farm: Farm): Promise<boolean>;
  setLanguage(language: WelcomeLanguage): Promise<boolean>;
  savePond(pond: Pond): Promise<boolean>;
  saveCrop(pondId: string, crop: CropCycle): Promise<boolean>;
  createActivity(command: ActivityCommand): Promise<boolean>;
  editActivity(activity: Activity): Promise<boolean>;
  deleteActivity(id: string): Promise<boolean>;
}
