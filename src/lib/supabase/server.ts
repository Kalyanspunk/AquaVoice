import "server-only";

import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";

import { getSupabaseConfig, sessionCookieOptions } from "@/lib/supabase/config";
import type { Database } from "@/types/database";

export async function createSupabaseServerClient() {
  const config = getSupabaseConfig();
  if (!config) return null;
  const jar = await cookies();
  return createServerClient<Database>(config.url, config.key, {
    cookieOptions: sessionCookieOptions(),
    global: { fetch: (input, init) => fetch(input, { ...init, cache: "no-store" }) },
    cookies: {
      getAll: () => jar.getAll(),
      setAll: (list) => {
        try {
          list.forEach(({ name, value, options }) => jar.set(name, value, options));
        } catch {
          // Proxy refreshes cookies before Server Components render.
        }
      },
    },
  });
}

export type FarmSupabaseClient = NonNullable<Awaited<ReturnType<typeof createSupabaseServerClient>>>;

export async function hasAccountSession(client: FarmSupabaseClient) {
  const { data, error } = await client.auth.getClaims();
  return !error && typeof data?.claims.sub === "string";
}
