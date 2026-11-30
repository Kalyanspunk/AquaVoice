import "server-only";

import OpenAI from "openai";
import { z } from "zod";

import { AUDIO_LIMITS, languageCodeSchema, type SpeechProvider, SpeechFailure } from "./contracts";
import { speechSettings } from "./settings";

const terms = [
  "pond", "feed", "Vannamei", "shrimp", "pH", "dissolved oxygen", "DO", "salinity", "temperature",
  "ammonia", "aerator", "probiotic", "mortality", "diesel", "kilograms", "rupees",
];
const englishPrompt = "Transcribe the words in their original language. Preserve Telugu and English code-switching, quantities, and units.";
const teluguPrompt = "మాట్లాడిన భాషలోనే రాయండి. తెలుగు, ఇంగ్లీష్ కలిపి మాట్లాడితే అలాగే రాయండి. సంఖ్యలు, కొలతలు మార్చవద్దు.";
const resultSchema = z.object({ text: z.string(), languages: z.unknown().optional() });
const reportedLanguages = z.array(z.object({ code: languageCodeSchema })).max(12);

export function getOpenAIProvider(): SpeechProvider | null {
  const config = speechSettings();
  if (!config) return null;
  const client = new OpenAI({
    apiKey: config.key, baseURL: "https://api.openai.com/v1",
    timeout: AUDIO_LIMITS.providerTimeoutMs, maxRetries: 0, logLevel: "off",
  });
  return {
    id: "openai",
    async transcribe({ audio, language, signal }) {
      const fixedLanguage = language === "auto" ? undefined : language;
      const prompt = language === "te" ? teluguPrompt : englishPrompt;
      const currentModel = config.model === "gpt-transcribe";
      try {
        const response = await client.audio.transcriptions.create({
          file: audio, model: config.model, response_format: "json",
          ...(currentModel ? {
            prompt: fixedLanguage ? prompt : undefined,
            keywords: terms, languages: fixedLanguage ? [fixedLanguage] : ["te", "en"],
          } : {
            // The prompt's script can influence the output even without a language hint.
            prompt: fixedLanguage ? `${prompt} Aquaculture vocabulary: ${terms.join(", ")}.` : undefined,
            language: fixedLanguage,
          }),
        }, { signal });
        const validated = resultSchema.safeParse(response);
        if (!validated.success) throw new SpeechFailure("providerUnavailable");
        const languages = reportedLanguages.safeParse(validated.data.languages);
        const codes = languages.success ? [...new Set(languages.data.map(({ code }) => code))] : [];
        return { text: validated.data.text, languages: codes.length ? codes : undefined };
      } catch (error) {
        if (error instanceof SpeechFailure) throw error;
        if (error instanceof OpenAI.APIConnectionTimeoutError) throw new SpeechFailure("timeout");
        if (error instanceof OpenAI.APIError && error.status === 429) throw new SpeechFailure("rateLimited");
        if (error instanceof OpenAI.APIError && (error.status === 401 || error.status === 403)) throw new SpeechFailure("unconfigured");
        throw new SpeechFailure("providerUnavailable");
      }
    },
  };
}
