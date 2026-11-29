import { notFound } from "next/navigation";

import { HistoryScreen } from "@/components/activities/history-screen";
import { DashboardScreen } from "@/components/dashboard/dashboard-screen";
import { FarmShell } from "@/components/layout/farm-shell";
import { SettingsScreen } from "@/components/layout/settings-screen";
import { PondDetailScreen, PondsScreen } from "@/components/ponds/ponds-screen";
import { ReportsScreen } from "@/components/reports/reports-screen";
import { AssistantScreen } from "@/components/voice/assistant-screen";

const screens = {
  dashboard: DashboardScreen, ponds: PondsScreen, activities: HistoryScreen,
  reports: ReportsScreen, settings: SettingsScreen, assistant: AssistantScreen,
};

export default async function AccountScreen({ params }: { params: Promise<{ screen: string[] }> }) {
  const { screen } = await params;
  const [name, id] = screen;
  if (name === "ponds" && id && screen.length === 2) return <FarmShell><PondDetailScreen id={id} /></FarmShell>;
  const Screen = screen.length === 1 && Object.hasOwn(screens, name) ? screens[name as keyof typeof screens] : null;
  if (!Screen) notFound();
  return <FarmShell><Screen /></FarmShell>;
}
