"use client";

import { Droplet, FileText, Fish, HandCoins, Pill, ShoppingBag, Wheat } from "lucide-react";
import type { ReactNode } from "react";

import { pondName } from "@/data/app-copy";
import { useAppCopy } from "@/hooks/use-app-copy";
import { dateLabel } from "@/lib/farm/dates";
import { activitySummary } from "@/lib/farm/presentation";
import type { Activity, Pond } from "@/types/farm";

const icons = { feed: Wheat, water: Droplet, expense: HandCoins, mortality: Fish, medicine: Pill, sales: ShoppingBag, note: FileText };

export function ActivityCard({ entry, ponds, showDate = true, actions }: {
  entry: Activity; ponds: Pond[]; showDate?: boolean; actions?: ReactNode;
}) {
  const { t, language } = useAppCopy();
  const Icon = icons[entry.type];
  const pond = ponds.find(({ id }) => entry.pondId === id);
  return (
    <article className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-2 rounded-xl border border-line bg-white p-3">
      <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-wash text-primary-dark"><Icon aria-hidden="true" className="size-5" /></span>
      <div className="min-w-0 flex-1">
        <h3 className="break-words font-bold">{t.types[entry.type]} <span className="font-normal text-muted">· {pond ? pondName(pond, language) : t.common.farmWide}</span></h3>
        <p className="line-clamp-2 break-words text-sm text-ink">{activitySummary(entry, language)}</p>
        {showDate && <time dateTime={entry.date} className="text-sm text-muted">{dateLabel(entry.date, language)}</time>}
      </div>
      {actions}
    </article>
  );
}
