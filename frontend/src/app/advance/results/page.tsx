import type { Metadata } from "next";
import { ResultsView } from "@/components/results-view";

export const metadata: Metadata = {
  title: "Detection Results | NEMROAD Advance",
  description:
    "Inspeksi bounding box interaktif, filter confidence, dan profil cluster hasil analisis citra jalan.",
};

export default function AdvanceResultsIndexPage() {
  return <ResultsView />;
}
