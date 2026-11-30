import { createHmac, timingSafeEqual } from "node:crypto";
import { z } from "zod";

import { speechTextsSchema, type SpeechTexts } from "./tts-contracts";

const tokenSchema = z.strictObject({ subject: z.uuid(), expires: z.number().int(), texts: speechTextsSchema });
const sign = (value: string, secret: string) => createHmac("sha256", secret).update("aquavoice-tts-v1." + value).digest();

export function signSpeech(subject: string, texts: SpeechTexts, secret: string, now = Date.now()) {
  const valid = tokenSchema.safeParse({ subject, texts, expires: now + 15 * 60_000 });
  if (!valid.success) return;
  const encoded = Buffer.from(JSON.stringify(valid.data)).toString("base64url");
  return encoded + "." + sign(encoded, secret).toString("base64url");
}

export function verifySpeech(ticket: string, subject: string, secret: string, now = Date.now()) {
  const [encoded, signature, ...extra] = ticket.split(".");
  if (!encoded || !/^[A-Za-z0-9_-]{43}$/.test(signature ?? "") || extra.length) return;
  const supplied = Buffer.from(signature, "base64url");
  if (!timingSafeEqual(supplied, sign(encoded, secret))) return;
  try {
    const claims = tokenSchema.safeParse(JSON.parse(Buffer.from(encoded, "base64url").toString("utf8")));
    if (claims.success && claims.data.subject === subject && claims.data.expires > now) return claims.data.texts;
  } catch { return; }
}
