import { Mic2 } from "lucide-react";

import { PlaceholderPage } from "@/components/layout/placeholder-page";

export default function AssistantPage() {
  return (
    <PlaceholderPage
      description="Speech recognition, spoken responses, and AI command handling are intentionally not active yet. Voice integration will be implemented in a later phase."
      eyebrow="Preview only — no AI service connected"
      icon={Mic2}
      title="Voice assistant is coming"
    />
  );
}
