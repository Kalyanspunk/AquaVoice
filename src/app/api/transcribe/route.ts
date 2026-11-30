import { createTranscribeHandler, quotaResultSchema } from "@/lib/speech/endpoint";
import { SpeechFailure } from "@/lib/speech/contracts";
import { getOpenAIProvider } from "@/lib/speech/openai";
import { getSiteOrigin } from "@/lib/supabase/config";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export const runtime = "nodejs";
export const maxDuration = 60;

export const POST = createTranscribeHandler({
  getSiteOrigin,
  async getSession() {
    const client = await createSupabaseServerClient();
    if (!client) return null;
    const { data, error } = await client.auth.getClaims();
    if (error?.status === 0 || (error?.status ?? 0) >= 500) throw new SpeechFailure("providerUnavailable");
    if (error || !data?.claims.sub || data.claims.is_anonymous === true) return null;
    return {
      async reserve(id, signal) {
        const { data, error } = await client.rpc("aq_claim_transcription", { p_request_id: id }).abortSignal(signal);
        if (error?.code === "42501") return { state: "forbidden" };
        if (error?.code === "PGRST202" || error?.code === "42883") throw new SpeechFailure("unconfigured");
        const parsed = quotaResultSchema.safeParse(data);
        if (error || !parsed.success) throw new SpeechFailure("providerUnavailable");
        return parsed.data;
      },
    };
  },
  getProvider: getOpenAIProvider,
});
