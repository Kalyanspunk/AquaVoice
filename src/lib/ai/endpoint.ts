import { createHmac, timingSafeEqual } from "node:crypto";
import { z } from "zod";

import { farmDay } from "@/lib/farm/dates";
import { allowsAppOrigin } from "@/lib/http/origin";
import { jsonBody, withinSignal as abortable } from "@/lib/http/body";
import { advanceCommand, extractionInput, isPendingReference, localDecision, parseDecision } from "./conversation";
import { commandRequestSchema, commandView, CommandFailure, snapshotSchema,
  type CommandError, type CommandProvider, type CommandRequest, type CommandResponse, type CommandSnapshot, type PondChoice } from "./contracts";

const MAX_BODY = 24_576;
const timeoutMs = 32_000;
export const commandClaimSchema = z.discriminatedUnion("state", [
  z.object({ state: z.literal("accepted"), snapshot: z.string().nullable() }),
  z.object({ state: z.literal("stale"), snapshot: z.string().nullable() }),
  z.object({ state: z.enum(["busy", "limited"]), retryAfter: z.number().int().positive() }),
  z.object({ state: z.enum(["expired", "duplicate"]) }),
]);

export type CommandSession = {
  accountId: string;
  farmId: string;
  ponds: PondChoice[];
  claim(request: CommandRequest, signal: AbortSignal): Promise<z.infer<typeof commandClaimSchema>>;
  finish(request: CommandRequest, snapshot: string | null, ttl: number, signal: AbortSignal): Promise<boolean>;
};
type StoreScope = Pick<CommandSession, "accountId" | "farmId"> & Pick<CommandRequest, "conversationId">;

function sign(payload: string, scope: StoreScope, secret: string) {
  return createHmac("sha256", secret)
    .update(["aquavoice-command-v1", scope.accountId.toLowerCase(), scope.farmId.toLowerCase(), scope.conversationId.toLowerCase(), payload].join("\n")).digest();
}

function seal(snapshot: CommandSnapshot, scope: StoreScope, secret: string) {
  const payload = JSON.stringify(snapshotSchema.parse(snapshot));
  return sign(payload, scope, secret).toString("base64url") + "." + payload;
}

function unseal(value: string | null, scope: StoreScope, secret: string, now: Date) {
  if (value === null) return null;
  const signature = value.slice(0, 43);
  if (!/^[A-Za-z0-9_-]{43}$/.test(signature) || value[43] !== ".") throw new CommandFailure("expired");
  const payload = value.slice(44);
  const bytes = Buffer.from(signature, "base64url");
  if (bytes.length !== 32 || !timingSafeEqual(bytes, sign(payload, scope, secret))) throw new CommandFailure("expired");
  try {
    const snapshot = snapshotSchema.parse(JSON.parse(payload));
    if (snapshot.expiresAt <= now.toISOString()) throw new CommandFailure("expired");
    return snapshot;
  } catch {
    throw new CommandFailure("expired");
  }
}

const statuses: Record<CommandError, number> = {
  invalid: 400, empty: 422, authentication: 401, farm: 403, configuration: 503, forbidden: 403, rate_limited: 429,
  stale: 409, expired: 409, busy: 409, timeout: 504, provider: 503, output: 502, network: 503,
};
function json(payload: CommandResponse) {
  const headers = new Headers({ "Cache-Control": "private, no-store", "Referrer-Policy": "no-referrer" });
  if (!payload.ok && payload.retryAfter) headers.set("Retry-After", String(payload.retryAfter));
  return Response.json(payload, { status: payload.ok ? 200 : statuses[payload.code], headers });
}
const fail = (code: CommandError) => json({ ok: false, code });

export function createCommandHandler(dependencies: {
  getSession: (signal: AbortSignal) => Promise<CommandSession | null>;
  getService: () => { provider: CommandProvider; secret: string; ttlMinutes: number } | null;
  getSiteOrigin?: () => string | null;
  timeoutMs?: number;
  now?: () => Date;
  voiceTicket?: (accountId: string, view: ReturnType<typeof commandView>) => string | undefined;
}) {
  return async function commands(request: Request) {
    if (!allowsAppOrigin(request, dependencies.getSiteOrigin?.())) return fail("forbidden");
    const timeout = AbortSignal.timeout(dependencies.timeoutMs ?? timeoutMs);
    const signal = AbortSignal.any([request.signal, timeout]);
    let release: (() => Promise<boolean>) | undefined;
    try {
      const session = await abortable(dependencies.getSession(signal), signal);
      if (!session) return fail("authentication");
      const raw = await jsonBody(request, MAX_BODY, signal);
      const input = commandRequestSchema.safeParse(raw);
      if (!input.success) {
        const empty = input.error.issues.some(({ path, code }) => path[0] === "action" && path[1] === "transcript" && code === "too_small");
        return fail(empty ? "empty" : "invalid");
      }
      const turn = input.data;
      if ((turn.farmId && turn.farmId !== session.farmId) ||
        (turn.activePondId && !session.ponds.some(({ id }) => id === turn.activePondId))) return fail("farm");
      const service = dependencies.getService();
      if (!service) return fail("configuration");
      const claim = await abortable(session.claim(turn, signal), signal);
      if (claim.state === "expired") return fail("expired");
      if (claim.state === "duplicate") return fail("busy");
      if (claim.state === "busy" || claim.state === "limited") return json({
        ok: false, code: claim.state === "busy" ? "busy" : "rate_limited", retryAfter: claim.retryAfter,
      });
      if (claim.state === "accepted") release = () => session.finish(turn, null, service.ttlMinutes, AbortSignal.timeout(1_500));
      const now = dependencies.now?.() ?? new Date();
      const scope = { ...session, conversationId: turn.conversationId };
      if (!("snapshot" in claim)) return fail("busy");
      const current = unseal(claim.snapshot, scope, service.secret, now);
      if (claim.state === "stale" || !isPendingReference(turn, current)) return json({
        ok: false, code: "stale", view: current ? commandView(current) : undefined,
      });
      const context = { now, today: farmDay(now), ponds: session.ponds };
      let decision = localDecision(turn, current, context.ponds);
      if (!decision && turn.action.type === "interpret") {
        decision = parseDecision(await abortable(service.provider.extract(extractionInput(turn, current, context), signal), signal));
      }
      const next = advanceCommand(turn, current, context, service.ttlMinutes, decision);
      const token = seal(next, scope, service.secret);
      const committed = await abortable(session.finish(turn, token, service.ttlMinutes, signal), signal);
      if (!committed) return fail("stale");
      release = undefined;
      const view = commandView(next);
      return json({ ok: true, view, voiceTicket: dependencies.voiceTicket?.(session.accountId, view) });
    } catch (error) {
      if (error instanceof CommandFailure) return fail(error.code);
      return fail(timeout.aborted ? "timeout" : request.signal.aborted ? "network" : "provider");
    } finally {
      if (release) await release().catch(() => {});
    }
  };
}
