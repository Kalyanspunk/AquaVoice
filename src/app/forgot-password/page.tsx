import { AuthPage } from "@/components/auth/auth-screen";

export default async function Page({ searchParams }: { searchParams: Promise<{ status?: string }> }) {
  const { status } = await searchParams;
  return <AuthPage mode="forgot" notice={status} />;
}
