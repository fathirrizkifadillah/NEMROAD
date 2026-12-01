import type { Metadata } from "next";
import { AnalyticsView } from "@/components/analytics-view";

export const metadata: Metadata = {
  title: "Analytics | NEMROAD Advance",
  description:
    "Evaluasi metrik deteksi model YOLO11 serta audit distribusi dan split dataset RDD2022 multi-country.",
};

export default function AdvanceAnalyticsPage() {
  return <AnalyticsView />;
}
