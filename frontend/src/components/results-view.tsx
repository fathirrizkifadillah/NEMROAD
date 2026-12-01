"use client";

import * as React from "react";
import Link from "next/link";
import { ArrowLeft, Camera, Info, Layers } from "lucide-react";

import { DetectionCanvas } from "@/components/detection-canvas";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { fetchAnalyses, fetchAnalysisById } from "@/lib/api/nemroad";
import {
  CLUSTERING_DISCLAIMER,
  DAMAGE_CLASSES,
  DAMAGE_CLASS_LIST,
  SYSTEM_DISCLAIMER,
} from "@/lib/nemroad-constants";
import type { AnalysisRecord } from "@/types/nemroad";

export function ResultsView({ analysisId }: { analysisId?: string }) {
  const targetKey = analysisId ?? "__latest__";
  const [record, setRecord] = React.useState<AnalysisRecord | null>(null);
  const [loadedKey, setLoadedKey] = React.useState<string | null>(null);
  const [selectedBoxId, setSelectedBoxId] = React.useState<string | null>(null);
  const loading = loadedKey !== targetKey;

  React.useEffect(() => {
    const controller = new AbortController();

    const load = async () => {
      try {
        if (analysisId) {
          const item = await fetchAnalysisById(analysisId, controller.signal);
          if (!controller.signal.aborted) {
            setRecord(item);
          }
        } else {
          const { items } = await fetchAnalyses(controller.signal);
          if (!controller.signal.aborted) {
            setRecord(items[0] ?? null);
          }
        }
      } finally {
        if (!controller.signal.aborted) {
          setLoadedKey(targetKey);
        }
      }
    };

    load();
    return () => controller.abort();
  }, [analysisId, targetKey]);

  if (loading) {
    return (
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <Skeleton className="h-[460px] rounded-xl lg:col-span-7" />
        <Skeleton className="h-[460px] rounded-xl lg:col-span-5" />
      </div>
    );
  }

  if (!record) {
    return (
      <div className="rounded-lg border bg-card py-12">
        <Empty>
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <Camera />
            </EmptyMedia>
            <EmptyTitle>Belum ada hasil inspeksi untuk ditampilkan</EmptyTitle>
            <EmptyDescription className="text-pretty">
              Unggah foto jalan atau ambil foto melalui kamera pada halaman AI Detection untuk melihat visualisasi bounding box, confidence score, dan pemetaan cluster.
            </EmptyDescription>
          </EmptyHeader>
          <EmptyContent>
            <Button
              render={<Link href="/advance/detect" />}
              nativeButton={false}
              className="transition-transform duration-150 ease-out active:scale-[0.98]"
            >
              Mulai Deteksi Gambar
            </Button>
          </EmptyContent>
        </Empty>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border/80 pb-4">
        <div className="flex items-center gap-3">
          <Button
            variant="outline"
            size="sm"
            render={<Link href="/advance/history" />}
            nativeButton={false}
            className="transition-transform duration-150 ease-out active:scale-[0.98]"
          >
            <ArrowLeft data-icon="inline-start" />
            Riwayat
          </Button>
          <div className="flex flex-col gap-0.5">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-mono text-sm font-semibold text-foreground">
                {record.filename}
              </span>
              {record.origin === "local_preview_no_backend" ? (
                <Badge variant="outline" className="text-[11px]">
                  Preview UI (Tanpa Backend)
                </Badge>
              ) : (
                <Badge variant="secondary" className="text-[11px]">
                  Inferensi YOLO
                </Badge>
              )}
            </div>
            <span className="font-mono text-[11px] tabular-nums text-muted-foreground">
              ID: {record.id} · {new Date(record.createdAt).toLocaleString("id-ID")}
            </span>
          </div>
        </div>

        <Button
          render={<Link href="/advance/detect" />}
          nativeButton={false}
          size="sm"
          className="transition-transform duration-150 ease-out active:scale-[0.98]"
        >
          <Camera data-icon="inline-start" />
          Analisis Foto Lain
        </Button>
      </div>

      {record.origin === "local_preview_no_backend" && (
        <Alert>
          <Info className="size-4" />
          <AlertTitle>Pratinjau Kanvas Frontend</AlertTitle>
          <AlertDescription>
            Foto ini dimuat di sisi Frontend karena layanan FastAPI + YOLO (Phase 6) belum dijalankan. Tidak ada bounding box atau skor deteksi palsu yang disimulasikan.
          </AlertDescription>
        </Alert>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Left: Interactive Image + BBox Canvas */}
        <div className="lg:col-span-7">
          <DetectionCanvas
            imageUrl={record.imageUrl}
            imageWidth={record.imageWidth}
            imageHeight={record.imageHeight}
            detections={record.detections}
            selectedBoxId={selectedBoxId}
            onSelectBox={setSelectedBoxId}
            defaultConfThreshold={record.confThresholdUsed}
          />
        </div>

        {/* Right: Unified Hairline Inspection Ledger */}
        <div className="flex flex-col gap-4 lg:col-span-5">
          <div className="overflow-hidden rounded-lg border bg-card divide-y">
            {/* Header & Primary Telemetry Strip */}
            <div className="px-5 py-3.5">
              <h2 className="font-heading text-sm font-semibold text-foreground">
                Ringkasan Inspeksi
              </h2>
              <p className="text-xs text-muted-foreground">
                Jumlah objek, confidence rata-rata, dan proporsi luas deteksi.
              </p>
            </div>

            <div className="grid grid-cols-3 divide-x">
              <div className="px-4 py-3">
                <span className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
                  Objek
                </span>
                <p className="font-mono text-xl font-semibold tabular-nums text-foreground">
                  {record.detections.length}
                </p>
              </div>
              <div className="px-4 py-3">
                <span className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
                  Mean Conf
                </span>
                <p className="font-mono text-xl font-semibold tabular-nums text-foreground">
                  {record.meanConfidence !== null
                    ? `${(record.meanConfidence * 100).toFixed(1)}%`
                    : "—"}
                </p>
              </div>
              <div className="px-4 py-3">
                <span className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
                  Total Area
                </span>
                <p className="font-mono text-xl font-semibold tabular-nums text-foreground">
                  {record.totalDamageAreaPercent.toFixed(1)}%
                </p>
              </div>
            </div>

            {/* 4-Class Compact Distribution Band */}
            <div className="grid grid-cols-2 divide-x divide-y sm:grid-cols-4 sm:divide-y-0">
              {DAMAGE_CLASS_LIST.map((cls) => (
                <div
                  key={cls.code}
                  className="flex items-center justify-between px-4 py-2.5 text-xs"
                >
                  <span className="flex items-center gap-1.5 font-mono font-semibold text-foreground">
                    <span
                      className="size-2 rounded-full"
                      style={{ backgroundColor: cls.colorHex }}
                    />
                    {cls.code}
                  </span>
                  <span className="font-mono font-semibold tabular-nums text-foreground">
                    {record.classCounts[cls.code] ?? 0}
                  </span>
                </div>
              ))}
            </div>

            {/* Cluster Mapping Section */}
            <div className="flex flex-col gap-1.5 px-5 py-4">
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
                  <Layers className="size-3.5" />
                  Pemetaan Pola Cluster
                </span>
                {record.cluster.clusterId !== null && (
                  <Badge variant="secondary" className="font-mono text-[11px]">
                    Cluster {record.cluster.clusterId}
                  </Badge>
                )}
              </div>
              <p className="font-heading text-sm font-semibold text-foreground">
                {record.cluster.clusterLabel}
              </p>
              <p className="text-[11px] leading-relaxed text-muted-foreground">
                {CLUSTERING_DISCLAIMER}
              </p>
            </div>

            {/* Object-Level Bounding Box Table */}
            <div className="flex flex-col">
              <div className="border-b bg-muted/25 px-5 py-2.5">
                <div className="flex items-center justify-between">
                  <span className="font-heading text-xs font-semibold text-foreground">
                    Daftar Bounding Box
                  </span>
                  <span className="text-[11px] text-muted-foreground">
                    Klik baris untuk sorot kotak
                  </span>
                </div>
              </div>

              {record.detections.length === 0 ? (
                <p className="px-5 py-5 text-center text-xs text-muted-foreground">
                  Tidak ada objek kerusakan yang terdeteksi pada gambar ini.
                </p>
              ) : (
                <div className="max-h-64 overflow-y-auto">
                  <Table>
                    <TableHeader>
                      <TableRow className="hover:bg-transparent">
                        <TableHead className="pl-5 text-[11px]">Kelas</TableHead>
                        <TableHead className="text-right text-[11px]">Conf</TableHead>
                        <TableHead className="pr-5 text-right text-[11px]">Area</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {record.detections.map((det) => {
                        const meta = DAMAGE_CLASSES[det.classCode];
                        const isSelected = selectedBoxId === det.id;
                        return (
                          <TableRow
                            key={det.id}
                            onClick={() =>
                              setSelectedBoxId(isSelected ? null : det.id)
                            }
                            className={`cursor-pointer transition-colors ${
                              isSelected ? "bg-muted/70" : "hover:bg-muted/40"
                            }`}
                            data-state={isSelected ? "selected" : undefined}
                          >
                            <TableCell className="pl-5">
                              <div className="flex items-center gap-2">
                                <span
                                  className="size-2 shrink-0 rounded-full"
                                  style={{ backgroundColor: meta.colorHex }}
                                />
                                <span className="font-mono text-xs font-semibold">
                                  {det.classCode}
                                </span>
                                <span className="text-xs text-muted-foreground">
                                  {meta.shortLabel}
                                </span>
                              </div>
                            </TableCell>
                            <TableCell className="text-right font-mono text-xs tabular-nums">
                              {(det.confidence * 100).toFixed(1)}%
                            </TableCell>
                            <TableCell className="pr-5 text-right font-mono text-xs tabular-nums">
                              {det.areaPercent.toFixed(2)}%
                            </TableCell>
                          </TableRow>
                        );
                      })}
                    </TableBody>
                  </Table>
                </div>
              )}
            </div>
          </div>

          <p className="rounded-lg border border-border/70 bg-muted/25 px-3.5 py-2.5 text-[11px] leading-relaxed text-muted-foreground">
            {SYSTEM_DISCLAIMER}
          </p>
        </div>
      </div>
    </div>
  );
}
