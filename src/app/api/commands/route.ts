import { createCommandHandler } from "@/lib/ai/endpoint";
import { commandSettings, openAICommandProvider } from "@/lib/ai/openai";
import { getCommandSession } from "@/lib/ai/supabase";
import { getSiteOrigin } from "@/lib/supabase/config";
import { voiceExecutionSecret } from "@/lib/commands/settings";

export const runtime = "nodejs";
export const maxDuration = 45;

export const POST = createCommandHandler({
  getSession: getCommandSession,
  getSiteOrigin,
  getService() {
    const settings = commandSettings();
    if (!settings) return null;
    return { provider: openAICommandProvider(settings), secret: voiceExecutionSecret() ?? settings.key, ttlMinutes: settings.ttlMinutes };
  },
});
