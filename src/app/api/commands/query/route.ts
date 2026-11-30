import { createReportHandler } from "@/lib/queries/endpoint";
import { getReportSession } from "@/lib/queries/supabase";
import { cloudSpeechTicket } from "@/lib/speech/tts-settings";
import { getSiteOrigin } from "@/lib/supabase/config";

export const runtime = "nodejs";
export const maxDuration = 15;
export const POST = createReportHandler({ getSession: getReportSession, origin: getSiteOrigin, voiceTicket: cloudSpeechTicket });
