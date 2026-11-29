import type { Metadata } from "next";
import { HistoryView } from "@/components/history-view";

export const metadata: Metadata = {
  title: "History | NEMROAD",
  description:
    "Riwayat analisis kerusakan jalan lengkap dengan filter kelas kerusakan dan penetapan cluster.",
};

export default function HistoryPage() {
  return <HistoryView />;
}
