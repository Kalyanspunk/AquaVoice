import "server-only";

import { cache } from "react";
import { cookies } from "next/headers";
import { createSupabaseServerClient } from "./server";
import { SupabaseFarmRepository } from "./farm-repository";
import type { RepositoryResult } from "@/lib/farm/repository";

export const LANGUAGE_COOKIE = "aq-language";

export const getVerifiedAccount = cache(async () => {
  const client = await createSupabaseServerClient();
  if (!client) return null;
  const { data, error } = await client.auth.getClaims();
  if (error || typeof data?.claims.sub !== "string") return null;
  return { client, id: data.claims.sub };
});

export const loadAccount = cache(async (): Promise<RepositoryResult> => {
  try {
    const account = await getVerifiedAccount();
    if (!account) return { ok: false, reason: "session" };
    const result = await new SupabaseFarmRepository(account.client).read();
    if (result.ok && !result.data.workspace) {
      const language = (await cookies()).get(LANGUAGE_COOKIE)?.value === "te" ? "te" : "en";
      return { ok: true, data: { ...result.data, language } };
    }
    return result;
  } catch {
    return { ok: false, reason: "unavailable" };
  }
});
