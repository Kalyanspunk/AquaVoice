import { ListChecks } from "lucide-react";

import { PlaceholderPage } from "@/components/layout/placeholder-page";

export default function ActivitiesPage() {
  return (
    <PlaceholderPage
      description="Feed, water quality, mortality, expenses, medicine, and other daily records will appear here."
      icon={ListChecks}
      title="Farm activities"
    />
  );
}
