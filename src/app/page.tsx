import { WelcomeScreen } from "@/components/voice/welcome-screen";
import { getSupabaseConfig } from "@/lib/supabase/config";

export default function HomePage() {
  return <WelcomeScreen accountEnabled={Boolean(getSupabaseConfig())} />;
}
