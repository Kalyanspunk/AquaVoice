import { z } from "zod";

export const speciesValues = ["vannamei", "tiger", "other"] as const;
export const expenseCategories = ["fuel", "feed", "power", "labour", "supplies", "other"] as const;
export const activityTypes = ["feed", "water", "expense", "mortality", "medicine", "sales", "note"] as const;
export const waterKeys = ["ph", "oxygen", "temperature", "salinity"] as const;
export const measurementKeys = [...waterKeys, "ammonia"] as const;
export const voiceStyles = ["mixed", "telugu", "english"] as const;

const name = z.string().trim().min(1).max(80);
const shortText = z.string().trim().max(100);
const id = z.string().min(1).max(100);
const amount = z.number().min(0).max(10_000_000);
const quantity = z.number().min(0).max(100_000);

export const profileSchema = z.object({ name, phone: z.string().trim().max(30).optional() });
export const farmSchema = z.object({ name, location: shortText, district: shortText.optional(), state: shortText.optional() });
export const cropSchema = z.object({
  id: z.uuid().optional(),
  species: z.enum(speciesValues).optional(),
  stockedOn: z.iso.date().optional(),
  initialStock: z.number().int().positive().max(2_147_483_647).optional(),
  status: z.enum(["planned", "active", "harvested", "closed"]).optional(),
  harvestedOn: z.iso.date().optional(),
}).refine((crop) => (crop.status !== "active" || Boolean(crop.stockedOn)) &&
  (crop.status === "harvested") === Boolean(crop.harvestedOn) &&
  (!crop.harvestedOn || Boolean(crop.stockedOn && crop.harvestedOn >= crop.stockedOn)));
export const pondDetailsSchema = z.object({
  name,
  acres: z.number().positive().max(100_000).optional(),
  crop: cropSchema,
  status: z.enum(["open", "closed"]).optional(),
});
export const pondSchema = pondDetailsSchema.extend({ id });

const activityBase = z.object({
  id,
  pondId: id.nullable(),
  date: z.iso.date(),
  createdAt: z.iso.datetime(),
  occurredAt: z.iso.datetime().optional(),
  timeSpecified: z.boolean().optional(),
  notes: z.string().trim().max(500),
  cropCycleId: z.uuid().optional(),
  source: z.enum(["manual", "voice"]).optional(),
});

const variants = z.discriminatedUnion("type", [
  activityBase.extend({ type: z.literal("feed"), kg: quantity, feedType: shortText.optional(), feedingTime: z.iso.time().optional() }),
  activityBase.extend({
    type: z.literal("water"),
    ph: z.number().min(0).max(14).optional(),
    oxygen: z.number().min(0).max(50).optional(),
    temperature: z.number().min(0).max(60).optional(),
    salinity: z.number().min(0).max(100).optional(),
    ammonia: z.number().min(0).max(50).optional(),
  }),
  activityBase.extend({ type: z.literal("expense"), inr: amount, category: z.enum(expenseCategories), description: z.string().max(500).optional() }),
  activityBase.extend({ type: z.literal("mortality"), count: z.number().int().min(0).max(10_000_000), suspectedReason: shortText.optional() }),
  activityBase.extend({
    type: z.literal("medicine"), product: name, dose: shortText,
    quantity: quantity.positive().optional(), unit: z.string().trim().min(1).max(30).optional(), purpose: shortText.optional(),
  }),
  activityBase.extend({ type: z.literal("sales"), inr: amount, kg: quantity.optional(), buyer: shortText.optional() }),
  activityBase.extend({ type: z.literal("note"), notes: z.string().trim().min(1).max(500) }),
]);

export const activitySchema = variants.superRefine((value, ctx) => {
  if (["feed", "water", "mortality", "medicine"].includes(value.type) && !value.pondId) {
    ctx.addIssue({ code: "custom", path: ["pondId"], message: "Pond required" });
  }
  if (value.type === "water" && measurementKeys.every((key) => value[key] === undefined)) {
    ctx.addIssue({ code: "custom", path: ["water"], message: "Reading required" });
  }
});

export const accountActivitySchema = activitySchema.superRefine((activity, ctx) => {
  if (!z.uuid().safeParse(activity.id).success || (activity.pondId && !z.uuid().safeParse(activity.pondId).success)) {
    ctx.addIssue({ code: "custom", path: ["id"], message: "Invalid account record ID" });
  }
  if (activity.type === "medicine" && (!activity.quantity || !activity.unit)) {
    ctx.addIssue({ code: "custom", path: ["quantity"], message: "Treatment quantity and unit required" });
  }
  if (activity.type === "sales" && activity.kg === undefined) {
    ctx.addIssue({ code: "custom", path: ["kg"], message: "Sales quantity required" });
  }
  if ((activity.type === "sales" || activity.type === "expense") && !z.number().multipleOf(0.01).safeParse(activity.inr).success) {
    ctx.addIssue({ code: "custom", path: ["inr"], message: "Use at most two decimal places for INR" });
  }
});

export const workspaceSchema = z.object({
  profile: profileSchema,
  farm: farmSchema,
  ponds: z.array(pondSchema),
  activities: z.array(activitySchema),
}).superRefine((workspace, ctx) => {
  const pondIds = new Set(workspace.ponds.map((pond) => pond.id));
  const activityIds = new Set(workspace.activities.map((activity) => activity.id));
  if (pondIds.size !== workspace.ponds.length || activityIds.size !== workspace.activities.length ||
      workspace.activities.some((activity) => activity.pondId && !pondIds.has(activity.pondId))) {
    ctx.addIssue({ code: "custom", message: "Invalid record references" });
  }
});

export const preferencesSchema = z.object({
  language: z.enum(["en", "te"]),
  voiceStyle: z.enum(voiceStyles),
});

export const localDataSchema = z.object({
  version: z.literal(1),
  preferences: preferencesSchema,
  active: z.enum(["personal", "demo"]).nullable(),
  personal: workspaceSchema.nullable(),
  demo: workspaceSchema.nullable(),
}).refine((data) => !data.active || data[data.active] !== null);
