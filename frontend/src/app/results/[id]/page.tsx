import { Suspense } from "react";
import { redirect } from "next/navigation";

async function LegacyResultDetailRedirect({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return redirect(`/advance/results/${encodeURIComponent(id)}`);
}

export default function LegacyResultDetailRedirectPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  return (
    <Suspense fallback={null}>
      <LegacyResultDetailRedirect params={params} />
    </Suspense>
  );
}
