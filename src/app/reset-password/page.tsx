import { AuthPage } from "@/components/auth/auth-screen";
import { redirect } from "next/navigation";
import { createSupabaseServerClient, hasAccountSession } from "@/lib/supabase/server";

export default async function Page({ searchParams }: { searchParams: Promise<{ status?: string }> }) {
  const { status } = await searchParams;
  const client = await createSupabaseServerClient();
  if (client && !(await hasAccountSession(client).catch(() => false))) redirect("/forgot-password?status=linkExpired");
  return <AuthPage mode="reset" notice={status} />;
}
