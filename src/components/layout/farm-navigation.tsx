"use client";

import { ChartNoAxesCombined, House, ListChecks, Mic, Settings, Waves } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";

import { BrandMark } from "@/components/layout/brand-mark";
import { useAppCopy } from "@/hooks/use-app-copy";
import { cn } from "@/lib/utils";

const routes = [
  { key: "dashboard", icon: House }, { key: "ponds", icon: Waves },
  { key: "assistant", icon: Mic }, { key: "activities", icon: ListChecks },
  { key: "reports", icon: ChartNoAxesCombined }, { key: "settings", icon: Settings },
] as const;

function NavigationLinks({ mobile = false }: { mobile?: boolean }) {
  const pathname = usePathname();
  const { t, farmHref } = useAppCopy();
  return routes.filter(({ key }) => !mobile || key !== "settings").map(({ key, icon: Icon }) => {
    const href = farmHref(`/${key}`);
    const active = pathname === href || pathname.startsWith(`${href}/`);
    const microphone = mobile && key === "assistant";
    return (
      <Link
        aria-current={active ? "page" : undefined}
        className={cn(
          "min-h-11 min-w-0 rounded-xl font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary",
          mobile ? "flex flex-col items-center justify-center gap-1 px-0.5 py-1 text-center text-xs leading-snug" : "flex items-center gap-3 px-3 py-2",
          active ? "bg-primary/10 text-primary-dark" : "text-muted hover:bg-background hover:text-ink",
          microphone && "bg-transparent hover:bg-transparent",
        )}
        href={href}
        key={key}
      >
        <span className={cn(microphone && "grid size-11 shrink-0 place-items-center rounded-2xl bg-primary text-white", microphone && active && "bg-primary-dark")}>
          <Icon className="size-5 shrink-0" aria-hidden="true" />
        </span>
        <span className="min-w-0 break-words">{t.nav[key]}</span>
      </Link>
    );
  });
}

export function DesktopSidebar() {
  const { t } = useAppCopy();
  return (
    <aside className="sticky top-0 hidden h-dvh flex-col border-r border-line bg-white px-4 py-5 lg:flex">
      <Link href="/" aria-label={t.common.home} className="mb-9 px-2"><BrandMark /></Link>
      <nav aria-label={t.common.mainNav} className="grid gap-1.5"><NavigationLinks /></nav>
    </aside>
  );
}

export function MobileNavigation() {
  const { t } = useAppCopy();
  return (
    <nav aria-label={t.common.mainNav} className="farm-dock fixed inset-x-0 bottom-0 z-30 grid grid-cols-5 items-center gap-0.5 border-t border-line bg-white px-2 pt-1.5 lg:hidden">
      <NavigationLinks mobile />
    </nav>
  );
}
