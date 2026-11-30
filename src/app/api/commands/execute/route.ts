import { voiceExecutionRoute } from "@/lib/commands/supabase";

export const runtime = "nodejs";
export const maxDuration = 20;
export const POST = voiceExecutionRoute("execute");
