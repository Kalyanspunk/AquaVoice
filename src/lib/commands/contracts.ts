import { z } from "zod";

import { accountActivitySchema } from "@/lib/farm/schemas";

export const executionReferenceSchema = z.strictObject({
  conversationId: z.uuidv4(), commandId: z.uuid(), revision: z.number().int().positive().max(2_147_483_646),
});
export const executionRequestSchema = executionReferenceSchema.extend({ requestId: z.uuidv4() });
export const undoRequestSchema = executionRequestSchema.extend({ confirmed: z.literal(true) });
export type ExecutionReference = z.infer<typeof executionReferenceSchema>;
export type ExecutionRequest = z.infer<typeof executionRequestSchema>;
export type ExecutionOperation = "execute" | "status" | "undo";

export const executionErrorSchema = z.enum([
  "invalid", "authentication", "forbidden", "configuration", "expired", "stale", "unconfirmed", "invalid_activity",
  "busy", "rate_limited", "timeout", "network", "undo_unavailable",
]);
export type ExecutionError = z.infer<typeof executionErrorSchema>;
const error = z.strictObject({ ok: z.literal(false), code: executionErrorSchema });
const stored = z.strictObject({
  ok: z.literal(true), state: z.enum(["saved", "already_saved"]),
  activity: accountActivitySchema.refine((activity) => activity.source === "voice" && !!activity.occurredAt),
  undoUntil: z.iso.datetime({ offset: true }).nullable(),
  voiceTicket: z.string().max(8000).optional(),
});
const terminal = z.strictObject({ ok: z.literal(true), state: z.enum(["undone", "removed"]), activityId: z.uuid() });
const ready = z.strictObject({ ok: z.literal(true), state: z.literal("ready") });
export const executionResponseSchema = z.union([error, stored, terminal, ready]);
export type ExecutionResponse = z.infer<typeof executionResponseSchema>;
export type SavedExecution = z.infer<typeof stored>;
export const voiceRecoveryKey = "aquavoice:voice-execution";

export class ExecutionFailure extends Error {
  constructor(readonly code: ExecutionError) { super(code); }
}
