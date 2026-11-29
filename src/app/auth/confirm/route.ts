import { NextResponse, type NextRequest } from "next/server";

import { confirmationSchema } from "@/lib/supabase/auth-input";
import { getSiteOrigin } from "@/lib/supabase/config";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  const parsed = confirmationSchema.safeParse({
    code: params.get("code"), token: params.get("token_hash"),
    type: params.get("type"), flow: params.get("flow"),
  });
  let destination = "/login?status=linkExpired";
  if (parsed.success) {
    const client = await createSupabaseServerClient();
    const { code, token, type, flow } = parsed.data;
    try {
      const result = client && (token && type ? await client.auth.verifyOtp({ token_hash: token, type }) :
        code ? await client.auth.exchangeCodeForSession(code) : null);
      if (result?.data.session && !result.error) {
        destination = (token ? type : flow) === "recovery" ? "/reset-password" : "/account";
      }
    } catch {
      // Keep the response free of token values and provider errors.
    }
  }
  const response = NextResponse.redirect(new URL(destination, getSiteOrigin() ?? request.nextUrl.origin), 303);
  response.headers.set("Cache-Control", "private, no-store");
  response.headers.set("Referrer-Policy", "no-referrer");
  return response;
}
