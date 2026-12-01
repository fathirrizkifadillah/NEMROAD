import type { Metadata } from "next";
import { DetectionWorkbench } from "@/components/detection-workbench";

export const metadata: Metadata = {
  title: "AI Detection | NEMROAD Advance",
  description:
    "Workbench deteksi kerusakan jalan lengkap dengan pengaturan confidence threshold dan metadata foto.",
};

export default function AdvanceDetectPage() {
  return <DetectionWorkbench />;
}
