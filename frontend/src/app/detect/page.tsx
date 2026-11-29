import type { Metadata } from "next";
import { DetectionWorkbench } from "@/components/detection-workbench";

export const metadata: Metadata = {
  title: "AI Detection | NEMROAD",
  description:
    "Unggah gambar jalan atau tangkap foto kamera perangkat untuk analisis deteksi kerusakan D00, D10, D20, dan D40.",
};

export default function DetectPage() {
  return <DetectionWorkbench />;
}
