import assert from "node:assert/strict";
import test from "node:test";

import { newId } from "@/lib/farm/data";
import { farmCommandSchema, workspaceResultSchema } from "@/lib/farm/repository";
import { confirmationSchema, newPasswordSchema, signupErrorNotice } from "@/lib/supabase/auth-input";
import { getSiteOrigin, getSupabaseConfig } from "@/lib/supabase/config";
import { z } from "zod";

const record = { id: newId(), date: "2025-08-09", createdAt: "2025-08-09T06:00:00Z", pondId: newId(), notes: "" };
const command = { kind: "create", source: "manual", idempotencyKey: newId() };
const valid = (activity: object) => farmCommandSchema.safeParse({ ...command, activity: { ...record, ...activity } }).success;

test("repository rejects demo identifiers, invalid quantities and incomplete details", () => {
  assert.equal(valid({ type: "feed", kg: 25 }), true);
  assert.equal(valid({ type: "feed", kg: -1 }), false);
  assert.equal(valid({ type: "feed", kg: 25, pondId: "pond-2" }), false);
  assert.equal(valid({ type: "water", ammonia: 0 }), true);
  assert.equal(valid({ type: "water" }), false);
  assert.equal(valid({ type: "expense", inr: 100.01, category: "fuel", pondId: null }), true);
  assert.equal(valid({ type: "expense", inr: 100.001, category: "fuel", pondId: null }), false);
  assert.equal(valid({ type: "medicine", product: "Product", dose: "" }), false);
  assert.equal(valid({ type: "medicine", product: "Product", dose: "", unit: "g", quantity: 5 }), true);
  assert.equal(valid({ type: "sales", inr: 500, pondId: null }), false);
});

test("generated IDs are UUIDv4 and command envelopes require an explicit idempotency key", () => {
  assert.equal(z.uuidv4().safeParse(newId()).success, true);
  assert.notEqual(newId(), newId());
  const activity = { ...record, type: "feed", kg: 25 };
  assert.equal(farmCommandSchema.safeParse({ ...command, activity, idempotencyKey: "sample" }).success, false);
  assert.equal(farmCommandSchema.safeParse({ ...command, activity }).success, true);
  assert.equal(farmCommandSchema.safeParse({ kind: "delete", id: "sample-feed" }).success, false);
});

test("account data validation distinguishes an empty workspace from an invalid response", () => {
  assert.equal(workspaceResultSchema.safeParse({ language: "te", workspace: null }).success, true);
  assert.equal(workspaceResultSchema.safeParse({ language: "te", workspace: { activities: [] } }).success, false);
});

test("auth inputs limit OTP types and password bytes without excluding Telugu", () => {
  assert.equal(confirmationSchema.safeParse({ type: "magiclink", token: "test" }).success, false);
  assert.equal(confirmationSchema.safeParse({ type: "recovery", token: "test" }).success, true);
  assert.equal(newPasswordSchema.safeParse("నమస్కారం123").success, true);
  assert.equal(newPasswordSchema.safeParse("త".repeat(25)).success, false);
});

test("signup translates known provider failures without exposing account existence", () => {
  assert.equal(signupErrorNotice({ status: 0 }), "networkUnavailable");
  assert.equal(signupErrorNotice({ code: "email_address_not_authorized", status: 403 }), "emailRestricted");
  assert.equal(signupErrorNotice({ code: "weak_password", status: 422 }), "weakPassword");
  assert.equal(signupErrorNotice({ code: "email_address_invalid", status: 400 }), "invalidEmail");
  assert.equal(signupErrorNotice({ code: "signup_disabled", status: 422 }), "signupDisabled");
  assert.equal(signupErrorNotice({ code: "over_email_send_rate_limit", status: 429 }), "rateLimited");
  assert.equal(signupErrorNotice({ code: "user_already_exists", status: 422 }), "checkEmail");
  assert.equal(signupErrorNotice({ code: "unexpected_failure", status: 500 }), "signupFailed");
});

test("missing or malformed public configuration leaves the app in demo-capable mode", () => {
  const names = ["NEXT_PUBLIC_SUPABASE_URL", "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "AQUAVOICE_SITE_URL"] as const;
  const previous = names.map((name) => process.env[name]);
  try {
    process.env.NEXT_PUBLIC_SUPABASE_URL = "";
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = "";
    assert.equal(getSupabaseConfig(), null);
    process.env.NEXT_PUBLIC_SUPABASE_URL = "invalid-url";
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = "sb_publishable_example_only_test";
    assert.equal(getSupabaseConfig(), null);
    process.env.NEXT_PUBLIC_SUPABASE_URL = "https://example.supabase.co";
    assert.equal(getSupabaseConfig()?.url, "https://example.supabase.co");
    process.env.AQUAVOICE_SITE_URL = "https://example.com/onboarding";
    assert.equal(getSiteOrigin(), null);
    process.env.AQUAVOICE_SITE_URL = "https://example.com";
    assert.equal(getSiteOrigin(), "https://example.com");
  } finally {
    names.forEach((name, index) => {
      const value = previous[index];
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    });
  }
});
