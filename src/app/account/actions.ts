"use server";

import { cookies } from "next/headers";
import { farmCommandSchema, type RepositoryResult } from "@/lib/farm/repository";
import { LANGUAGE_COOKIE, loadAccount } from "@/lib/supabase/account";
import { sessionCookieOptions } from "@/lib/supabase/config";
import { SupabaseFarmRepository } from "@/lib/supabase/farm-repository";
import { createSupabaseServerClient, hasAccountSession } from "@/lib/supabase/server";

export async function readFarmAccount(): Promise<RepositoryResult> {
  return loadAccount();
}

export async function executeFarmCommand(input: unknown): Promise<RepositoryResult> {
  const command = farmCommandSchema.safeParse(input);
  if (!command.success) return { ok: false, reason: "invalid" };
  if (command.data.kind === "create" && command.data.source !== "manual") return { ok: false, reason: "invalid" };
  const client = await createSupabaseServerClient();
  if (!client) return { ok: false, reason: "session" };
  try {
    if (!(await hasAccountSession(client))) return { ok: false, reason: "session" };
    const repository = new SupabaseFarmRepository(client);
    if (command.data.kind === "language") {
      const current = await repository.read();
      if (!current.ok) return current;
      if (!current.data.workspace) {
        (await cookies()).set(LANGUAGE_COOKIE, command.data.language, { ...sessionCookieOptions(), maxAge: 7 * 24 * 60 * 60 });
        return { ok: true, data: { ...current.data, language: command.data.language } };
      }
    }
    return await repository.execute(command.data);
  } catch {
    return { ok: false, reason: "unavailable" };
  }
}
