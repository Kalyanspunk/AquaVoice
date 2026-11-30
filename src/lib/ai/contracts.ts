import { z } from "zod";

import { accountActivitySchema, expenseCategories, measurementKeys } from "@/lib/farm/schemas";
import { queryTypes, reportRange } from "@/lib/queries/contracts";
export { queryTypes } from "@/lib/queries/contracts";

export const commandActivityTypes = ["feed", "water_quality", "expense", "mortality", "medicine", "sale", "note"] as const;
export const activityKind = z.enum(commandActivityTypes);
export const queryKind = z.enum(queryTypes);
export const entityKeys = ["pond", "date", "time", "quantity", "unit", "amount", "currency", "price_basis",
  "category", "description", "feed_type", "count", "reason", "product", "purpose", "buyer", "note",
  "ph", "oxygen", "oxygen_unit", "temperature", "temperature_unit", "salinity", "salinity_unit",
  "ammonia", "ammonia_unit", "date_range", "measurement", "other_pond", "compare_range", "expense_scope"] as const;
export const entityKey = z.enum(entityKeys);
export type EntityKey = z.infer<typeof entityKey>;
const entityValue = z.string().trim().min(1).max(500);
const extractedEntities = z.array(z.strictObject({ field: entityKey, value: entityValue })).max(22);
const simpleIntent = <T extends string>(intent: T) => z.strictObject({ intent: z.literal(intent) });

export const modelOutputSchema = z.strictObject({
  command: z.discriminatedUnion("intent", [
    z.strictObject({ intent: z.literal("create_activity"), activity_type: activityKind, entities: extractedEntities }),
    z.strictObject({ intent: z.literal("query_farm_data"), query_type: queryKind, entities: extractedEntities }),
    z.strictObject({ intent: z.literal("report_followup"), entities: extractedEntities }),
    z.strictObject({ intent: z.literal("correct_pending_command"), activity_type: activityKind.nullable(), entities: extractedEntities }),
    z.strictObject({ intent: z.literal("clarify_command"), entities: extractedEntities }),
    simpleIntent("confirm_command"), simpleIntent("cancel_command"), simpleIntent("help"),
    simpleIntent("unsupported"), simpleIntent("unknown"), simpleIntent("multiple_activities"),
  ]),
});
export type ModelCommand = z.infer<typeof modelOutputSchema>["command"];

const fieldsSchema = z.partialRecord(entityKey, entityValue.optional());
export type EntityFields = z.infer<typeof fieldsSchema>;
const id = z.uuid();
const revision = z.number().int().min(0).max(2_147_483_646);
const draftBase = { id, fields: fieldsSchema, activePondId: id.nullable(), referenceDay: z.iso.date() };
export const draftSchema = z.discriminatedUnion("kind", [
  z.strictObject({ ...draftBase, kind: z.literal("activity"), type: activityKind }),
  z.strictObject({ ...draftBase, kind: z.literal("query"), type: queryKind }),
]);
export type CommandDraft = z.infer<typeof draftSchema>;
export const pondChoiceSchema = z.strictObject({ id, name: z.string().trim().min(1).max(80) });
export type PondChoice = z.infer<typeof pondChoiceSchema>;

export const questionSchema = z.strictObject({
  code: z.enum(["missing", "invalid", "unknownPond", "ambiguousPond", "ambiguousActivity", "multipleActivities", "replace", "confirm", "unclear"]),
  field: z.union([entityKey, z.literal("water")]).optional(),
  ponds: z.array(pondChoiceSchema).max(200).optional(),
});
export type CommandQuestion = z.infer<typeof questionSchema>;
const date = z.iso.date();
export const preparedQuerySchema = z.strictObject({
  type: queryKind,
  pond: pondChoiceSchema.nullable(),
  otherPond: pondChoiceSchema.optional(), compareRange: reportRange.optional(),
  farmOnly: z.literal(true).optional(),
  from: date.nullable(), to: date.nullable(),
  measurement: z.enum(measurementKeys).optional(),
  category: z.enum(expenseCategories).optional(),
});
export type PreparedQuery = z.infer<typeof preparedQuerySchema>;
export const activityPreviewSchema = z.strictObject({
  activity: accountActivitySchema,
  pond: pondChoiceSchema.nullable(),
  time: z.iso.time().optional(),
  dateDefaulted: z.boolean(),
});
export type ActivityPreview = z.infer<typeof activityPreviewSchema>;
export const snapshotSchema = z.strictObject({
  revision,
  expiresAt: z.iso.datetime(),
  status: z.enum(["idle", "clarification_required", "awaiting_confirmation", "confirmed", "cancelled", "query_ready", "unsupported"]),
  pending: draftSchema.nullable(), replacement: draftSchema.nullable(),
  preview: activityPreviewSchema.nullable(), query: preparedQuerySchema.nullable(), question: questionSchema.nullable(),
  reportContext: preparedQuerySchema.nullable().optional(),
  notice: z.enum(["help", "unsupported", "unknown", "corrected", "cancelled"]).nullable(),
});
export type CommandSnapshot = z.infer<typeof snapshotSchema>;
export const viewSchema = snapshotSchema.omit({ pending: true, replacement: true, reportContext: true }).extend({
  pendingId: id.nullable(), replacing: z.boolean(),
});
export type CommandView = z.infer<typeof viewSchema>;
export function commandView(snapshot: CommandSnapshot): CommandView {
  return viewSchema.parse({ revision: snapshot.revision, expiresAt: snapshot.expiresAt, status: snapshot.status,
    preview: snapshot.preview, query: snapshot.query, question: snapshot.question, notice: snapshot.notice,
    pendingId: snapshot.pending?.id ?? null, replacing: snapshot.replacement !== null });
}

export const commandActionSchema = z.discriminatedUnion("type", [
  z.strictObject({ type: z.literal("interpret"), transcript: z.string().trim().min(1).max(4_000), replaceDraft: z.literal(true).optional() }),
  z.strictObject({ type: z.enum(["confirm", "cancel", "replace", "keep", "skip_time"]) }),
  z.strictObject({ type: z.literal("choose_pond"), pondId: id }),
  z.strictObject({ type: z.literal("edit"), activity: accountActivitySchema }),
]);
export type CommandAction = z.infer<typeof commandActionSchema>;
export const commandRequestSchema = z.strictObject({
  conversationId: z.uuidv4(), requestId: z.uuidv4(), revision, pendingId: id.nullable(),
  farmId: id.optional(), activePondId: id.optional(),
  language: z.enum(["en", "te"]), action: commandActionSchema,
});
export type CommandRequest = z.infer<typeof commandRequestSchema>;
export const commandErrorSchema = z.enum(["invalid", "empty", "authentication", "farm", "configuration", "forbidden",
  "rate_limited", "stale", "expired", "busy", "timeout", "provider", "output", "network"]);
export type CommandError = z.infer<typeof commandErrorSchema>;
export const commandResponseSchema = z.discriminatedUnion("ok", [
  z.strictObject({ ok: z.literal(true), view: viewSchema, voiceTicket: z.string().max(8000).optional() }),
  z.strictObject({ ok: z.literal(false), code: commandErrorSchema,
    retryAfter: z.number().int().positive().optional(), view: viewSchema.optional() }),
]);
export type CommandResponse = z.infer<typeof commandResponseSchema>;

export type ExtractionInput = {
  transcript: string;
  language: CommandRequest["language"];
  today: string;
  timezone: "Asia/Kolkata";
  ponds: string[];
  activePond: string | null;
  pending: { kind: CommandDraft["kind"]; type: CommandDraft["type"]; fields: EntityFields; question?: CommandQuestion["field"] } | null;
  replacementPending: boolean;
  report?: { type: PreparedQuery["type"]; pond: string | null; from: string | null; to: string | null; measurement?: PreparedQuery["measurement"] };
};
export interface CommandProvider {
  extract(input: ExtractionInput, signal: AbortSignal): Promise<unknown>;
}

export class CommandFailure extends Error {
  constructor(readonly code: CommandError) { super(code); }
}
