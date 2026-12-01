import type { Metadata } from "next";
import { SimpleRoadCheck } from "@/components/simple-road-check";

export const metadata: Metadata = {
  title: "NEMROAD — Cek Kondisi Jalan AI",
  description:
    "Unggah foto atau potret jalan lewat kamera untuk mendeteksi lubang dan retakan jalan secara cepat dan mudah.",
};

export default function HomePage() {
  return <SimpleRoadCheck />;
}
