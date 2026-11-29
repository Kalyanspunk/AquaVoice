import { LayoutDashboard } from "lucide-react";

import { PlaceholderPage } from "@/components/layout/placeholder-page";

export default function DashboardPage() {
  return (
    <PlaceholderPage
      description="A clear daily overview of ponds and recent farm activity will live here in a later phase."
      icon={LayoutDashboard}
      title="Farm dashboard"
    />
  );
}
