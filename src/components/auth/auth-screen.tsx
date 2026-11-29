"use client";

import { useActionState, useState } from "react";
import Link from "next/link";
import { submitAuth } from "@/app/auth/actions";
import { BrandMark } from "@/components/layout/brand-mark";
import { ExploreDemoButton } from "@/components/layout/farm-shell";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/form-fields";
import { ErrorState, PageHeader, Panel } from "@/components/ui/screen";
import { LanguageSwitcher } from "@/components/voice/language-switcher";
import { authCopy } from "@/data/auth-copy";
import { useAppCopy } from "@/hooks/use-app-copy";
import type { AuthMode, AuthNotice } from "@/lib/supabase/auth-input";
import { getSupabaseConfig } from "@/lib/supabase/config";

function readNotice(value?: string): AuthNotice | undefined {
  if (value === "session" || value === "linkExpired" || value === "confirmed" || value === "signOutError") return value;
}

export function AuthPage({ mode, notice }: { mode: AuthMode; notice?: string }) {
  const { t, language, selectLanguage } = useAppCopy();
  const copy = authCopy[language];
  const enabled = Boolean(getSupabaseConfig());
  const [state, action, pending] = useActionState(submitAuth.bind(null, mode), { notice: readNotice(notice) });
  const [email, setEmail] = useState("");
  const message = state.notice;
  const positive = message === "checkEmail" || message === "recoverySent" || message === "confirmed";
  const emailError = message === "invalidEmail" ? copy[message] : undefined;
  const passwordError = message === "passwordRequirements" || message === "weakPassword" ? copy[message] : undefined;

  return (
    <main className="mx-auto min-h-dvh max-w-xl space-y-6 px-4 py-6 sm:px-7">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <Link href="/" aria-label={t.common.home}><BrandMark /></Link>
        <LanguageSwitcher {...{ language }} label={t.common.language} onChange={selectLanguage} />
      </header>
      <PageHeader title={copy[mode]} />
      <Panel className="space-y-4">
        {!enabled && <ErrorState>{copy.unavailable}</ErrorState>}
        {message && (positive ? <p role="status" className="rounded-xl bg-wash p-3 text-primary-dark">{copy[message]}</p> :
          emailError || passwordError ? <p role="alert" className="sr-only">{copy[message]}</p> :
            <ErrorState>{copy[message]}</ErrorState>)}
        <form action={action} className="space-y-4">
          {mode !== "reset" && <Field required label={copy.email} name="email" autoComplete="email" type="email" maxLength={254}
            value={email} onChange={(event) => setEmail(event.target.value)} error={emailError} disabled={!enabled || pending} />}
          {mode !== "forgot" && <Field required label={mode === "reset" ? copy.newPassword : copy.password}
            autoComplete={mode === "login" ? "current-password" : "new-password"}
            name="password" type="password" minLength={mode === "login" ? 1 : 8} maxLength={256} error={passwordError} disabled={!enabled || pending} />}
          {(mode === "signup" || mode === "reset") && <p className="text-sm text-muted">{copy.passwordHelp}</p>}
          <Button type="submit" disabled={!enabled || pending} aria-busy={pending}>
            {pending ? copy.working : mode === "forgot" ? copy.send : mode === "reset" ? copy.update : copy[mode]}
          </Button>
        </form>
        <div className="flex flex-wrap gap-1 border-t border-line pt-3">
          {mode === "login" ? <>
            <Button asChild variant="ghost"><Link href="/forgot-password">{copy.forgot}</Link></Button>
            <Button asChild variant="ghost"><Link href="/signup">{copy.signup}</Link></Button>
          </> : <Button asChild variant="ghost"><Link href="/login">{copy.login}</Link></Button>}
        </div>
      </Panel>
      <ExploreDemoButton />
    </main>
  );
}
