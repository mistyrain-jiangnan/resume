import { notFound } from "next/navigation";
import { ScreeningLiveView } from "@/components/screening-live-view";
import { getScreeningById } from "@/lib/screenings";

export const dynamic = "force-dynamic";

type Props = {
  params: Promise<{ id: string }>;
};

export default async function ScreeningDetailPage({ params }: Props) {
  const { id } = await params;
  const screening = await getScreeningById(id);

  if (!screening) {
    notFound();
  }

  const initialScreening = JSON.parse(JSON.stringify(screening));

  return (
    <ScreeningLiveView
      screeningId={id}
      initialScreening={initialScreening}
    />
  );
}
