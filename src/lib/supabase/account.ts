import "server-only";

import { cache } from "react";
import { cookies } from "next/headers";
import { createSupabaseServerClient, hasAccountSession } from "./server";
import { SupabaseFarmRepository } from "./farm-repository";
import type { RepositoryResult } from "@/lib/farm/repository";

export const LANGUAGE_COOKIE = "aq-language";

export const loadAccount = cache(async (): Promise<RepositoryResult> => {
  const client = await createSupabaseServerClient();
  if (!client) return { ok: false, reason: "session" };
  try {
    if (!(await hasAccountSession(client))) return { ok: false, reason: "session" };
    const result = await new SupabaseFarmRepository(client).read();
    if (result.ok && !result.data.workspace) {
      const language = (await cookies()).get(LANGUAGE_COOKIE)?.value === "te" ? "te" : "en";
      return { ok: true, data: { ...result.data, language } };
    }
    return result;
  } catch {
    return { ok: false, reason: "unavailable" };
  }
});
