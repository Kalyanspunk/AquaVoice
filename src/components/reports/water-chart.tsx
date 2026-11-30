"use client";

import { useState } from "react";

import { SeriesChart } from "@/components/reports/series-chart";
import { SelectField } from "@/components/ui/form-fields";
import { useAppCopy } from "@/hooks/use-app-copy";
import { shortDayLabel } from "@/lib/farm/dates";
import { waterLabel, waterValue, type WaterKey } from "@/lib/farm/presentation";
import { dailySeries } from "@/lib/farm/reports";
import { measurementKeys, waterKeys } from "@/lib/farm/schemas";
import type { Activity } from "@/types/farm";

export function WaterChart({ activities, from, to }: { activities: Activity[]; from: string; to: string }) {
  const { t, language, mode } = useAppCopy();
  const keys = mode === "account" ? measurementKeys : waterKeys;
  const [metric, setMetric] = useState<WaterKey>("ph");
  return (
    <SeriesChart title={t.reports.water} kind="line" data={dailySeries(activities, metric, from, to)}
      label={(date) => shortDayLabel(date, language)} value={(value) => waterValue(metric, value, language)}
      description={t.reports.waterHint}
      action={<SelectField label={t.reports.series} value={metric} onChange={(event) => {
        const key = keys.find((item) => item === event.target.value);
        if (key) setMetric(key);
      }}>
        {keys.map((key) => <option key={key} value={key}>{waterLabel(key, language)}</option>)}
      </SelectField>} />
  );
}
