"use client";

import { LoaderCircle, Settings, Waves } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { ReactNode } from "react";

import { SignOutForm } from "@/components/auth/sign-out-form";
import { DesktopSidebar, MobileNavigation } from "@/components/layout/farm-navigation";
import { Button } from "@/components/ui/button";
import { EmptyState, ErrorState } from "@/components/ui/screen";
import { LanguageSwitcher } from "@/components/voice/language-switcher";
import { authCopy } from "@/data/auth-copy";
import { useAppCopy } from "@/hooks/use-app-copy";
import { exploreDemo, useFarmStore } from "@/lib/farm/store";

export function ExploreDemoButton({ destination = "/dashboard", variant = "secondary" }: {
  destination?: "/dashboard" | "/assistant"; variant?: "default" | "secondary";
}) {
  const { t } = useAppCopy();
  const router = useRouter();
  return (
    <Button variant={variant} onClick={() => { exploreDemo(); router.push(destination); }}>
      <Waves aria-hidden="true" className="size-5 shrink-0" />{t.common.explore}
    </Button>
  );
}

export function WorkspacePrompt() {
  const { t, language, mode, farmHref } = useAppCopy();
  return <EmptyState description={mode === "account" ? authCopy[language].setupHint : t.common.noFarm} action={<>
    <Button asChild><Link href={farmHref("/onboarding")}>{t.common.setup}</Link></Button>
    {mode === "local" && <ExploreDemoButton />}
  </>} />;
}

export function FarmShell({ children }: { children: ReactNode }) {
  const { t, language, selectLanguage, mode, farmHref } = useAppCopy();
  const { data, workspace, ready, issue, reload, requestPending, readFailed } = useFarmStore();
  const copy = authCopy[language];
  return (
    <div className="min-h-dvh lg:grid lg:grid-cols-[13.75rem_minmax(0,1fr)] xl:grid-cols-[15rem_minmax(0,1fr)]">
      <a href="#farm-content" className="sr-only z-50 rounded-lg bg-white p-3 focus:not-sr-only focus:absolute">{t.common.skipContent}</a>
      <DesktopSidebar />
      <div className="min-w-0">
        <header className="border-b border-line bg-white">
          <div className="mx-auto flex min-h-16 max-w-7xl items-center justify-between gap-2 px-3 py-2 sm:px-6 lg:px-8">
            <div className="min-w-0">
              <Link href={farmHref("/dashboard")} className="inline-flex min-h-11 max-w-full min-w-0 flex-col justify-center rounded-md font-extrabold focus-visible:outline-2 focus-visible:outline-primary">
                <span className="truncate">{workspace?.farm.name ?? "AquaVoice"}</span>
                {data.active === "demo" && <span className="text-xs font-bold text-primary-dark">{t.common.demo}</span>}
                {mode === "account" && <span className="text-xs font-bold text-primary-dark">{copy.account}</span>}
              </Link>
            </div>
            <div className="flex shrink-0 items-center gap-1.5 sm:gap-3">
              <LanguageSwitcher language={language} onChange={selectLanguage} label={t.common.language} />
              <Button size="icon" variant="ghost" asChild>
                <Link href={farmHref("/settings")} aria-label={t.common.openSettings}><Settings className="size-5" aria-hidden="true" /></Link>
              </Button>
            </div>
          </div>
        </header>
        <main id="farm-content" tabIndex={-1} className="farm-main mx-auto max-w-7xl min-w-0 space-y-5 px-4 pt-5 sm:space-y-6 sm:px-6 sm:pt-7 lg:px-8">
          {issue && <ErrorState>{mode === "local" ? (issue === "invalid" ? t.common.badStorage : t.common.noStorage) :
            issue === "configuration" ? copy.databaseSetup : readFailed ? copy.loadError :
              issue === "conflict" ? copy.conflict : issue === "refresh" ? copy.refresh : copy.actionError}</ErrorState>}
          {mode === "account" && issue && reload && <div className="flex flex-wrap gap-2">
            <Button variant="secondary" disabled={requestPending} onClick={() => void reload()}>{t.common.retry}</Button>
            {readFailed && <><ExploreDemoButton destination="/assistant" /><SignOutForm /></>}
          </div>}
          {!ready ? <p role="status" className="flex items-center gap-2 py-8 text-muted"><LoaderCircle aria-hidden="true" className="size-5 animate-spin motion-reduce:animate-none" />{t.common.loading}</p> :
            !readFailed && children}
        </main>
      </div>
      <MobileNavigation />
    </div>
  );
}
