import { z } from "zod";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getSiteOrigin } from "@/lib/supabase/config";
import { createTtsHandler } from "@/lib/speech/tts-endpoint";
import { cloudVoice } from "@/lib/speech/tts-settings";

export const runtime = "nodejs";
export const maxDuration = 15;

export const POST = createTtsHandler({
  origin: getSiteOrigin,
  getService: cloudVoice,
  async getAccount(signal) {
    const client = await createSupabaseServerClient();
    if (!client) return null;
    const { data, error } = await client.auth.getClaims();
    signal.throwIfAborted();
    const id = z.uuid().safeParse(data?.claims.sub);
    return error || !id.success || data?.claims.is_anonymous === true ? null : id.data;
  },
});
