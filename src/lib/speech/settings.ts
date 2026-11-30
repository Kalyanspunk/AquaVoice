import "server-only";

import { z } from "zod";

const settings = z.object({
  provider: z.literal("openai"),
  model: z.enum(["gpt-4o-mini-transcribe", "gpt-4o-transcribe", "gpt-transcribe"]),
  key: z.string().regex(/^sk-[A-Za-z0-9_-]{24,}$/),
});

export function speechSettings() {
  const result = settings.safeParse({
    provider: process.env.SPEECH_PROVIDER || "openai",
    model: process.env.OPENAI_TRANSCRIPTION_MODEL || "gpt-4o-mini-transcribe",
    key: process.env.OPENAI_API_KEY,
  });
  return result.success ? result.data : null;
}
