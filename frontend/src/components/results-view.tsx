"use client";

import * as React from "react";
import Link from "next/link";
import { AlertTriangle, ArrowLeft, Camera, Info, Layers } from "lucide-react";

import { DetectionCanvas } from "@/components/detection-canvas";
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
      <Card>
        <CardContent className="py-12">
          <Empty>
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <Camera />
              </EmptyMedia>
              <EmptyTitle>Belum ada hasil inspeksi untuk ditampilkan</EmptyTitle>
              <EmptyDescription>
                Unggah foto jalan atau ambil foto melalui kamera pada halaman AI Detection untuk melihat visualisasi bounding box, confidence score, dan pemetaan cluster.
              </EmptyDescription>
            </EmptyHeader>
            <EmptyContent>
              <Button render={<Link href="/detect" />} nativeButton={false}>
                Mulai Deteksi Gambar
              </Button>
            </EmptyContent>
          </Empty>
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Button
            variant="outline"
            size="sm"
            render={<Link href="/history" />}
            nativeButton={false}
          >
            <ArrowLeft data-icon="inline-start" />
            Riwayat
          </Button>
          <div className="flex flex-col">
            <div className="flex items-center gap-2">
              <span className="font-mono text-sm font-semibold">
                {record.filename}
              </span>
              {record.origin === "local_preview_no_backend" ? (
                <Badge variant="outline">Mode Preview UI (Tanpa Backend)</Badge>
              ) : (
                <Badge variant="secondary">Hasil Inferensi YOLO</Badge>
              )}
            </div>
            <span className="font-mono text-xs text-muted-foreground">
              ID: {record.id} · {new Date(record.createdAt).toLocaleString("id-ID")}
            </span>
          </div>
        </div>

        <Button render={<Link href="/detect" />} nativeButton={false} size="sm">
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

        {/* Right: Structured Detection & Cluster Summary */}
        <div className="flex flex-col gap-4 lg:col-span-5">
          <Card>
            <CardHeader>
              <CardTitle>Ringkasan Deteksi</CardTitle>
              <CardDescription>
                Jumlah objek, rata-rata confidence, dan cakupan area relatif pada gambar.
              </CardDescription>
            </CardHeader>
            <CardContent className="flex flex-col gap-4">
              <div className="grid grid-cols-3 gap-2 rounded-lg border bg-muted/40 p-3 text-center">
                <div>
                  <span className="text-[11px] text-muted-foreground">Total Objek</span>
                  <p className="font-mono text-lg font-bold tabular-nums">
                    {record.detections.length}
                  </p>
                </div>
                <div>
                  <span className="text-[11px] text-muted-foreground">Mean Conf</span>
                  <p className="font-mono text-lg font-bold tabular-nums">
                    {record.meanConfidence !== null
                      ? `${(record.meanConfidence * 100).toFixed(1)}%`
                      : "—"}
                  </p>
                </div>
                <div>
                  <span className="text-[11px] text-muted-foreground">Total Area</span>
                  <p className="font-mono text-lg font-bold tabular-nums">
                    {record.totalDamageAreaPercent.toFixed(1)}%
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                {DAMAGE_CLASS_LIST.map((cls) => (
                  <div
                    key={cls.code}
                    className="flex items-center justify-between rounded-md border px-3 py-2 text-xs"
                  >
                    <div className="flex items-center gap-2">
                      <span
                        className="size-2.5 rounded-full"
                        style={{ backgroundColor: cls.colorHex }}
                      />
                      <span className="font-mono font-semibold">{cls.code}</span>
                    </div>
                    <span className="font-mono font-semibold tabular-nums">
                      {record.classCounts[cls.code] ?? 0}
                    </span>
                  </div>
                ))}
              </div>

              <Separator />

              {/* Cluster Mapping */}
              <div className="flex flex-col gap-1.5">
                <div className="flex items-center justify-between">
                  <span className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
                    <Layers className="size-3.5" />
                    Pemetaan Pola Cluster
                  </span>
                  {record.cluster.clusterId !== null && (
                    <Badge variant="secondary" className="font-mono">
                      Cluster {record.cluster.clusterId}
                    </Badge>
                  )}
                </div>
                <p className="text-sm font-semibold text-foreground">
                  {record.cluster.clusterLabel}
                </p>
                <p className="text-[11px] leading-relaxed text-muted-foreground">
                  {CLUSTERING_DISCLAIMER}
                </p>
              </div>
            </CardContent>
          </Card>

          {/* Object-level table */}
          <Card>
            <CardHeader>
              <CardTitle>Daftar Bounding Box</CardTitle>
              <CardDescription>
                Klik baris untuk menyorot kotak yang bersesuaian pada foto.
              </CardDescription>
            </CardHeader>
            <CardContent>
              {record.detections.length === 0 ? (
                <p className="py-4 text-center text-xs text-muted-foreground">
                  Tidak ada objek kerusakan yang terdeteksi pada gambar ini.
                </p>
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Kelas</TableHead>
                      <TableHead className="text-right">Conf</TableHead>
                      <TableHead className="text-right">Area</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {record.detections.map((det) => {
                      const meta = DAMAGE_CLASSES[det.classCode];
                      return (
                        <TableRow
                          key={det.id}
                          onClick={() =>
                            setSelectedBoxId(
                              selectedBoxId === det.id ? null : det.id
                            )
                          }
                          className="cursor-pointer"
                          data-state={
                            selectedBoxId === det.id ? "selected" : undefined
                          }
                        >
                          <TableCell>
                            <div className="flex items-center gap-2">
                              <span
                                className="size-2 rounded-full"
                                style={{ backgroundColor: meta.colorHex }}
                              />
                              <span className="font-mono font-semibold">
                                {det.classCode}
                              </span>
                              <span className="text-xs text-muted-foreground">
                                {meta.shortLabel}
                              </span>
                            </div>
                          </TableCell>
                          <TableCell className="text-right font-mono tabular-nums">
                            {(det.confidence * 100).toFixed(1)}%
                          </TableCell>
                          <TableCell className="text-right font-mono tabular-nums">
                            {det.areaPercent.toFixed(2)}%
                          </TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              )}
            </CardContent>
          </Card>

          <Alert>
            <AlertTriangle className="size-4" />
            <AlertTitle>Batasan Analisis</AlertTitle>
            <AlertDescription className="text-xs">
              {SYSTEM_DISCLAIMER}
            </AlertDescription>
          </Alert>
        </div>
      </div>
    </div>
  );
}
