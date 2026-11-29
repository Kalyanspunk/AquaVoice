import { ClipboardCheck } from "lucide-react";

import { PlaceholderPage } from "@/components/layout/placeholder-page";

export default function OnboardingPage() {
  return (
    <PlaceholderPage
      description="Farm setup and onboarding will be designed in Phase 2. This route is ready for the next stage."
      icon={ClipboardCheck}
      title="Let’s set up your farm"
    />
  );
}
