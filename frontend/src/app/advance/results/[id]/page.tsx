import { Suspense } from "react";
import type { Metadata } from "next";
import { ResultsView } from "@/components/results-view";
import { Skeleton } from "@/components/ui/skeleton";

export const metadata: Metadata = {
  title: "Detail Hasil Deteksi | NEMROAD Advance",
  description:
    "Detail bounding box, metrik per objek, dan pengelompokan cluster untuk analisis kerusakan jalan.",
};

async function AdvanceResultDetailContent({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <ResultsView analysisId={id} />;
}

export default function AdvanceResultDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  return (
    <Suspense
      fallback={
        <div className="flex flex-col gap-4">
          <Skeleton className="h-10 w-64" />
          <Skeleton className="h-[420px] w-full rounded-xl" />
        </div>
      }
    >
      <AdvanceResultDetailContent params={params} />
    </Suspense>
  );
}
