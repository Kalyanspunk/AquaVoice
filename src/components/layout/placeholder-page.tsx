import type { LucideIcon } from "lucide-react";
import Link from "next/link";

import { BrandMark } from "@/components/layout/brand-mark";
import { Button } from "@/components/ui/button";

type PlaceholderPageProps = {
  title: string;
  description: string;
  icon: LucideIcon;
  eyebrow?: string;
};

export function PlaceholderPage({
  title,
  description,
  icon: Icon,
  eyebrow = "Phase 1 foundation",
}: PlaceholderPageProps) {
  return (
    <main className="min-h-dvh bg-background px-5 py-6 sm:px-8">
      <div className="mx-auto flex min-h-[calc(100dvh-3rem)] max-w-5xl flex-col">
        <header className="flex items-center justify-between">
          <Link href="/" aria-label="AquaVoice home">
            <BrandMark />
          </Link>
          <Button asChild variant="ghost" size="sm">
            <Link href="/">Home</Link>
          </Button>
        </header>

        <section className="flex flex-1 items-center justify-center py-16">
          <div className="w-full max-w-xl rounded-[2rem] border border-primary/10 bg-white p-7 text-center shadow-[0_24px_80px_rgba(16,42,51,0.08)] sm:p-12">
            <span className="mx-auto grid size-16 place-items-center rounded-2xl bg-primary/10 text-primary">
              <Icon aria-hidden="true" className="size-8" />
            </span>
            <p className="mt-6 text-sm font-bold uppercase tracking-[0.16em] text-primary">
              {eyebrow}
            </p>
            <h1 className="mt-3 text-3xl font-extrabold tracking-tight text-ink sm:text-4xl">
              {title}
            </h1>
            <p className="mx-auto mt-4 max-w-md text-base leading-7 text-muted sm:text-lg">
              {description}
            </p>
            <Button asChild className="mt-8">
              <Link href="/">Back to welcome</Link>
            </Button>
          </div>
        </section>
      </div>
    </main>
  );
}
