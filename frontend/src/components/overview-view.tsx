"use client";

import * as React from "react";
import Link from "next/link";
import {
  ArrowRight,
  Camera,
  FileSearch,
  Layers,
} from "lucide-react";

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
import { checkBackendHealth, fetchAnalyses } from "@/lib/api/nemroad";
import {
  DAMAGE_CLASS_LIST,
  SYSTEM_DISCLAIMER,
  VERIFIED_DATASET_FACTS,
} from "@/lib/nemroad-constants";
import type {
  AnalysisRecord,
  BackendHealthStatus,
  DamageClassCode,
} from "@/types/nemroad";

export function OverviewView() {
  const [analyses, setAnalyses] = React.useState<AnalysisRecord[]>([]);
  const [fromBackend, setFromBackend] = React.useState(false);
  const [health, setHealth] = React.useState<BackendHealthStatus | null>(null);

  React.useEffect(() => {
    const controller = new AbortController();
    fetchAnalyses(controller.signal)
      .then((res) => {
        setAnalyses(res.items);
        setFromBackend(res.fromBackend);
      })
      .catch(() => {});

    checkBackendHealth(controller.signal)
      .then((status) => {
        if (!controller.signal.aborted) {
          setHealth(status);
        }
      })
      .catch(() => {});

    return () => controller.abort();
  }, []);

  const storageLabel = React.useMemo(() => {
    if (!fromBackend && !health?.connected) {
      return "Mode Preview (Tanpa Backend)";
    }
    if (health?.databaseDialect === "postgresql") {
      return "PostgreSQL Live";
    }
    if (health?.databaseDialect === "sqlite") {
      return "SQLite Lokal";
    }
    return fromBackend ? "Database Aktif" : "Sesi Browser Lokal";
  }, [fromBackend, health]);

  const storageSubtitle = React.useMemo(() => {
    if (health?.databaseDialect === "postgresql") {
      return "Tersimpan persisten di database PostgreSQL";
    }
    if (health?.databaseDialect === "sqlite") {
      return "Tersimpan persisten di database SQLite";
    }
    return fromBackend
      ? "Tersimpan di database backend"
      : "Tercatat pada sesi lokal browser";
  }, [fromBackend, health]);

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
      {/* Editorial Header Strip */}
      <section className="flex flex-col justify-between gap-4 border-b border-border/80 pb-5 md:flex-row md:items-end">
        <div className="flex max-w-2xl flex-col gap-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-mono text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
              Workbench Teknis · RDD2022 + K-Means
            </span>
            <span aria-hidden="true" className="text-muted-foreground/40">
              /
            </span>
            <span className="inline-flex items-center gap-1.5 font-mono text-[11px] text-foreground/80">
              <span
                className={`size-1.5 rounded-full ${
                  fromBackend || health?.connected
                    ? "bg-emerald-600"
                    : "bg-amber-600"
                }`}
              />
              {storageLabel}
            </span>
          </div>
          <h2 className="font-heading text-2xl font-bold tracking-tight text-balance text-foreground md:text-[26px]">
            Dokumentasi &amp; Analisis Kerusakan Jalan Berbasis Citra
          </h2>
          <p className="text-sm leading-relaxed text-pretty text-muted-foreground">
            Deteksi retakan (D00, D10, D20) dan lubang jalan (D40) pada citra permukaan aspal, lalu kelompokkan polanya dengan pemetaan K-Means.
          </p>
        </div>

        <div className="flex shrink-0 flex-wrap items-center gap-2">
          <Button
            render={<Link href="/advance/detect" />}
            nativeButton={false}
            className="transition-transform duration-150 ease-out active:scale-[0.98]"
          >
            <Camera data-icon="inline-start" />
            Mulai Analisis Foto
          </Button>
          <Button
            variant="outline"
            render={<Link href="/advance/analytics" />}
            nativeButton={false}
            className="transition-transform duration-150 ease-out active:scale-[0.98]"
          >
            Metrik Model
            <ArrowRight data-icon="inline-end" />
          </Button>
        </div>
      </section>

      {/* Architectural Hairline KPI Band (100% Real Data, Zero Dummy) */}
      <section className="grid grid-cols-1 divide-y rounded-lg border bg-card sm:grid-cols-2 sm:divide-x lg:grid-cols-4 lg:divide-y-0">
        <div className="flex flex-col gap-1 px-5 py-4">
          <span className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
            Gambar Dianalisis
          </span>
          <span className="font-mono text-2xl font-semibold tabular-nums text-foreground">
            {analyses.length}
          </span>
          <span className="text-xs text-muted-foreground">
            {storageSubtitle}
          </span>
        </div>

        <div className="flex flex-col gap-1 px-5 py-4">
          <span className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
            Objek Terdeteksi
          </span>
          <span className="font-mono text-2xl font-semibold tabular-nums text-foreground">
            {totalDetections}
          </span>
          <span className="text-xs text-muted-foreground">
            Akumulasi bounding box 4 kelas
          </span>
        </div>

        <div className="flex flex-col gap-1 px-5 py-4">
          <span className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
            Data Latih Aktif
          </span>
          <span className="font-mono text-2xl font-semibold tabular-nums text-foreground">
            {VERIFIED_DATASET_FACTS.activeYoloImages.toLocaleString("id-ID")}
          </span>
          <span className="text-xs text-muted-foreground">
            Citra RDD2022 (India + China_MB + Czech)
          </span>
        </div>

        <div className="flex flex-col gap-1 px-5 py-4">
          <span className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
            Penguatan Kelas D10
          </span>
          <span className="font-mono text-2xl font-semibold tabular-nums text-foreground">
            {VERIFIED_DATASET_FACTS.d10Multiplier}×
          </span>
          <span className="text-xs text-muted-foreground">
            Dari 63 (India) menjadi 1.396 anotasi
          </span>
        </div>
      </section>

      {/* Main Split: Recent Analyses Ledger vs 4 Target Classes */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <section className="flex flex-col overflow-hidden rounded-lg border bg-card lg:col-span-7">
          <header className="flex items-center justify-between gap-3 border-b px-5 py-3.5">
            <div>
              <h3 className="font-heading text-sm font-semibold text-foreground">
                Aktivitas Analisis Terbaru
              </h3>
              <p className="text-xs text-muted-foreground">
                Rekaman aktual dari backend atau preview sesi aktif.
              </p>
            </div>
            <Button
              variant="ghost"
              size="sm"
              render={<Link href="/advance/history" />}
              nativeButton={false}
              className="text-xs"
            >
              Semua Riwayat
              <ArrowRight data-icon="inline-end" />
            </Button>
          </header>

          <div className="flex-1">
            {analyses.length === 0 ? (
              <div className="p-6">
                <Empty>
                  <EmptyHeader>
                    <EmptyMedia variant="icon">
                      <FileSearch />
                    </EmptyMedia>
                    <EmptyTitle>Belum ada riwayat analisis</EmptyTitle>
                    <EmptyDescription className="text-pretty">
                      Statistik operasional terisi otomatis dari hasil analisis nyata saat Anda menjalankan deteksi foto.
                    </EmptyDescription>
                  </EmptyHeader>
                  <EmptyContent>
                    <Button
                      variant="outline"
                      render={<Link href="/advance/detect" />}
                      nativeButton={false}
                    >
                      Buka AI Detection
                    </Button>
                  </EmptyContent>
                </Empty>
              </div>
            ) : (
              <div className="flex flex-col divide-y">
                {analyses.slice(0, 5).map((item) => (
                  <Link
                    key={item.id}
                    href={`/advance/results/${encodeURIComponent(item.id)}`}
                    className="flex items-center justify-between gap-3 px-5 py-3 transition-colors duration-150 hover:bg-muted/40"
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      {item.imageUrl ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={item.imageUrl}
                          alt={item.filename}
                          className="size-10 shrink-0 rounded border object-cover bg-muted"
                        />
                      ) : (
                        <div className="flex size-10 shrink-0 items-center justify-center rounded border bg-muted/50">
                          <Layers className="size-4 text-muted-foreground" />
                        </div>
                      )}
                      <div className="min-w-0">
                        <p className="truncate font-mono text-xs font-semibold text-foreground">
                          {item.filename}
                        </p>
                        <p className="truncate text-xs text-muted-foreground">
                          {item.cluster.clusterLabel}
                        </p>
                      </div>
                    </div>
                    <Badge
                      variant="outline"
                      className="shrink-0 font-mono text-[11px] tabular-nums"
                    >
                      {item.detections.length} objek
                    </Badge>
                  </Link>
                ))}
              </div>
            )}
          </div>
        </section>

        <section className="flex flex-col overflow-hidden rounded-lg border bg-card lg:col-span-5">
          <header className="border-b px-5 py-3.5">
            <h3 className="font-heading text-sm font-semibold text-foreground">
              Empat Kelas Target (RDD2022)
            </h3>
            <p className="text-xs text-muted-foreground">
              Kategori kerusakan aspal yang dikenali model aktif.
            </p>
          </header>

          <div className="flex flex-col divide-y">
            {DAMAGE_CLASS_LIST.map((cls) => (
              <div
                key={cls.code}
                className="flex items-start justify-between gap-3 px-5 py-3.5"
              >
                <div className="flex items-start gap-2.5">
                  <span
                    className="mt-1.5 size-2 shrink-0 rounded-full"
                    style={{ backgroundColor: cls.colorHex }}
                  />
                  <div className="flex flex-col gap-0.5">
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-xs font-bold text-foreground">
                        {cls.code}
                      </span>
                      <span className="text-xs font-medium text-foreground">
                        {cls.label}
                      </span>
                    </div>
                    <p className="text-xs leading-relaxed text-muted-foreground">
                      {cls.description}
                    </p>
                  </div>
                </div>
                <span className="shrink-0 font-mono text-xs font-semibold tabular-nums text-foreground">
                  {classTotals[cls.code]}
                </span>
              </div>
            ))}
          </div>
        </section>
      </div>

      <footer className="border-t border-border/80 pt-3 text-xs leading-relaxed text-muted-foreground">
        {SYSTEM_DISCLAIMER}
      </footer>
    </div>
  );
}
