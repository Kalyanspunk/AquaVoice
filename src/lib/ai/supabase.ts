import "server-only";

import { z } from "zod";

import { createSupabaseServerClient } from "@/lib/supabase/server";
import { CommandFailure, pondChoiceSchema, type CommandRequest } from "./contracts";
import { commandClaimSchema, type CommandSession } from "./endpoint";

const farmScope = z.object({ id: z.uuid(), timezone: z.literal("Asia/Kolkata") });

function databaseError(code?: string) {
  if (code === "PGRST202" || code === "42883") return new CommandFailure("configuration");
  if (code === "PGRST301" || code === "PGRST303") return new CommandFailure("authentication");
  if (code === "42501") return new CommandFailure("farm");
  return new CommandFailure("network");
}

export async function getCommandSession(signal: AbortSignal): Promise<CommandSession | null> {
  const client = await createSupabaseServerClient();
  if (!client) return null;
  const { data, error } = await client.auth.getClaims();
  if (error?.status === 0 || (error?.status ?? 0) >= 500) throw new CommandFailure("network");
  const owner = z.uuid().safeParse(data?.claims.sub);
  if (error || !owner.success || data?.claims.is_anonymous === true) return null;

  const farm = await client.from("farms").select("id,timezone").eq("owner_id", owner.data).abortSignal(signal).maybeSingle();
  if (farm.error) throw databaseError(farm.error.code);
  if (!farm.data) throw new CommandFailure("farm");
  const scope = farmScope.safeParse(farm.data);
  if (!scope.success) throw new CommandFailure("configuration");
  const farmId = scope.data.id;
  const rows = await client.from("ponds").select("id,name").eq("farm_id", farmId).order("name").abortSignal(signal);
  if (rows.error) throw databaseError(rows.error.code);
  const ponds = z.array(pondChoiceSchema).safeParse(rows.data);
  if (!ponds.success) throw new CommandFailure("configuration");
  const args = (turn: CommandRequest) => ({
    p_farm: farmId, p_conversation: turn.conversationId, p_request: turn.requestId, p_revision: turn.revision,
  });

  return {
    accountId: owner.data, farmId, ponds: ponds.data,
    async claim(turn, signal) {
      const result = await client.rpc("aq_begin_command", args(turn)).abortSignal(signal);
      if (result.error) throw databaseError(result.error.code);
      const parsed = commandClaimSchema.safeParse(result.data);
      if (!parsed.success) throw new CommandFailure("configuration");
      return parsed.data;
    },
    async finish(turn, snapshot, ttl, signal) {
      // Omitting p_snapshot releases the reservation and preserves the prior revision.
      const result = await client.rpc("aq_end_command", {
        ...args(turn), ...(snapshot !== null ? { p_snapshot: snapshot } : {}), p_ttl: ttl,
      }).abortSignal(signal);
      if (result.error) throw databaseError(result.error.code);
      return result.data === true;
    },
  };
}
