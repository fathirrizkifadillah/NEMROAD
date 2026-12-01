"use client";

import * as React from "react";
import {
  Activity,
  BarChart3,
  Clock,
  Cpu,
  Database,
  FileCheck2,
  FlaskConical,
  Grid2x2,
  SlidersHorizontal,
} from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  XAxis,
  YAxis,
} from "recharts";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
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
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { fetchModelEvaluation } from "@/lib/api/nemroad";
import {
  DAMAGE_CLASSES,
  VERIFIED_DATASET_FACTS,
} from "@/lib/nemroad-constants";
import type { ModelEvaluationSummary } from "@/types/nemroad";

const datasetChartConfig = {
  D00: {
    label: "D00 (Longitudinal)",
    color: DAMAGE_CLASSES.D00.colorHex,
  },
  D10: {
    label: "D10 (Transverse)",
    color: DAMAGE_CLASSES.D10.colorHex,
  },
  D20: {
    label: "D20 (Alligator)",
    color: DAMAGE_CLASSES.D20.colorHex,
  },
  D40: {
    label: "D40 (Pothole)",
    color: DAMAGE_CLASSES.D40.colorHex,
  },
} satisfies ChartConfig;

const sweepChartConfig = {
  precision: {
    label: "Precision",
    color: "#2563EB",
  },
  recall: {
    label: "Recall",
    color: "#EA580C",
  },
  f1: {
    label: "F1-Score",
    color: "#0D9488",
  },
  negFpRate: {
    label: "Neg FP Rate",
    color: "#DC2626",
  },
} satisfies ChartConfig;

const EXPERIMENT_SPECS = [
  {
    code: "Exp A",
    arch: "yolo11n",
    imgsz: 640,
    epochs: 60,
    batch: 16,
    note: "Baseline ringan & cepat pada CPU/ONNX",
  },
  {
    code: "Exp B",
    arch: "yolo11s",
    imgsz: 736,
    epochs: 60,
    batch: 16,
    note: "Kapasitas lebih besar + resolusi 736 untuk retak tipis",
  },
] as const;

export function AnalyticsView() {
  const [evaluation, setEvaluation] =
    React.useState<ModelEvaluationSummary | null>(null);

  React.useEffect(() => {
    const controller = new AbortController();
    fetchModelEvaluation(controller.signal)
      .then(setEvaluation)
      .catch(() => {});
    return () => controller.abort();
  }, []);

  const isReady =
    evaluation?.status === "ready" && evaluation.overall !== null;

  const countryChartData = React.useMemo(
    () =>
      VERIFIED_DATASET_FACTS.countries.map((c) => ({
        country: c.country,
        D00: c.D00,
        D10: c.D10,
        D20: c.D20,
        D40: c.D40,
      })),
    []
  );

  return (
    <div className="flex flex-col gap-6">
      {/* Header Band */}
      <div className="flex flex-col justify-between gap-4 border-b border-border/80 pb-4 sm:flex-row sm:items-end">
        <div className="flex flex-col gap-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="font-heading text-2xl font-bold tracking-tight text-balance text-foreground">
              Analytics &amp; Audit Dataset
            </h1>
            <Badge variant={isReady ? "default" : "secondary"}>
              {isReady
                ? "Metrik Evaluasi Terhubung"
                : "Menunggu Artefak Colab / FastAPI"}
            </Badge>
          </div>
          <p className="max-w-3xl text-sm text-pretty text-muted-foreground">
            Transparansi performa deteksi objek YOLO11 serta audit lengkap dataset multi-country RDD2022.
          </p>
        </div>
      </div>

      <Tabs defaultValue="model" className="flex flex-col gap-6">
        <TabsList className="w-fit">
          <TabsTrigger value="model">
            <FlaskConical />
            Evaluasi Model YOLO
          </TabsTrigger>
          <TabsTrigger value="dataset">
            <Database />
            Dataset RDD2022
          </TabsTrigger>
        </TabsList>

        {/* Tab 1: Model Evaluation */}
        <TabsContent value="model" className="flex flex-col gap-6">
          {!isReady || !evaluation?.overall ? (
            <>
              <Alert>
                <Clock className="size-4" />
                <AlertTitle>
                  Menunggu Artefak Evaluasi Final Colab / FastAPI
                </AlertTitle>
                <AlertDescription>
                  Metrik mAP@50, Precision, Recall, serta Confusion Matrix pada Validation & Test Holdout tidak dibuat fiktif. Panel ini akan terisi otomatis begitu file hasil training Colab terhubung melalui backend FastAPI (<code className="font-mono text-xs">/api/analytics/model</code>).
                </AlertDescription>
              </Alert>

              <div className="grid gap-6 lg:grid-cols-12">
                <Card className="lg:col-span-7">
                  <CardHeader>
                    <CardTitle className="flex items-center gap-2 text-base">
                      <FileCheck2 className="size-4 text-muted-foreground" />
                      Protokol Eksperimen Training Aktif
                    </CardTitle>
                    <CardDescription>
                      Dua kandidat model dilatih menggunakan data bersih Phase 2 (Train 4.574 citra, Val 1.685 citra, Test Holdout 1.685 citra).
                    </CardDescription>
                  </CardHeader>
                  <CardContent>
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead>Eksperimen</TableHead>
                          <TableHead>Arsitektur</TableHead>
                          <TableHead className="text-right">Resolusi</TableHead>
                          <TableHead className="text-right">Epoch</TableHead>
                          <TableHead className="text-right">Batch</TableHead>
                          <TableHead>Fokus Evaluasi</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {EXPERIMENT_SPECS.map((exp) => (
                          <TableRow key={exp.code}>
                            <TableCell className="font-mono font-medium">
                              {exp.code}
                            </TableCell>
                            <TableCell className="font-mono">
                              {exp.arch}
                            </TableCell>
                            <TableCell className="text-right font-mono tabular-nums">
                              {exp.imgsz}px
                            </TableCell>
                            <TableCell className="text-right font-mono tabular-nums">
                              {exp.epochs}
                            </TableCell>
                            <TableCell className="text-right font-mono tabular-nums">
                              {exp.batch}
                            </TableCell>
                            <TableCell className="text-sm text-muted-foreground">
                              {exp.note}
                            </TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>

                    <div className="mt-4 rounded-lg border bg-muted/40 p-3 text-xs leading-relaxed text-muted-foreground">
                      <span className="font-medium text-foreground">
                        Aturan Seleksi & Kalibrasi:
                      </span>{" "}
                      Model pemenang dipilih berdasarkan <code className="font-mono">mAP@50</code> tertinggi di split Validation, lalu ambang confidence dikalibrasi pada Validation sebelum dievaluasi satu kali pada Holdout Test Set dan diukur latensi CPU ONNX-nya.
                    </div>
                  </CardContent>
                </Card>

                <Card className="lg:col-span-5">
                  <CardHeader>
                    <CardTitle className="flex items-center gap-2 text-base">
                      <Grid2x2 className="size-4 text-muted-foreground" />
                      Confusion Matrix (5×5)
                    </CardTitle>
                    <CardDescription>
                      Label target: D00, D10, D20, D40, dan Background.
                    </CardDescription>
                  </CardHeader>
                  <CardContent>
                    <Empty className="min-h-[220px] border-dashed py-8">
                      <EmptyHeader>
                        <EmptyMedia variant="icon">
                          <BarChart3 />
                        </EmptyMedia>
                        <EmptyTitle>Matriks Belum Tersedia</EmptyTitle>
                        <EmptyDescription>
                          Menunggu <code className="font-mono text-xs">evaluation_test_summary.json</code> dari hasil training Colab untuk menampilkan matriks kebingungan aktual.
                        </EmptyDescription>
                      </EmptyHeader>
                    </Empty>
                  </CardContent>
                </Card>
              </div>
            </>
          ) : (
            <>
              {/* Live Evaluation Metrics Hairline Band */}
              <section className="grid grid-cols-1 divide-y rounded-lg border bg-card sm:grid-cols-2 sm:divide-x lg:grid-cols-5 lg:divide-y-0">
                <div className="flex flex-col gap-1 px-5 py-4">
                  <span className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
                    mAP@50
                  </span>
                  <span className="font-mono text-2xl font-semibold tabular-nums text-foreground">
                    {(evaluation.overall.mAP50 * 100).toFixed(2)}%
                  </span>
                  <span className="text-xs text-muted-foreground">
                    {evaluation.onnxLatencyMs !== null &&
                    evaluation.onnxLatencyMs !== undefined ? (
                      <span className="inline-flex items-center gap-1 font-mono">
                        <Cpu className="size-3" />
                        {evaluation.onnxLatencyMs.toFixed(1)} ms CPU ONNX
                      </span>
                    ) : (
                      <span>
                        {evaluation.modelName} @ {evaluation.imgsz}px
                      </span>
                    )}
                  </span>
                </div>

                <div className="flex flex-col gap-1 px-5 py-4">
                  <span className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
                    mAP@50-95
                  </span>
                  <span className="font-mono text-2xl font-semibold tabular-nums text-foreground">
                    {(evaluation.overall.mAP50_95 * 100).toFixed(2)}%
                  </span>
                  <span className="text-xs text-muted-foreground">
                    IoU 0.50–0.95
                  </span>
                </div>

                <div className="flex flex-col gap-1 px-5 py-4">
                  <span className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
                    Precision
                  </span>
                  <span className="font-mono text-2xl font-semibold tabular-nums text-foreground">
                    {(evaluation.overall.precision * 100).toFixed(2)}%
                  </span>
                  <span className="text-xs text-muted-foreground">
                    Conf threshold{" "}
                    {evaluation.lockedConfThreshold !== null
                      ? evaluation.lockedConfThreshold.toFixed(2)
                      : "default"}
                  </span>
                </div>

                <div className="flex flex-col gap-1 px-5 py-4">
                  <span className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
                    Recall
                  </span>
                  <span className="font-mono text-2xl font-semibold tabular-nums text-foreground">
                    {(evaluation.overall.recall * 100).toFixed(2)}%
                  </span>
                  <span className="text-xs text-muted-foreground">
                    Holdout test evaluation
                  </span>
                </div>

                <div className="flex flex-col gap-1 px-5 py-4">
                  <span className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
                    F1-Score
                  </span>
                  <span className="font-mono text-2xl font-semibold tabular-nums text-foreground">
                    {(evaluation.overall.f1Score * 100).toFixed(2)}%
                  </span>
                  <span className="text-xs text-muted-foreground">
                    Keseimbangan P &amp; R
                  </span>
                </div>
              </section>

              <div className="grid gap-6 lg:grid-cols-12">
                <Card className="lg:col-span-6">
                  <CardHeader>
                    <CardTitle className="text-base">
                      Performa per Kelas Kerusakan
                    </CardTitle>
                  </CardHeader>
                  <CardContent>
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead>Kelas</TableHead>
                          <TableHead className="text-right">Precision</TableHead>
                          <TableHead className="text-right">Recall</TableHead>
                          <TableHead className="text-right">F1</TableHead>
                          <TableHead className="text-right">mAP@50</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {evaluation.perClass.map((row) => (
                          <TableRow key={row.classCode}>
                            <TableCell className="font-mono font-medium">
                              {row.classCode}
                            </TableCell>
                            <TableCell className="text-right font-mono tabular-nums">
                              {(row.precision * 100).toFixed(1)}%
                            </TableCell>
                            <TableCell className="text-right font-mono tabular-nums">
                              {(row.recall * 100).toFixed(1)}%
                            </TableCell>
                            <TableCell className="text-right font-mono tabular-nums">
                              {(row.f1Score * 100).toFixed(1)}%
                            </TableCell>
                            <TableCell className="text-right font-mono tabular-nums">
                              {(row.mAP50 * 100).toFixed(1)}%
                            </TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </CardContent>
                </Card>

                <Card className="lg:col-span-6">
                  <CardHeader>
                    <CardTitle className="text-base">
                      Audit Slice per Negara
                    </CardTitle>
                  </CardHeader>
                  <CardContent>
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead>Negara</TableHead>
                          <TableHead className="text-right">Citra</TableHead>
                          <TableHead className="text-right">GT Box</TableHead>
                          <TableHead className="text-right">Precision</TableHead>
                          <TableHead className="text-right">Recall</TableHead>
                          <TableHead className="text-right">Neg FP</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {evaluation.perCountrySlice.map((slice) => (
                          <TableRow key={slice.country}>
                            <TableCell className="font-medium">
                              {slice.country}
                            </TableCell>
                            <TableCell className="text-right font-mono tabular-nums">
                              {slice.images}
                            </TableCell>
                            <TableCell className="text-right font-mono tabular-nums">
                              {slice.gtBoxes}
                            </TableCell>
                            <TableCell className="text-right font-mono tabular-nums">
                              {(slice.precision * 100).toFixed(1)}%
                            </TableCell>
                            <TableCell className="text-right font-mono tabular-nums">
                              {(slice.recall * 100).toFixed(1)}%
                            </TableCell>
                            <TableCell className="text-right font-mono tabular-nums">
                              {(slice.negFpRate * 100).toFixed(1)}%
                            </TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </CardContent>
                </Card>
              </div>

              {/* Confusion Matrix + Validation Threshold Sweep */}
              <div className="grid gap-6 lg:grid-cols-12">
                {evaluation.confusionMatrix && (
                  <Card className="lg:col-span-6">
                    <CardHeader>
                      <CardTitle className="flex items-center gap-2 text-base">
                        <Grid2x2 className="size-4 text-muted-foreground" />
                        Confusion Matrix (5×5 Holdout Test)
                      </CardTitle>
                      <CardDescription>
                        Baris = Ground Truth, Kolom = Prediksi YOLO (conf ≥{" "}
                        {evaluation.lockedConfThreshold?.toFixed(2) ?? "0.25"}).
                      </CardDescription>
                    </CardHeader>
                    <CardContent>
                      <div className="overflow-x-auto">
                        <table className="w-full border-collapse text-center font-mono text-xs tabular-nums">
                          <thead>
                            <tr>
                              <th className="p-2 text-left text-muted-foreground">
                                GT \ Pred
                              </th>
                              {evaluation.confusionLabels.map((lbl) => (
                                <th
                                  key={lbl}
                                  className="p-2 font-semibold text-foreground"
                                >
                                  {lbl}
                                </th>
                              ))}
                            </tr>
                          </thead>
                          <tbody>
                            {evaluation.confusionMatrix.map((row, rIdx) => {
                              const rowMax = Math.max(...row, 1);
                              return (
                                <tr key={evaluation.confusionLabels[rIdx] ?? rIdx}>
                                  <td className="p-2 text-left font-semibold text-foreground">
                                    {evaluation.confusionLabels[rIdx]}
                                  </td>
                                  {row.map((val, cIdx) => {
                                    const isDiag =
                                      rIdx === cIdx && rIdx < row.length - 1;
                                    const intensity = Math.min(
                                      0.85,
                                      0.06 + (val / rowMax) * 0.55
                                    );
                                    const bgStyle =
                                      val === 0
                                        ? "transparent"
                                        : isDiag
                                          ? `rgba(13, 148, 136, ${intensity.toFixed(2)})`
                                          : `rgba(217, 119, 6, ${(intensity * 0.65).toFixed(2)})`;
                                    return (
                                      <td
                                        key={cIdx}
                                        className="border border-border p-2 font-medium"
                                        style={{ backgroundColor: bgStyle }}
                                      >
                                        {val}
                                      </td>
                                    );
                                  })}
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    </CardContent>
                  </Card>
                )}

                {evaluation.valThresholdSweep &&
                  evaluation.valThresholdSweep.length > 0 && (() => {
                    const peak = evaluation.valThresholdSweep.reduce((best, cur) =>
                      cur.f1 > best.f1 ? cur : best
                    );
                    return (
                    <Card className="lg:col-span-6">
                      <CardHeader>
                        <CardTitle className="flex items-center gap-2 text-base">
                          <SlidersHorizontal className="size-4 text-muted-foreground" />
                          Calibration Sweep (Validation Set)
                        </CardTitle>
                        <CardDescription>
                          Titik kunci conf={peak.conf.toFixed(2)} memaksimalkan F1 Validasi ({peak.f1.toFixed(4)}); ambang lebih tinggi menekan Neg FP Rate.
                        </CardDescription>
                      </CardHeader>
                      <CardContent>
                        <ChartContainer
                          config={sweepChartConfig}
                          className="h-[250px] w-full"
                        >
                          <LineChart
                            data={evaluation.valThresholdSweep}
                            margin={{ top: 8, right: 12, left: -12, bottom: 4 }}
                          >
                            <CartesianGrid strokeDasharray="3 3" />
                            <XAxis
                              dataKey="conf"
                              tickLine={false}
                              fontSize={12}
                            />
                            <YAxis
                              tickLine={false}
                              fontSize={12}
                              domain={[0, 1]}
                            />
                            <ChartTooltip content={<ChartTooltipContent />} />
                            <ChartLegend content={<ChartLegendContent />} />
                            <Line
                              type="monotone"
                              dataKey="precision"
                              stroke="var(--color-precision)"
                              strokeWidth={2}
                              dot={{ r: 2.5 }}
                            />
                            <Line
                              type="monotone"
                              dataKey="recall"
                              stroke="var(--color-recall)"
                              strokeWidth={2}
                              dot={{ r: 2.5 }}
                            />
                            <Line
                              type="monotone"
                              dataKey="f1"
                              stroke="var(--color-f1)"
                              strokeWidth={2.5}
                              dot={{ r: 3 }}
                            />
                            <Line
                              type="monotone"
                              dataKey="negFpRate"
                              stroke="var(--color-negFpRate)"
                              strokeWidth={1.75}
                              strokeDasharray="4 3"
                              dot={false}
                            />
                          </LineChart>
                        </ChartContainer>
                      </CardContent>
                    </Card>
                    );
                  })()}
              </div>

              {/* Variant Ablation & BBox Size Slices */}
              <div className="grid gap-6 lg:grid-cols-12">
                {evaluation.variantComparison &&
                  evaluation.variantComparison.length > 0 && (() => {
                    const winner =
                      evaluation.variantComparison.find((v) => v.selected) ??
                      evaluation.variantComparison[0];
                    return (
                    <Card className="lg:col-span-7">
                      <CardHeader>
                        <CardTitle className="flex items-center gap-2 text-base">
                          <Activity className="size-4 text-muted-foreground" />
                          Perbandingan Eksperimen Model (Exp A vs Exp B)
                        </CardTitle>
                        <CardDescription>
                          {winner.variant} terpilih dengan Val mAP@50{" "}
                          {(winner.valMap50 * 100).toFixed(2)}% (CPU ONNX{" "}
                          {winner.cpuOnnxMs.toFixed(1)} ms).
                        </CardDescription>
                      </CardHeader>
                      <CardContent>
                        <Table>
                          <TableHeader>
                            <TableRow>
                              <TableHead>Varian</TableHead>
                              <TableHead className="text-right">ImgSz</TableHead>
                              <TableHead className="text-right">Val P</TableHead>
                              <TableHead className="text-right">Val R</TableHead>
                              <TableHead className="text-right">Val mAP@50</TableHead>
                              <TableHead className="text-right">CPU ONNX</TableHead>
                            </TableRow>
                          </TableHeader>
                          <TableBody>
                            {evaluation.variantComparison.map((v) => (
                              <TableRow key={v.variant}>
                                <TableCell className="font-mono text-xs">
                                  <div className="flex items-center gap-2">
                                    <span>{v.variant}</span>
                                    {v.selected && <Badge>Terpilih</Badge>}
                                  </div>
                                </TableCell>
                                <TableCell className="text-right font-mono tabular-nums">
                                  {v.imgsz}
                                </TableCell>
                                <TableCell className="text-right font-mono tabular-nums">
                                  {(v.valPrecision * 100).toFixed(2)}%
                                </TableCell>
                                <TableCell className="text-right font-mono tabular-nums">
                                  {(v.valRecall * 100).toFixed(2)}%
                                </TableCell>
                                <TableCell className="text-right font-mono font-semibold tabular-nums">
                                  {(v.valMap50 * 100).toFixed(2)}%
                                </TableCell>
                                <TableCell className="text-right font-mono tabular-nums">
                                  {v.cpuOnnxMs.toFixed(1)} ms
                                </TableCell>
                              </TableRow>
                            ))}
                          </TableBody>
                        </Table>
                      </CardContent>
                    </Card>
                    );
                  })()}

                {evaluation.bboxSizeSlices &&
                  evaluation.bboxSizeSlices.length > 0 && (
                    <Card className="lg:col-span-5">
                      <CardHeader>
                        <CardTitle className="text-base">
                          Recall Berdasarkan Ukuran Bounding Box
                        </CardTitle>
                        <CardDescription>
                          Error analysis holdout test menunjukkan penurunan recall pada objek retak kecil (&lt;1%).
                        </CardDescription>
                      </CardHeader>
                      <CardContent>
                        <Table>
                          <TableHeader>
                            <TableRow>
                              <TableHead>Ukuran Area</TableHead>
                              <TableHead className="text-right">Deteksi</TableHead>
                              <TableHead className="text-right">Missed</TableHead>
                              <TableHead className="text-right">Recall</TableHead>
                            </TableRow>
                          </TableHeader>
                          <TableBody>
                            {evaluation.bboxSizeSlices.map((s) => (
                              <TableRow key={s.sliceName}>
                                <TableCell className="font-mono text-xs font-medium">
                                  {s.sliceName}
                                </TableCell>
                                <TableCell className="text-right font-mono tabular-nums">
                                  {s.detected}
                                </TableCell>
                                <TableCell className="text-right font-mono tabular-nums">
                                  {s.missed}
                                </TableCell>
                                <TableCell className="text-right font-mono font-semibold tabular-nums">
                                  {(s.recall * 100).toFixed(2)}%
                                </TableCell>
                              </TableRow>
                            ))}
                          </TableBody>
                        </Table>
                      </CardContent>
                    </Card>
                  )}
              </div>
            </>
          )}
        </TabsContent>

        {/* Tab 2: Dataset & Preparation */}
        <TabsContent value="dataset" className="flex flex-col gap-6">
          <section className="grid grid-cols-1 divide-y rounded-lg border bg-card sm:grid-cols-2 sm:divide-x lg:grid-cols-4 lg:divide-y-0">
            <div className="flex flex-col gap-1 px-5 py-4">
              <span className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
                Dataset Mentah (3 Subset)
              </span>
              <span className="font-mono text-2xl font-semibold tabular-nums text-foreground">
                {VERIFIED_DATASET_FACTS.rawTotalImages.toLocaleString("id-ID")}
              </span>
              <span className="text-xs text-muted-foreground">
                India + China_MotorBike + Czech
              </span>
            </div>

            <div className="flex flex-col gap-1 px-5 py-4">
              <span className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
                Karantina Label Non-Resmi
              </span>
              <span className="font-mono text-2xl font-semibold tabular-nums text-foreground">
                {VERIFIED_DATASET_FACTS.quarantinedImages.toLocaleString(
                  "id-ID"
                )}
              </span>
              <span className="text-xs text-muted-foreground">
                Kelas non-4 resmi (D43/D44/Repair/dll)
              </span>
            </div>

            <div className="flex flex-col gap-1 px-5 py-4">
              <span className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
                Dataset Aktif YOLO
              </span>
              <span className="font-mono text-2xl font-semibold tabular-nums text-foreground">
                {VERIFIED_DATASET_FACTS.activeYoloImages.toLocaleString(
                  "id-ID"
                )}
              </span>
              <span className="text-xs text-muted-foreground">
                {VERIFIED_DATASET_FACTS.activeOfficialBoxes.toLocaleString(
                  "id-ID"
                )}{" "}
                kotak tervalidasi 100%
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
                Dari 63 (India) menjadi 1.396 kotak D10
              </span>
            </div>
          </section>

          <Card>
            <CardHeader>
              <CardTitle className="text-base">
                Distribusi Anotasi Resmi per Negara Sumber
              </CardTitle>
              <CardDescription>
                Penggabungan multi-country mengatasi kelangkaan retak melintang (D10) yang ekstrem pada subset India saja.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <ChartContainer
                config={datasetChartConfig}
                className="h-[300px] w-full"
              >
                <BarChart
                  data={countryChartData}
                  margin={{ top: 8, right: 12, left: 0, bottom: 4 }}
                >
                  <CartesianGrid vertical={false} strokeDasharray="3 3" />
                  <XAxis
                    dataKey="country"
                    tickLine={false}
                    axisLine={false}
                    fontSize={12}
                  />
                  <YAxis tickLine={false} axisLine={false} fontSize={12} />
                  <ChartTooltip
                    content={<ChartTooltipContent indicator="dot" />}
                  />
                  <ChartLegend content={<ChartLegendContent />} />
                  <Bar
                    dataKey="D00"
                    fill="var(--color-D00)"
                    radius={[4, 4, 0, 0]}
                  />
                  <Bar
                    dataKey="D10"
                    fill="var(--color-D10)"
                    radius={[4, 4, 0, 0]}
                  />
                  <Bar
                    dataKey="D20"
                    fill="var(--color-D20)"
                    radius={[4, 4, 0, 0]}
                  />
                  <Bar
                    dataKey="D40"
                    fill="var(--color-D40)"
                    radius={[4, 4, 0, 0]}
                  />
                </BarChart>
              </ChartContainer>
            </CardContent>
          </Card>

          <div className="grid gap-6 lg:grid-cols-2">
            <Card>
              <CardHeader>
                <CardTitle className="text-base">
                  Audit Subset Negara (Phase 1)
                </CardTitle>
              </CardHeader>
              <CardContent>
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Negara</TableHead>
                      <TableHead className="text-right">Mentah</TableHead>
                      <TableHead className="text-right">Official</TableHead>
                      <TableHead className="text-right">Kosong</TableHead>
                      <TableHead className="text-right">Karantina</TableHead>
                      <TableHead className="text-right">Kotak</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {VERIFIED_DATASET_FACTS.countries.map((c) => (
                      <TableRow key={c.country}>
                        <TableCell className="font-medium">
                          {c.country}
                        </TableCell>
                        <TableCell className="text-right font-mono tabular-nums">
                          {c.trainImagesRaw.toLocaleString("id-ID")}
                        </TableCell>
                        <TableCell className="text-right font-mono tabular-nums">
                          {c.officialOnly.toLocaleString("id-ID")}
                        </TableCell>
                        <TableCell className="text-right font-mono tabular-nums">
                          {c.empty.toLocaleString("id-ID")}
                        </TableCell>
                        <TableCell className="text-right font-mono tabular-nums">
                          {c.quarantined.toLocaleString("id-ID")}
                        </TableCell>
                        <TableCell className="text-right font-mono font-semibold tabular-nums">
                          {c.totalBoxes.toLocaleString("id-ID")}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle className="text-base">
                  Stratified Split Phase 2 (Seed {VERIFIED_DATASET_FACTS.randomSeed})
                </CardTitle>
              </CardHeader>
              <CardContent>
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Split</TableHead>
                      <TableHead className="text-right">Citra</TableHead>
                      <TableHead className="text-right">Positif</TableHead>
                      <TableHead className="text-right">Negatif</TableHead>
                      <TableHead className="text-right">% Neg</TableHead>
                      <TableHead className="text-right">Total Box</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {VERIFIED_DATASET_FACTS.splits.map((s) => (
                      <TableRow key={s.split}>
                        <TableCell className="font-medium">{s.split}</TableCell>
                        <TableCell className="text-right font-mono tabular-nums">
                          {s.images.toLocaleString("id-ID")}
                        </TableCell>
                        <TableCell className="text-right font-mono tabular-nums">
                          {s.officialOnly.toLocaleString("id-ID")}
                        </TableCell>
                        <TableCell className="text-right font-mono tabular-nums">
                          {s.emptyNeg.toLocaleString("id-ID")}
                        </TableCell>
                        <TableCell className="text-right font-mono tabular-nums">
                          {s.negPct.toFixed(1)}%
                        </TableCell>
                        <TableCell className="text-right font-mono font-semibold tabular-nums">
                          {s.totalBoxes.toLocaleString("id-ID")}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </CardContent>
            </Card>
          </div>
        </TabsContent>
      </Tabs>
    </div>
  );
}
