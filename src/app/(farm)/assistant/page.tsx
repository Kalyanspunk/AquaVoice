import { AssistantScreen } from "@/components/voice/assistant-screen";

export default async function AssistantPage({ searchParams }: {
  searchParams: Promise<{ pond?: string | string[] }>;
}) {
  const { pond } = await searchParams;
  return <AssistantScreen pondId={typeof pond === "string" && pond.length <= 100 ? pond : undefined} />;
}
