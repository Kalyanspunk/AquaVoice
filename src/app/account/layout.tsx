import { redirect } from "next/navigation";
import { AccountProvider } from "@/components/auth/account-provider";
import { loadAccount } from "@/lib/supabase/account";

export default async function AccountLayout({ children }: { children: React.ReactNode }) {
  const initial = await loadAccount();
  if (!initial.ok && initial.reason === "session") redirect("/login?status=session");
  return <AccountProvider initial={initial}>{children}</AccountProvider>;
}
