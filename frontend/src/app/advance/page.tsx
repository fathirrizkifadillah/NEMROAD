import type { Metadata } from "next";
import { OverviewView } from "@/components/overview-view";

export const metadata: Metadata = {
  title: "Overview | NEMROAD Advance",
  description:
    "Ringkasan operasional deteksi dan analisis kerusakan jalan berbasis AI pada mode lanjutan NEMROAD.",
};

export default function AdvanceOverviewPage() {
  return <OverviewView />;
}
