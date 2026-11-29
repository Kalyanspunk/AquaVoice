import { redirect } from "next/navigation";
import { loadAccount } from "@/lib/supabase/account";

export default async function AccountEntry() {
  const account = await loadAccount();
  if (!account.ok && account.reason === "session") redirect("/login?status=session");
  redirect(account.ok && !account.data.workspace ? "/account/onboarding" : "/account/dashboard");
}
