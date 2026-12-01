"use client";

import * as React from "react";
import Link from "next/link";
import {
  AlertCircle,
  GitBranch,
  Info,
  Layers,
  Radar,
  RefreshCw,
} from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Scatter,
  ScatterChart,
  XAxis,
  YAxis,
  ZAxis,
} from "recharts";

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
  ChartContainer,
  ChartLegend,
  ChartLegendContent,
  ChartTooltip,
  ChartTooltipContent,
  type ChartConfig,
} from "@/components/ui/chart";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  fetchAnalyses,
  fetchClusteringSummary,
  fetchLiveClusterProfiles,
} from "@/lib/api/nemroad";
import {
  CLUSTERING_DISCLAIMER,
  DAMAGE_CLASSES,
  VERIFIED_CLUSTERING_BASELINE,
} from "@/lib/nemroad-constants";
import type {
  AnalysisRecord,
  ClusterAnalyticsSummary,
  ClusterProfileSpec,
} from "@/types/nemroad";

const CLUSTER_COLORS = [
  "#EA580C",
  "#D97706",
  "#2563EB",
  "#0D9488",
  "#7C3AED",
  "#DC2626",
] as const;

const compositionChartConfig = {
  D00: {
    label: "D00 — Longitudinal",
    color: DAMAGE_CLASSES.D00.colorHex,
  },
  D10: {
    label: "D10 — Transverse",
    color: DAMAGE_CLASSES.D10.colorHex,
  },
  D20: {
    label: "D20 — Alligator",
    color: DAMAGE_CLASSES.D20.colorHex,
  },
  D40: {
    label: "D40 — Pothole",
    color: DAMAGE_CLASSES.D40.colorHex,
  },
} satisfies ChartConfig;

const scatterChartConfig = {
  session: {
    label: "Citra Terdeteksi",
    color: "#D97706",
  },
} satisfies ChartConfig;

async function fetchClusterSnapshot(signal?: AbortSignal) {
  const [summary, clusterRes, analysesRes] = await Promise.all([
    fetchClusteringSummary(signal),
    fetchLiveClusterProfiles(signal),
    fetchAnalyses(signal),
  ]);
  const liveProfiles =
    summary && summary.profiles.length > 0
      ? summary.profiles
      : clusterRes.fromBackend && clusterRes.profiles.length > 0
        ? clusterRes.profiles
        : VERIFIED_CLUSTERING_BASELINE.profiles;
  const isLive = Boolean(
    summary || (clusterRes.fromBackend && clusterRes.profiles.length > 0)
  );
  return {
    summary,
    profiles: liveProfiles,
    fromBackend: isLive,
    analyses: analysesRes.items,
  };
}

export function ClusteringView() {
  const [summary, setSummary] = React.useState<ClusterAnalyticsSummary | null>(
    null
  );
  const [profiles, setProfiles] = React.useState<ClusterProfileSpec[]>(
    VERIFIED_CLUSTERING_BASELINE.profiles
  );
  const [fromBackend, setFromBackend] = React.useState(false);
  const [analyses, setAnalyses] = React.useState<AnalysisRecord[]>([]);
  const [refreshing, setRefreshing] = React.useState(false);

  const loadData = React.useCallback(async () => {
    setRefreshing(true);
    try {
      const snapshot = await fetchClusterSnapshot();
      setSummary(snapshot.summary);
      setProfiles(snapshot.profiles);
      setFromBackend(snapshot.fromBackend);
      setAnalyses(snapshot.analyses);
    } finally {
      setRefreshing(false);
    }
  }, []);

  React.useEffect(() => {
    let cancelled = false;
    fetchClusterSnapshot()
      .then((snapshot) => {
        if (cancelled) return;
        setSummary(snapshot.summary);
        setProfiles(snapshot.profiles);
        setFromBackend(snapshot.fromBackend);
        setAnalyses(snapshot.analyses);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  const compositionData = React.useMemo(
    () =>
      profiles.map((p) => ({
        cluster: `C${p.clusterId}`,
        clusterId: p.clusterId,
        nImages: p.nImages,
        sharePct: p.sharePct,
        D00: Number((p.propD00 * 100).toFixed(1)),
        D10: Number((p.propD10 * 100).toFixed(1)),
        D20: Number((p.propD20 * 100).toFixed(1)),
        D40: Number((p.propD40 * 100).toFixed(1)),
      })),
    [profiles]
  );

  const pcaSessionPoints = React.useMemo(
    () =>
      analyses
        .filter(
          (item) =>
            item.cluster.status === "clustered" &&
            item.cluster.pcaCoords !== null
        )
        .map((item) => ({
          id: item.id,
          filename: item.filename,
          clusterId: item.cluster.clusterId ?? 0,
          clusterLabel: item.cluster.clusterLabel,
          pc1: Number((item.cluster.pcaCoords?.[0] ?? 0).toFixed(3)),
          pc2: Number((item.cluster.pcaCoords?.[1] ?? 0).toFixed(3)),
          detections: item.detections.length,
        })),
    [analyses]
  );

  const noDamageCount = React.useMemo(
    () => analyses.filter((a) => a.cluster.status === "no_damage").length,
    [analyses]
  );

  const baseline = VERIFIED_CLUSTERING_BASELINE;
  const activeK = summary?.selectedK ?? baseline.selectedK;
  const activePrep = summary?.selectedPreprocessing ?? baseline.selectedPreprocessing;
  const activeStatusNote = summary?.statusNote ?? baseline.statusNote;
  const activeSil = summary?.silhouetteScore ?? baseline.metrics.silhouetteScore;
  const activeAri = summary?.ari10SeedMean ?? baseline.metrics.ari10SeedMean;
  const activeCh = summary?.calinskiHarabasz ?? baseline.metrics.calinskiHarabasz;
  const activeDb = summary?.daviesBouldin ?? baseline.metrics.daviesBouldin;
  const activeRawMean = summary?.rawStandardMeanSilK4to6 ?? baseline.ablationComparison.rawStandardMeanSilK4to6;
  const activeLogMean = summary?.log1pStandardMeanSilK4to6 ?? baseline.ablationComparison.log1pStandardMeanSilK4to6;
  const activePc1 = summary?.pcaExplainedVariance.pc1Pct ?? baseline.pcaExplainedVariance.pc1Pct;
  const activePc2 = summary?.pcaExplainedVariance.pc2Pct ?? baseline.pcaExplainedVariance.pc2Pct;
  const activePcTotal = summary?.pcaExplainedVariance.totalPct ?? baseline.pcaExplainedVariance.totalPct;
  const activeClusteredCount = summary?.nImagesClustered ?? baseline.nImagesClustered;
  const referencePcaPoints = summary?.samplePcaPoints ?? [];

  return (
    <div className="flex flex-col gap-6">
      {/* Header Band */}
      <div className="flex flex-col justify-between gap-4 border-b border-border/80 pb-4 sm:flex-row sm:items-end">
        <div className="flex flex-col gap-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="font-heading text-2xl font-bold tracking-tight text-balance text-foreground">
              Clustering Analysis
            </h1>
            <Badge variant={fromBackend ? "default" : "secondary"}>
              {fromBackend
                ? "Hasil Final Colab (YOLO Test)"
                : "Baseline Terverifikasi (GT)"}
            </Badge>
            <Badge variant="outline" className="font-mono text-[11px]">
              k={activeK} · {activePrep}
            </Badge>
          </div>
          <p className="max-w-3xl text-sm text-pretty text-muted-foreground">
            {activeStatusNote}
          </p>
        </div>

        <Button
          variant="outline"
          size="sm"
          disabled={refreshing}
          onClick={() => loadData()}
          className="transition-transform duration-150 ease-out active:scale-[0.98]"
        >
          <RefreshCw className={refreshing ? "animate-spin" : ""} />
          Muat Ulang Data
        </Button>
      </div>

      {/* Architectural Hairline KPI Metrics Strip */}
      <section className="grid grid-cols-1 divide-y rounded-lg border bg-card sm:grid-cols-2 sm:divide-x lg:grid-cols-4 lg:divide-y-0">
        <div className="flex flex-col gap-1 px-5 py-4">
          <span className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
            Silhouette Score (k={activeK})
          </span>
          <span className="font-mono text-2xl font-semibold tabular-nums text-foreground">
            {activeSil.toFixed(4)}
          </span>
          <span className="text-xs text-muted-foreground">
            Mean k=4..6: {activeRawMean.toFixed(4)} (tertinggi)
          </span>
        </div>

        <div className="flex flex-col gap-1 px-5 py-4">
          <span className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
            Stabilitas 10-Seed (ARI)
          </span>
          <span className="font-mono text-2xl font-semibold tabular-nums text-foreground">
            {activeAri.toFixed(4)}
          </span>
          <span className="text-xs text-muted-foreground">
            Konvergensi konsisten across 10 seed acak
          </span>
        </div>

        <div className="flex flex-col gap-1 px-5 py-4">
          <span className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
            Calinski-Harabasz / DB
          </span>
          <span className="font-mono text-2xl font-semibold tabular-nums text-foreground">
            {activeCh.toLocaleString("id-ID", {
              maximumFractionDigits: 2,
            })}
          </span>
          <span className="text-xs text-muted-foreground">
            Davies-Bouldin:{" "}
            <span className="font-mono tabular-nums">
              {activeDb.toFixed(4)}
            </span>
          </span>
        </div>

        <div className="flex flex-col gap-1 px-5 py-4">
          <span className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
            {summary
              ? "Cakupan Cluster Holdout Test"
              : "Cross-Check DBSCAN (eps=1.6)"}
          </span>
          <span className="font-mono text-2xl font-semibold tabular-nums text-foreground">
            {summary
              ? `${activeClusteredCount.toLocaleString("id-ID")} Citra`
              : `${baseline.metrics.dbscanEps16Clusters} Cluster`}
          </span>
          <span className="text-xs text-muted-foreground">
            {summary
              ? `${summary.nNoDamageImages.toLocaleString("id-ID")} citra masuk 'No Damage Detected'`
              : `Noise ${baseline.metrics.dbscanEps16NoisePct}% dari ${baseline.nImagesClustered.toLocaleString("id-ID")} citra`}
          </span>
        </div>
      </section>

      {/* Main Charts Row */}
      <section className="grid gap-6 lg:grid-cols-12">
        {/* Stacked Class Composition Chart */}
        <Card className="lg:col-span-7">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <Layers className="size-4 text-muted-foreground" />
              Proporsi Kelas Kerusakan per Cluster (%)
            </CardTitle>
            <CardDescription>
              Komposisi empiris 4 kelas kerusakan pada 6 cluster K-Means ({activeClusteredCount.toLocaleString("id-ID")} citra).
            </CardDescription>
          </CardHeader>
          <CardContent>
            <ChartContainer
              config={compositionChartConfig}
              className="h-[310px] w-full"
            >
              <BarChart
                data={compositionData}
                margin={{ top: 8, right: 12, left: -12, bottom: 4 }}
              >
                <CartesianGrid vertical={false} strokeDasharray="3 3" />
                <XAxis
                  dataKey="cluster"
                  tickLine={false}
                  axisLine={false}
                  fontSize={12}
                />
                <YAxis
                  tickLine={false}
                  axisLine={false}
                  fontSize={12}
                  unit="%"
                  domain={[0, 100]}
                />
                <ChartTooltip
                  content={<ChartTooltipContent indicator="dot" />}
                />
                <ChartLegend content={<ChartLegendContent />} />
                <Bar
                  dataKey="D00"
                  stackId="comp"
                  fill="var(--color-D00)"
                  radius={[0, 0, 0, 0]}
                />
                <Bar
                  dataKey="D10"
                  stackId="comp"
                  fill="var(--color-D10)"
                  radius={[0, 0, 0, 0]}
                />
                <Bar
                  dataKey="D20"
                  stackId="comp"
                  fill="var(--color-D20)"
                  radius={[0, 0, 0, 0]}
                />
                <Bar
                  dataKey="D40"
                  stackId="comp"
                  fill="var(--color-D40)"
                  radius={[4, 4, 0, 0]}
                />
              </BarChart>
            </ChartContainer>
          </CardContent>
        </Card>

        {/* PCA 2D Projection & Session Points */}
        <Card className="lg:col-span-5">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <Radar className="size-4 text-muted-foreground" />
              Proyeksi Ruang Fitur PCA 2D
            </CardTitle>
            <CardDescription>
              Explained variance: PC1{" "}
              <span className="font-mono tabular-nums">{activePc1}%</span>{" "}
              + PC2{" "}
              <span className="font-mono tabular-nums">{activePc2}%</span>{" "}
              = Total{" "}
              <span className="font-mono font-medium text-foreground tabular-nums">
                {activePcTotal}%
              </span>
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-4">
            {referencePcaPoints.length > 0 || pcaSessionPoints.length > 0 ? (
              <ChartContainer
                config={scatterChartConfig}
                className="h-[230px] w-full"
              >
                <ScatterChart
                  margin={{ top: 10, right: 12, bottom: 8, left: -12 }}
                >
                  <CartesianGrid strokeDasharray="3 3" />
                  <XAxis
                    type="number"
                    dataKey="pc1"
                    name="PC1"
                    tickLine={false}
                    fontSize={12}
                  />
                  <YAxis
                    type="number"
                    dataKey="pc2"
                    name="PC2"
                    tickLine={false}
                    fontSize={12}
                  />
                  <ZAxis
                    type="number"
                    dataKey={pcaSessionPoints.length > 0 ? "detections" : "totalObjects"}
                    range={[28, 120]}
                  />
                  <ChartTooltip
                    cursor={{ strokeDasharray: "3 3" }}
                    content={<ChartTooltipContent hideLabel />}
                  />
                  {referencePcaPoints.length > 0 && (
                    <Scatter
                      name="Sampel Test Colab"
                      data={referencePcaPoints}
                      fill="#64748B"
                      fillOpacity={0.55}
                    >
                      {referencePcaPoints.map((pt) => (
                        <Cell
                          key={pt.filename}
                          fill={
                            CLUSTER_COLORS[pt.clusterId % CLUSTER_COLORS.length]
                          }
                        />
                      ))}
                    </Scatter>
                  )}
                  {pcaSessionPoints.length > 0 && (
                    <Scatter
                      name="Inferensi Anda"
                      data={pcaSessionPoints}
                      fill="#141A24"
                    >
                      {pcaSessionPoints.map((pt) => (
                        <Cell
                          key={pt.id}
                          fill={
                            CLUSTER_COLORS[pt.clusterId % CLUSTER_COLORS.length]
                          }
                          stroke="#141A24"
                          strokeWidth={1.5}
                        />
                      ))}
                    </Scatter>
                  )}
                </ScatterChart>
              </ChartContainer>
            ) : (
              <Empty className="min-h-[210px] border-dashed py-6">
                <EmptyHeader>
                  <EmptyMedia variant="icon">
                    <Radar />
                  </EmptyMedia>
                  <EmptyTitle>Belum Ada Titik Proyeksi Sesi</EmptyTitle>
                  <EmptyDescription>
                    Koordinat proyeksi (PC1, PC2) tiap citra dipetakan langsung oleh{" "}
                    <code className="font-mono text-xs">pca_2d_raw.joblib</code> saat inferensi FastAPI aktif. Tidak ada titik sintetis yang dibuat.
                  </EmptyDescription>
                </EmptyHeader>
                <EmptyContent>
                  <Button
                    size="sm"
                    variant="outline"
                    render={<Link href="/advance/detect" />}
                    nativeButton={false}
                  >
                    Buka Halaman Deteksi
                  </Button>
                </EmptyContent>
              </Empty>
            )}

            <div className="rounded-lg border bg-muted/40 p-3 text-xs leading-relaxed text-muted-foreground">
              <div className="mb-1 flex items-center justify-between font-medium text-foreground">
                <span>Aturan Khusus: No Damage Detected</span>
                <Badge variant="outline" className="font-mono tabular-nums">
                  {noDamageCount} citra sesi
                </Badge>
              </div>
              Citra dengan <span className="font-mono">0</span> kotak deteksi melewati threshold tidak dimasukkan ke ruang K-Means (<code className="font-mono">clusterId = null</code>).
            </div>
          </CardContent>
        </Card>
      </section>

      {/* Preprocessing Ablation Summary */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="flex items-center gap-2 text-base">
            <GitBranch className="size-4 text-muted-foreground" />
            Ablasi Preprocessing & Pemilihan Jumlah Cluster
          </CardTitle>
          <CardDescription>
            Perbandingan terverifikasi antara penskalaan standar langsung dan transformasi logaritmik sebelum standardisasi.
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4 md:grid-cols-2">
          <div className="flex flex-col justify-between gap-2 rounded-lg border border-amber-500/40 bg-amber-50/40 p-4">
            <div className="flex items-center justify-between gap-2">
              <span className="font-mono text-sm font-semibold">
                raw_standard (Terpilih)
              </span>
              <Badge>Mean Silhouette: {activeRawMean.toFixed(4)}</Badge>
            </div>
            <p className="text-xs leading-relaxed text-muted-foreground">
              Mempertahankan kontras besar antar fitur (jumlah objek, luas relatif, rasio aspek, dan proporsi kelas), menghasilkan separasi lebih tajam untuk k=4..6.
            </p>
          </div>

          <div className="flex flex-col justify-between gap-2 rounded-lg border bg-card p-4">
            <div className="flex items-center justify-between gap-2">
              <span className="font-mono text-sm font-medium text-muted-foreground">
                log1p_standard (Pembanding)
              </span>
              <Badge variant="outline" className="font-mono tabular-nums">
                Mean Silhouette: {activeLogMean.toFixed(4)}
              </Badge>
            </div>
            <p className="text-xs leading-relaxed text-muted-foreground">
              Mengompres rentang ekstrem pada luas area dan jumlah objek, namun menurunkan rata-rata separasi antar cluster pada rentang k=4..6.
            </p>
          </div>
        </CardContent>
      </Card>

      {/* 6 Cluster Profile Table */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">
            Ringkasan Profil 6 Cluster Empiris
          </CardTitle>
          <CardDescription>
            Rata-rata fitur morfologi dan komposisi kelas per cluster. Label hanya mendeskripsikan kemiripan fitur geometris.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="overflow-x-auto">
            <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="w-[100px]">Cluster</TableHead>
                <TableHead>Profil Empiris</TableHead>
                <TableHead className="text-right">Citra</TableHead>
                <TableHead className="text-right">Porsi</TableHead>
                <TableHead className="text-right">Mean Objek</TableHead>
                <TableHead className="text-right">Luas Area</TableHead>
                <TableHead className="text-right">Aspect Ratio</TableHead>
                <TableHead className="text-right">Proporsi Dominan</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {profiles.map((p) => {
                const color =
                  CLUSTER_COLORS[p.clusterId % CLUSTER_COLORS.length];
                return (
                  <TableRow key={p.clusterId}>
                    <TableCell>
                      <div className="flex items-center gap-2 font-mono font-semibold">
                        <span
                          className="size-2.5 shrink-0 rounded-full"
                          style={{ backgroundColor: color }}
                        />
                        C{p.clusterId}
                      </div>
                    </TableCell>
                    <TableCell className="min-w-[220px] max-w-[300px] whitespace-normal text-sm leading-snug">
                      {p.empiricalProfile}
                    </TableCell>
                    <TableCell className="text-right font-mono tabular-nums">
                      {p.nImages.toLocaleString("id-ID")}
                    </TableCell>
                    <TableCell className="text-right font-mono tabular-nums">
                      {p.sharePct.toFixed(2)}%
                    </TableCell>
                    <TableCell className="text-right font-mono tabular-nums">
                      {p.meanObjects.toFixed(2)}
                    </TableCell>
                    <TableCell className="text-right font-mono tabular-nums">
                      {p.totalAreaPct.toFixed(2)}%
                    </TableCell>
                    <TableCell className="text-right font-mono tabular-nums">
                      {p.meanAspectRatio.toFixed(2)}
                    </TableCell>
                    <TableCell className="text-right font-mono text-xs text-muted-foreground tabular-nums">
                      D00 {(p.propD00 * 100).toFixed(0)}% · D10{" "}
                      {(p.propD10 * 100).toFixed(0)}% · D20{" "}
                      {(p.propD20 * 100).toFixed(0)}% · D40{" "}
                      {(p.propD40 * 100).toFixed(0)}%
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
          </div>
        </CardContent>
      </Card>

      {/* Scientific & Safety Disclaimer */}
      <Alert>
        <Info className="size-4" />
        <AlertTitle>Batasan Interpretasi Clustering</AlertTitle>
        <AlertDescription className="flex items-start gap-2">
          <span>{CLUSTERING_DISCLAIMER}</span>
          <AlertCircle className="mt-0.5 hidden size-3.5 shrink-0" />
        </AlertDescription>
      </Alert>
    </div>
  );
}
