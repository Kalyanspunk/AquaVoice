import "server-only";

import OpenAI from "openai";
import { zodTextFormat } from "openai/helpers/zod";
import { z } from "zod";

import { CommandFailure, modelOutputSchema, type CommandProvider } from "./contracts";
import { commandInstructions } from "./prompt";

const settingsSchema = z.strictObject({
  provider: z.literal("openai"),
  key: z.string().regex(/^sk-[A-Za-z0-9_-]{24,}$/),
  model: z.string().regex(/^[a-zA-Z0-9._:-]{1,120}$/),
  ttlMinutes: z.coerce.number().int().min(5).max(30),
});

export function commandSettings() {
  const settings = settingsSchema.safeParse({
    provider: process.env.AI_COMMAND_PROVIDER || "openai",
    key: process.env.OPENAI_API_KEY,
    model: process.env.OPENAI_COMMAND_MODEL || "gpt-4.1-mini",
    ttlMinutes: process.env.AI_COMMAND_TTL_MINUTES || 15,
  });
  return settings.success ? settings.data : null;
}

export function openAICommandProvider(settings: NonNullable<ReturnType<typeof commandSettings>>): CommandProvider {
  const client = new OpenAI({
    apiKey: settings.key, baseURL: "https://api.openai.com/v1", maxRetries: 0, timeout: 24_000, logLevel: "off",
  });
  return {
    async extract(input, signal) {
      try {
        const result = await client.responses.parse({
          model: settings.model, instructions: commandInstructions, input: JSON.stringify(input), store: false,
          max_output_tokens: 1_100,
          text: { format: zodTextFormat(modelOutputSchema, "aquavoice_command") },
        }, { signal });
        const parsed = modelOutputSchema.safeParse(result.output_parsed);
        if (!parsed.success) throw new CommandFailure("output");
        return parsed.data;
      } catch (error) {
        if (error instanceof CommandFailure) throw error;
        if (error instanceof OpenAI.APIConnectionTimeoutError) throw new CommandFailure("timeout");
        if (error instanceof OpenAI.APIError && error.status === 429) throw new CommandFailure("rate_limited");
        if (error instanceof OpenAI.APIError && [401, 403, 404].includes(error.status ?? 0)) throw new CommandFailure("configuration");
        if (error instanceof z.ZodError || error instanceof SyntaxError) throw new CommandFailure("output");
        throw new CommandFailure("provider");
      }
    },
  };
}
