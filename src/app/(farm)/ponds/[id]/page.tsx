import { PondDetailScreen } from "@/components/ponds/ponds-screen";

export default async function PondDetailPage({ params }: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <PondDetailScreen id={id} />;
}
