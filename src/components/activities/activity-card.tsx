"use client";

import { Droplet, FileText, Fish, HandCoins, Pill, ShoppingBag, Wheat } from "lucide-react";
import type { ReactNode } from "react";

import { pondName } from "@/data/app-copy";
import { authCopy } from "@/data/auth-copy";
import { executionCopy } from "@/data/execution-copy";
import { useAppCopy } from "@/hooks/use-app-copy";
import { dateLabel, farmTimeLabel } from "@/lib/farm/dates";
import { activitySummary } from "@/lib/farm/presentation";
import { cn } from "@/lib/utils";
import type { Activity, Pond } from "@/types/farm";
import type { WelcomeLanguage } from "@/types/localization";

const icons = { feed: Wheat, water: Droplet, expense: HandCoins, mortality: Fish, medicine: Pill, sales: ShoppingBag, note: FileText };

function optionalDetail(entry: Activity, language: WelcomeLanguage) {
  const copy = authCopy[language];
  switch (entry.type) {
    case "feed": return { label: copy.feedType, value: entry.feedType };
    case "expense": return { label: executionCopy[language].description, value: entry.description };
    case "mortality": return { label: copy.reason, value: entry.suspectedReason };
    case "medicine": return { label: copy.purpose, value: entry.purpose };
    case "sales": return { label: copy.buyer, value: entry.buyer };
    case "water":
    case "note": return undefined;
  }
}

export function ActivityCard({ entry, ponds, showDate = true, showDetails = false, actions }: {
  entry: Activity; ponds: Pond[]; showDate?: boolean; showDetails?: boolean; actions?: ReactNode;
}) {
  const { t, language, mode } = useAppCopy();
  const detail = showDetails ? optionalDetail(entry, language) : undefined;
  const Icon = icons[entry.type];
  const pond = ponds.find(({ id }) => entry.pondId === id);
  const time = entry.timeSpecified && entry.occurredAt ? farmTimeLabel(entry.occurredAt, language)
    : entry.type === "feed" ? entry.feedingTime : undefined;
  return (
    <article className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-2 rounded-xl border border-line bg-white p-3">
      <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-wash text-primary-dark"><Icon aria-hidden="true" className="size-5" /></span>
      <div className="min-w-0 flex-1">
        <h3 className="break-words font-bold">{t.types[entry.type]} <span className="font-normal text-muted">· {pond ? pondName(pond, language) : t.common.farmWide}</span></h3>
        <p className={cn("break-words text-sm text-ink", !showDetails && "line-clamp-2")}>{activitySummary(entry, language)}</p>
        <div className="flex flex-wrap items-center gap-x-2 text-sm text-muted">
          {showDate && <time dateTime={entry.date}>{dateLabel(entry.date, language)}</time>}
          {time && <time dateTime={entry.timeSpecified ? entry.occurredAt : time}>{time}</time>}
          {mode === "account" && entry.source === "voice" && <span className="rounded bg-wash px-2 text-primary-dark">{executionCopy[language].voice}</span>}
        </div>
        {detail?.value && <dl className="mt-2 break-words text-sm">
          <dt className="font-semibold">{detail.label}</dt>
          <dd>{detail.value}</dd>
        </dl>}
      </div>
      {actions}
    </article>
  );
}
