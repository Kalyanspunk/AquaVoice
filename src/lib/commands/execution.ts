import { randomUUID } from "node:crypto";
import { z } from "zod";

import { activityPreviewSchema } from "@/lib/ai/contracts";
import { farmDay } from "@/lib/farm/dates";
import { jsonBody, withinSignal } from "@/lib/http/body";
import { allowsAppOrigin } from "@/lib/http/origin";
import { ExecutionFailure, executionRequestSchema, executionResponseSchema, undoRequestSchema,
  type ExecutionError, type ExecutionOperation, type ExecutionRequest, type ExecutionResponse } from "./contracts";

const readyWithPreview = z.strictObject({
  ok: z.literal(true), state: z.literal("ready"), preview: activityPreviewSchema,
});
const databaseResponse = z.union([readyWithPreview, executionResponseSchema]);
type ExecutionSession = {
  run(operation: ExecutionOperation, reference: ExecutionRequest, signal: AbortSignal): Promise<unknown>;
  voiceTicket?(result: Extract<ExecutionResponse, { activity: unknown }>, signal: AbortSignal): Promise<string | undefined>;
};
const alerts: Record<ExecutionError, number> = {
  invalid: 400, authentication: 401, forbidden: 403, configuration: 503,
  expired: 409, stale: 409, unconfirmed: 409, invalid_activity: 422, busy: 409, rate_limited: 429,
  timeout: 504, network: 503, undo_unavailable: 409,
};

function respond(value: ExecutionResponse) {
  return Response.json(value, { status: value.ok ? 200 : alerts[value.code], headers: {
    "Cache-Control": "private, no-store", "Referrer-Policy": "no-referrer",
  } });
}
const fail = (code: ExecutionError) => respond({ ok: false, code });

function checked(value: unknown) {
  const parsed = databaseResponse.safeParse(value);
  if (!parsed.success) throw new ExecutionFailure("network");
  return parsed.data;
}

export function createExecutionHandler(operation: ExecutionOperation, dependencies: {
  getSession(signal: AbortSignal): Promise<ExecutionSession | null>;
  configured(): boolean;
  origin?: () => string | null;
  timeoutMs?: number;
  today?: () => string;
}) {
  return async function handle(request: Request) {
    if (!allowsAppOrigin(request, dependencies.origin?.())) return fail("forbidden");
    const deadline = AbortSignal.timeout(dependencies.timeoutMs ?? 15_000);
    const signal = AbortSignal.any([request.signal, deadline]);
    try {
      const session = await withinSignal(dependencies.getSession(signal), signal);
      if (!session) return fail("authentication");
      const parsed = (operation === "undo" ? undoRequestSchema : executionRequestSchema).safeParse(await jsonBody(request, 2048, signal));
      if (!parsed.success) return fail("invalid");
      if (operation === "execute" && !dependencies.configured()) return fail("configuration");
      // Validate the current, database-verified preview again before writing.
      // The write RPC independently locks the row and rechecks the same revision.
      if (operation === "execute") {
        const candidate = checked(await withinSignal(session.run("status", { ...parsed.data, requestId: randomUUID() }, signal), signal));
        if (!candidate.ok || candidate.state !== "ready") return respond(candidate);
        if (!("preview" in candidate)) return fail("network");
        const activity = candidate.preview.activity;
        const today = dependencies.today?.() ?? farmDay();
        if (activity.id !== parsed.data.commandId || activity.source !== "voice" || activity.date > today || activity.date < "1900-01-01" ||
          (candidate.preview.pond?.id ?? null) !== activity.pondId) return fail("invalid_activity");
      }
      const result = checked(await withinSignal(session.run(operation, parsed.data, signal), signal));
      // Audio is optional. A synthesis lookup must never hide a committed save.
      if (result.ok && "activity" in result && session.voiceTicket) {
        const voiceTicket = await withinSignal(session.voiceTicket(result, signal), AbortSignal.timeout(1400)).catch(() => undefined);
        return respond({ ...result, voiceTicket });
      }
      return result.ok && result.state === "ready" ? respond({ ok: true, state: "ready" }) : respond(result);
    } catch (error) {
      return fail(deadline.aborted ? "timeout" : error instanceof ExecutionFailure ? error.code : "network");
    }
  };
}
