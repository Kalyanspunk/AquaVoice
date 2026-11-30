import { notFound } from "next/navigation";
import { z } from "zod";

import { HistoryScreen } from "@/components/activities/history-screen";
import { DashboardScreen } from "@/components/dashboard/dashboard-screen";
import { FarmShell } from "@/components/layout/farm-shell";
import { SettingsScreen } from "@/components/layout/settings-screen";
import { PondDetailScreen, PondsScreen } from "@/components/ponds/ponds-screen";
import { ReportsScreen } from "@/components/reports/reports-screen";
import { AssistantScreen } from "@/components/voice/assistant-screen";
import { commandSettings } from "@/lib/ai/openai";
import { speechSettings } from "@/lib/speech/settings";
import { getVerifiedAccount } from "@/lib/supabase/account";

const screens = {
  dashboard: DashboardScreen, ponds: PondsScreen,
  reports: ReportsScreen, settings: SettingsScreen,
};

export default async function AccountScreen({ params, searchParams }: {
  params: Promise<{ screen: string[] }>; searchParams: Promise<{ pond?: string | string[]; activity?: string | string[] }>;
}) {
  const { screen } = await params;
  const [name, id] = screen;
  if (name === "ponds" && id && screen.length === 2) return <FarmShell><PondDetailScreen id={id} /></FarmShell>;
  if (name === "assistant" && screen.length === 1) {
    const account = await getVerifiedAccount().catch(() => null);
    const { pond } = await searchParams;
    return <FarmShell><AssistantScreen key={account?.id} accountId={account?.id} pondId={typeof pond === "string" ? pond : undefined}
      commandEnabled={Boolean(commandSettings())} speechConfigured={Boolean(speechSettings())} /></FarmShell>;
  }
  if (name === "activities" && screen.length === 1) {
    const item = z.uuid().safeParse((await searchParams).activity);
    const activityId = item.success ? item.data : undefined;
    return <FarmShell><HistoryScreen key={activityId} activityId={activityId} /></FarmShell>;
  }
  const Screen = screen.length === 1 && Object.hasOwn(screens, name) ? screens[name as keyof typeof screens] : null;
  if (!Screen) notFound();
  return <FarmShell><Screen /></FarmShell>;
}
