import type { Metadata } from "next";
import { OverviewView } from "@/components/overview-view";

export const metadata: Metadata = {
  title: "Overview | NEMROAD",
  description:
    "Ringkasan operasional deteksi dan analisis kerusakan jalan berbasis AI pada platform NEMROAD.",
};

export default function HomePage() {
  return <OverviewView />;
}
