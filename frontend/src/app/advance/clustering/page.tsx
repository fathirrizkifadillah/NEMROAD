import type { Metadata } from "next";
import { ClusteringView } from "@/components/clustering-view";

export const metadata: Metadata = {
  title: "Clustering Analysis | NEMROAD Advance",
  description:
    "Analisis pengelompokan pola kerusakan jalan K-Means, proyeksi PCA 2D, dan validasi cluster.",
};

export default function AdvanceClusteringPage() {
  return <ClusteringView />;
}
