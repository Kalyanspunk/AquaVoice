import "server-only";

import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getSiteOrigin } from "@/lib/supabase/config";
import { ExecutionFailure, type ExecutionOperation, type ExecutionRequest } from "./contracts";
import { createExecutionHandler } from "./execution";
import { voiceExecutionSecret } from "./settings";

export function voiceExecutionRoute(operation: ExecutionOperation) {
  return createExecutionHandler(operation, {
    configured: () => Boolean(voiceExecutionSecret()),
    origin: getSiteOrigin,
    async getSession(signal) {
      const client = await createSupabaseServerClient();
      if (!client) return null;
      const { data, error } = await client.auth.getClaims();
      signal.throwIfAborted();
      if (error?.status === 0 || (error?.status ?? 0) >= 500) throw new ExecutionFailure("network");
      if (error || !data?.claims.sub || data.claims.is_anonymous === true) return null;
      return {
        async run(step: ExecutionOperation, reference: ExecutionRequest, signal: AbortSignal) {
          const result = await client.rpc("aq_voice_execution", {
            p_conversation: reference.conversationId, p_command: reference.commandId, p_revision: reference.revision,
            p_request: reference.requestId, p_operation: step,
          }).abortSignal(signal);
          signal.throwIfAborted();
          if (!result.error) return result.data;
          const { code } = result.error;
          if (code === "PGRST202" || code === "42883") throw new ExecutionFailure("configuration");
          if (code === "PGRST301" || code === "PGRST303") throw new ExecutionFailure("authentication");
          if (code === "42501") throw new ExecutionFailure("forbidden");
          if (code.startsWith("22") || code.startsWith("23")) throw new ExecutionFailure("invalid_activity");
          throw new ExecutionFailure("network");
        },
      };
    },
  });
}
