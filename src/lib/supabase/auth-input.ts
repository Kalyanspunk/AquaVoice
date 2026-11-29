import { z } from "zod";

export const emailSchema = z.string().trim().toLowerCase().pipe(z.email().max(254));
export const newPasswordSchema = z.string().min(8).refine((value) => new TextEncoder().encode(value).length <= 72);
export const signInPasswordSchema = z.string().min(1).max(256);
export const authModeSchema = z.enum(["login", "signup", "forgot", "reset"]);
export const confirmationSchema = z.object({
  code: z.string().max(2048).nullish(),
  token: z.string().max(2048).nullish(),
  type: z.enum(["signup", "email", "recovery"]).nullish(),
  flow: z.enum(["signup", "recovery"]).nullish(),
});

export type AuthMode = z.infer<typeof authModeSchema>;
export type AuthNotice =
  | "invalid" | "invalidEmail" | "passwordRequirements" | "weakPassword"
  | "credentials" | "unavailable" | "networkUnavailable" | "signupFailed" | "signupDisabled"
  | "emailRestricted" | "rateLimited" | "session" | "confirmed" | "checkEmail"
  | "recoverySent" | "linkExpired" | "signOutError";
export type AuthFormState = { notice?: AuthNotice };

export function signupErrorNotice(error: { code?: string; status?: number }): AuthNotice {
  switch (error.code) {
    case "email_address_not_authorized": return "emailRestricted";
    case "email_address_invalid": return "invalidEmail";
    case "email_provider_disabled":
    case "signup_disabled": return "signupDisabled";
    case "weak_password": return "weakPassword";
    case "over_email_send_rate_limit":
    case "over_request_rate_limit": return "rateLimited";
    // Keep the response neutral when Supabase discloses a duplicate signup.
    case "email_exists":
    case "user_already_exists": return "checkEmail";
  }
  if (error.status === 0) return "networkUnavailable";
  if (error.status === 429) return "rateLimited";
  return "signupFailed";
}
