import { z } from "zod";

const publicConfig = z.object({
  url: z.url().refine((value) => {
    try {
      const url = new URL(value);
      return (url.protocol === "https:" || (url.protocol === "http:" && isLoopback(url.hostname))) &&
        !url.username && !url.password && url.pathname === "/" && !url.search && !url.hash;
    } catch {
      return false;
    }
  }),
  key: z.string().regex(/^sb_publishable_[A-Za-z0-9_-]{16,}$/),
});

function isLoopback(hostname: string) {
  return hostname === "localhost" || hostname === "127.0.0.1" || hostname === "[::1]";
}

export function getSupabaseConfig() {
  const result = publicConfig.safeParse({
    url: process.env.NEXT_PUBLIC_SUPABASE_URL,
    key: process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
  });
  return result.success ? result.data : null;
}

export function getSiteOrigin() {
  const input = process.env.AQUAVOICE_SITE_URL || (process.env.NODE_ENV === "development" ? "http://localhost:3000" : "");
  try {
    const url = new URL(input);
    if (url.username || url.password || url.pathname !== "/" || url.search || url.hash) return null;
    return url.protocol === "https:" || (url.protocol === "http:" && isLoopback(url.hostname)) ? url.origin : null;
  } catch {
    return null;
  }
}

export function sessionCookieOptions() {
  return {
    path: "/",
    httpOnly: true,
    sameSite: "lax" as const,
    secure: getSiteOrigin()?.startsWith("https:") ?? (process.env.NODE_ENV === "production"),
  };
}
