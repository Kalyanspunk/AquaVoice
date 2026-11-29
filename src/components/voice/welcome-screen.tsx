"use client";

import { Mic2, ShieldCheck, Sparkles, Waves } from "lucide-react";
import Link from "next/link";

import { BrandMark } from "@/components/layout/brand-mark";
import { ExploreDemoButton } from "@/components/layout/farm-shell";
import { Button } from "@/components/ui/button";
import { LanguageSwitcher } from "@/components/voice/language-switcher";
import { welcomeContent } from "@/data/welcome-content";
import { authCopy } from "@/data/auth-copy";
import { usePreferredLanguage } from "@/hooks/use-preferred-language";

export function WelcomeScreen({ accountEnabled }: { accountEnabled: boolean }) {
  const { language, selectLanguage } = usePreferredLanguage();
  const copy = welcomeContent[language];

  return (
    <main className="relative min-h-dvh overflow-hidden bg-background">
      <div aria-hidden="true" className="water-orb water-orb-left" />
      <div aria-hidden="true" className="water-orb water-orb-right" />

      <div className="relative mx-auto flex min-h-dvh w-full min-w-0 max-w-7xl flex-col px-5 py-5 sm:px-8 lg:px-12">
        <header className="flex flex-wrap items-center justify-between gap-3 sm:gap-4">
          <BrandMark />
          <LanguageSwitcher
            label={copy.languageLabel}
            language={language}
            onChange={selectLanguage}
          />
        </header>

        <section className="grid min-w-0 flex-1 grid-cols-1 items-center gap-12 py-12 lg:grid-cols-[minmax(0,1.08fr)_minmax(0,0.92fr)] lg:gap-16 lg:py-16">
          <div className="min-w-0 max-w-2xl" lang={language}>
            <div className="inline-flex items-center gap-2 rounded-full border border-primary/15 bg-white/80 px-4 py-2 text-sm font-bold text-primary shadow-sm backdrop-blur-sm">
              <Sparkles aria-hidden="true" className="size-4" />
              {copy.eyebrow}
            </div>

            <h1 className="hero-title mt-6 text-[clamp(2.35rem,6.4vw,4.8rem)] font-black leading-[1.04] tracking-[-0.045em] text-ink">
              {copy.title}
            </h1>
            <p className="mt-5 font-bold text-primary-dark">{copy.tagline}</p>
            <p className="mt-2 max-w-xl text-lg leading-8 text-muted">
              {copy.description}
            </p>

            <div className="mt-7 flex flex-col gap-3 sm:flex-row sm:flex-wrap">
              <Button asChild size="lg">
                <Link href={accountEnabled ? "/signup" : "/onboarding"}>{copy.getStarted}</Link>
              </Button>
              <Button asChild variant="secondary"><Link href="/login">{authCopy[language].login}</Link></Button>
              <ExploreDemoButton />
              <Button asChild size="lg" variant="ghost">
                <Link href="/assistant">
                  <Mic2 aria-hidden="true" className="size-5" />
                  {copy.tryAssistant}
                </Link>
              </Button>
            </div>

            <p className="mt-4 flex items-center gap-2 text-sm leading-6 text-muted">
              <ShieldCheck aria-hidden="true" className="size-4 shrink-0 text-accent" />
              {copy.helper}
            </p>
          </div>

          <div
            aria-label={copy.voiceCardLabel}
            className="relative mx-auto w-full min-w-0 max-w-lg"
            lang={language}
          >
            <div className="absolute -inset-4 rotate-2 rounded-[2.25rem] bg-primary/10" />
            <div className="relative overflow-hidden rounded-[2rem] border border-white/80 bg-white p-6 shadow-[0_32px_90px_rgba(7,89,133,0.17)] sm:p-8">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <p className="text-sm font-bold text-primary">{copy.listening}</p>
                  <p className="mt-1 text-sm text-muted">AquaVoice</p>
                </div>
                <span className="grid size-12 place-items-center rounded-2xl bg-primary text-white">
                  <Waves aria-hidden="true" className="size-6" />
                </span>
              </div>

              <div className="my-9 flex h-20 items-center justify-center gap-1.5" aria-hidden="true">
                {[24, 40, 58, 34, 68, 48, 76, 42, 60, 30, 46, 24].map(
                  (height, index) => (
                    <span
                      className="w-1.5 rounded-full bg-primary"
                      key={`${height}-${index}`}
                      style={{ height }}
                    />
                  ),
                )}
              </div>

              <div className="rounded-2xl bg-background p-5">
                <p className="text-lg font-bold leading-7 text-ink">“{copy.prompt}”</p>
                <p className="mt-2 text-sm leading-6 text-muted">{copy.transcript}</p>
              </div>

              <div className="mt-5 flex items-center justify-center gap-2 rounded-xl border border-dashed border-primary/25 px-4 py-3 text-center text-sm font-semibold text-primary-dark">
                <Mic2 aria-hidden="true" className="size-4 shrink-0" />
                {copy.previewNote}
              </div>
            </div>
          </div>
        </section>

        <footer className="grid gap-3 border-t border-primary/10 py-5 text-sm font-semibold text-muted sm:grid-cols-3">
          {copy.items.map((item) => (
            <span className="flex items-center gap-2" key={item} lang={language}>
              <span aria-hidden="true" className="size-2 rounded-full bg-accent" />
              {item}
            </span>
          ))}
        </footer>
      </div>
    </main>
  );
}
