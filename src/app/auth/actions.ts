"use server";

import { redirect } from "next/navigation";
import { authModeSchema, emailSchema, newPasswordSchema, signInPasswordSchema, signupErrorNotice, type AuthFormState } from "@/lib/supabase/auth-input";
import { getSiteOrigin } from "@/lib/supabase/config";
import { createSupabaseServerClient, hasAccountSession } from "@/lib/supabase/server";

export async function submitAuth(modeInput: string, _state: AuthFormState, form: FormData): Promise<AuthFormState> {
  const mode = authModeSchema.safeParse(modeInput);
  if (!mode.success) return { notice: "invalid" };
  const client = await createSupabaseServerClient();
  if (!client) return { notice: "unavailable" };

  try {
    if (mode.data === "reset") {
      const password = newPasswordSchema.safeParse(form.get("password"));
      if (!password.success) return { notice: "passwordRequirements" };
      if (!(await hasAccountSession(client))) return { notice: "session" };
      const result = await client.auth.updateUser({ password: password.data });
      if (result.error) return { notice: result.error.status === 401 ? "session" : "invalid" };
    } else {
      const email = emailSchema.safeParse(form.get("email"));
      if (!email.success) return { notice: "invalidEmail" };
      if (mode.data === "forgot") {
        const origin = getSiteOrigin();
        if (!origin) return { notice: "unavailable" };
        const result = await client.auth.resetPasswordForEmail(email.data, { redirectTo: `${origin}/auth/confirm?flow=recovery` });
        if (result.error?.status === 0) return { notice: "networkUnavailable" };
        if (result.error?.status === 429) return { notice: "rateLimited" };
        if (result.error && (result.error.status ?? 500) >= 500) return { notice: "unavailable" };
        return { notice: "recoverySent" };
      }
      const password = (mode.data === "login" ? signInPasswordSchema : newPasswordSchema).safeParse(form.get("password"));
      if (!password.success) return { notice: mode.data === "login" ? "credentials" : "passwordRequirements" };
      if (mode.data === "login") {
        const result = await client.auth.signInWithPassword({ email: email.data, password: password.data });
        if (result.error?.status === 0) return { notice: "networkUnavailable" };
        if (result.error?.status === 429) return { notice: "rateLimited" };
        if (result.error || !result.data.session) return { notice: (result.error?.status ?? 400) >= 429 ? "unavailable" : "credentials" };
      } else {
        const origin = getSiteOrigin();
        if (!origin) return { notice: "unavailable" };
        const result = await client.auth.signUp({
          email: email.data, password: password.data, options: { emailRedirectTo: `${origin}/auth/confirm?flow=signup` },
        });
        if (result.error) return { notice: signupErrorNotice(result.error) };
        if (!result.data.session) return { notice: "checkEmail" };
      }
    }
  } catch {
    return { notice: "unavailable" };
  }
  redirect("/account");
}

export async function signOut() {
  const client = await createSupabaseServerClient();
  let failed = false;
  try {
    if (client) {
      const { error } = await client.auth.signOut({ scope: "local" });
      failed = Boolean(error && error.status !== 401 && error.status !== 403);
    }
  } catch {
    failed = true;
  }
  redirect(failed ? "/login?status=signOutError" : "/login");
}
