"use client";

import * as React from "react";
import Link from "next/link";
import {
  ArrowRight,
  Camera,
  Database,
  FileSearch,
  Layers,
  ShieldAlert,
} from "lucide-react";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import { Separator } from "@/components/ui/separator";
import { fetchAnalyses } from "@/lib/api/nemroad";
import {
  DAMAGE_CLASS_LIST,
  SYSTEM_DISCLAIMER,
  VERIFIED_DATASET_FACTS,
} from "@/lib/nemroad-constants";
import type { AnalysisRecord, DamageClassCode } from "@/types/nemroad";

export function OverviewView() {
  const [analyses, setAnalyses] = React.useState<AnalysisRecord[]>([]);
  const [fromBackend, setFromBackend] = React.useState(false);

  React.useEffect(() => {
    const controller = new AbortController();
    fetchAnalyses(controller.signal)
      .then((res) => {
        setAnalyses(res.items);
        setFromBackend(res.fromBackend);
      })
      .catch(() => {});
    return () => controller.abort();
  }, []);

  const totalDetections = analyses.reduce(
    (sum, item) => sum + item.detections.length,
    0
  );

  const classTotals = analyses.reduce<Record<DamageClassCode, number>>(
    (acc, item) => {
      acc.D00 += item.classCounts.D00 ?? 0;
      acc.D10 += item.classCounts.D10 ?? 0;
      acc.D20 += item.classCounts.D20 ?? 0;
      acc.D40 += item.classCounts.D40 ?? 0;
      return acc;
    },
    { D00: 0, D10: 0, D20: 0, D40: 0 }
  );

  return (
    <div className="flex flex-col gap-6">
      {/* Operational Focus Strip */}
      <section className="flex flex-col justify-between gap-4 rounded-xl border bg-card p-6 md:flex-row md:items-center">
        <div className="flex max-w-2xl flex-col gap-2">
          <div className="flex items-center gap-2">
            <Badge variant="secondary">Prototipe AI Deteksi & Clustering</Badge>
            <Badge variant="outline" className="font-mono">
              {fromBackend ? "PostgreSQL Live" : "Menunggu Backend FastAPI"}
            </Badge>
          </div>
          <h2 className="text-xl font-bold tracking-tight text-foreground md:text-2xl">
            Dokumentasi & Analisis Kerusakan Jalan Berbasis Citra
          </h2>
          <p className="text-sm leading-relaxed text-muted-foreground">
            Unggah foto atau ambil gambar langsung dari kamera perangkat untuk mendeteksi retakan dan lubang jalan, lalu petakan polanya ke dalam kelompok karakteristik kerusakan.
          </p>
        </div>

        <div className="flex shrink-0 flex-wrap items-center gap-2.5">
          <Button
            size="lg"
            render={<Link href="/detect" />}
            nativeButton={false}
          >
            <Camera data-icon="inline-start" />
            Mulai Analisis Foto
          </Button>
          <Button
            variant="outline"
            size="lg"
            render={<Link href="/analytics" />}
            nativeButton={false}
          >
            Lihat Metrik Dataset
            <ArrowRight data-icon="inline-end" />
          </Button>
        </div>
      </section>

      {/* Operational KPI Row (100% Real Data, Zero Dummy) */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Gambar Dianalisis</CardDescription>
            <CardTitle className="font-mono text-2xl tabular-nums">
              {analyses.length}
            </CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-muted-foreground">
            {fromBackend
              ? "Tersimpan di database PostgreSQL"
              : "Tercatat pada sesi lokal browser"}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Total Objek Terdeteksi</CardDescription>
            <CardTitle className="font-mono text-2xl tabular-nums">
              {totalDetections}
            </CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-muted-foreground">
            Akumulasi kotak deteksi 4 kelas resmi
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Data Latih Multi-Country</CardDescription>
            <CardTitle className="font-mono text-2xl tabular-nums">
              {VERIFIED_DATASET_FACTS.activeYoloImages.toLocaleString("id-ID")}
            </CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-muted-foreground">
            Gambar aktif YOLO (India + China_MB + Czech)
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Peningkatan Sampel D10</CardDescription>
            <CardTitle className="font-mono text-2xl tabular-nums">
              {VERIFIED_DATASET_FACTS.d10Multiplier}×
            </CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-muted-foreground">
            Dari 63 (India) menjadi 1.396 kotak resmi
          </CardContent>
        </Card>
      </div>

      {/* Main Split: Recent Analyses vs 4 Target Classes */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <Card className="lg:col-span-7">
          <CardHeader className="flex flex-row items-center justify-between gap-2">
            <div>
              <CardTitle>Aktivitas Analisis Terbaru</CardTitle>
              <CardDescription>
                Riwayat aktual dari inferensi backend atau preview sesi saat ini.
              </CardDescription>
            </div>
            <Button
              variant="outline"
              size="sm"
              render={<Link href="/history" />}
              nativeButton={false}
            >
              Semua Riwayat
            </Button>
          </CardHeader>
          <CardContent>
            {analyses.length === 0 ? (
              <Empty>
                <EmptyHeader>
                  <EmptyMedia variant="icon">
                    <FileSearch />
                  </EmptyMedia>
                  <EmptyTitle>Belum ada riwayat analisis</EmptyTitle>
                  <EmptyDescription>
                    Angka statistik operasional akan terisi otomatis dari hasil analisis nyata, bukan angka dummy.
                  </EmptyDescription>
                </EmptyHeader>
                <EmptyContent>
                  <Button
                    variant="outline"
                    render={<Link href="/detect" />}
                    nativeButton={false}
                  >
                    Buka AI Detection
                  </Button>
                </EmptyContent>
              </Empty>
            ) : (
              <div className="flex flex-col divide-y">
                {analyses.slice(0, 5).map((item) => (
                  <Link
                    key={item.id}
                    href={`/results/${encodeURIComponent(item.id)}`}
                    className="flex items-center justify-between gap-3 py-3 transition-colors hover:bg-muted/40"
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <Layers className="size-4 shrink-0 text-muted-foreground" />
                      <div className="min-w-0">
                        <p className="truncate font-mono text-xs font-semibold">
                          {item.filename}
                        </p>
                        <p className="text-xs text-muted-foreground">
                          {item.cluster.clusterLabel}
                        </p>
                      </div>
                    </div>
                    <Badge variant="outline" className="font-mono tabular-nums">
                      {item.detections.length} objek
                    </Badge>
                  </Link>
                ))}
              </div>
            )}
          </CardContent>
        </Card>

        <Card className="lg:col-span-5">
          <CardHeader>
            <CardTitle>Empat Kelas Target (RDD2022)</CardTitle>
            <CardDescription>
              Kategori kerusakan permukaan jalan yang menjadi cakupan model.
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-3">
            {DAMAGE_CLASS_LIST.map((cls) => (
              <div
                key={cls.code}
                className="flex items-start justify-between gap-3 rounded-lg border p-3"
              >
                <div className="flex items-start gap-2.5">
                  <span
                    className="mt-1 size-2.5 shrink-0 rounded-full"
                    style={{ backgroundColor: cls.colorHex }}
                  />
                  <div className="flex flex-col gap-0.5">
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-xs font-bold">
                        {cls.code}
                      </span>
                      <span className="text-xs font-semibold">
                        {cls.label}
                      </span>
                    </div>
                    <p className="text-xs leading-relaxed text-muted-foreground">
                      {cls.description}
                    </p>
                  </div>
                </div>
                <Badge variant="outline" className="font-mono tabular-nums">
                  {classTotals[cls.code]}
                </Badge>
              </div>
            ))}
          </CardContent>
        </Card>
      </div>

      <Separator />

      <Alert>
        <ShieldAlert className="size-4" />
        <AlertTitle className="flex items-center gap-2">
          <span>Catatan Ruang Lingkup & Validasi Teknis</span>
          <Database className="size-3.5 text-muted-foreground" />
        </AlertTitle>
        <AlertDescription className="text-xs leading-relaxed">
          {SYSTEM_DISCLAIMER}
        </AlertDescription>
      </Alert>
    </div>
  );
}
