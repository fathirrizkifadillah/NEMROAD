"use client";

import * as React from "react";
import {
  BarChart3,
  Clock,
  Database,
  FileCheck2,
  FlaskConical,
  Grid2x2,
} from "lucide-react";
import { Bar, BarChart, CartesianGrid, XAxis, YAxis } from "recharts";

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
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div className="flex flex-col gap-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-2xl font-bold tracking-tight">
              Analytics & Audit Dataset
            </h1>
            <Badge variant={isReady ? "default" : "secondary"}>
              {isReady
                ? "Metrik Evaluasi Terhubung"
                : "Menunggu Artefak Colab / FastAPI"}
            </Badge>
          </div>
          <p className="max-w-3xl text-sm text-muted-foreground">
            Transparansi performa deteksi objek YOLO11 serta audit lengkap dataset multi-country RDD2022 yang dipakai pada Phase 1–5.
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
              {/* Live Evaluation Metrics when FastAPI + Colab artifacts are ready */}
              <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
                <Card>
                  <CardHeader className="pb-2">
                    <CardDescription>mAP@50</CardDescription>
                    <CardTitle className="font-mono text-2xl tabular-nums">
                      {(evaluation.overall.mAP50 * 100).toFixed(2)}%
                    </CardTitle>
                  </CardHeader>
                  <CardContent className="text-xs text-muted-foreground">
                    {evaluation.modelName} @ {evaluation.imgsz}px
                  </CardContent>
                </Card>
                <Card>
                  <CardHeader className="pb-2">
                    <CardDescription>mAP@50-95</CardDescription>
                    <CardTitle className="font-mono text-2xl tabular-nums">
                      {(evaluation.overall.mAP50_95 * 100).toFixed(2)}%
                    </CardTitle>
                  </CardHeader>
                  <CardContent className="text-xs text-muted-foreground">
                    IoU 0.50–0.95
                  </CardContent>
                </Card>
                <Card>
                  <CardHeader className="pb-2">
                    <CardDescription>Precision</CardDescription>
                    <CardTitle className="font-mono text-2xl tabular-nums">
                      {(evaluation.overall.precision * 100).toFixed(2)}%
                    </CardTitle>
                  </CardHeader>
                  <CardContent className="text-xs text-muted-foreground">
                    Conf threshold{" "}
                    {evaluation.lockedConfThreshold !== null
                      ? evaluation.lockedConfThreshold.toFixed(2)
                      : "default"}
                  </CardContent>
                </Card>
                <Card>
                  <CardHeader className="pb-2">
                    <CardDescription>Recall</CardDescription>
                    <CardTitle className="font-mono text-2xl tabular-nums">
                      {(evaluation.overall.recall * 100).toFixed(2)}%
                    </CardTitle>
                  </CardHeader>
                  <CardContent className="text-xs text-muted-foreground">
                    Holdout test evaluation
                  </CardContent>
                </Card>
                <Card>
                  <CardHeader className="pb-2">
                    <CardDescription>F1-Score</CardDescription>
                    <CardTitle className="font-mono text-2xl tabular-nums">
                      {(evaluation.overall.f1Score * 100).toFixed(2)}%
                    </CardTitle>
                  </CardHeader>
                  <CardContent className="text-xs text-muted-foreground">
                    Keseimbangan P & R
                  </CardContent>
                </Card>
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
            </>
          )}
        </TabsContent>

        {/* Tab 2: Dataset & Preparation */}
        <TabsContent value="dataset" className="flex flex-col gap-6">
          <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Card>
              <CardHeader className="pb-2">
                <CardDescription>Dataset Mentah (3 Subset)</CardDescription>
                <CardTitle className="font-mono text-2xl tabular-nums">
                  {VERIFIED_DATASET_FACTS.rawTotalImages.toLocaleString("id-ID")}
                </CardTitle>
              </CardHeader>
              <CardContent className="text-xs text-muted-foreground">
                India + China_MotorBike + Czech
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="pb-2">
                <CardDescription>Karantina Label Non-Resmi</CardDescription>
                <CardTitle className="font-mono text-2xl tabular-nums">
                  {VERIFIED_DATASET_FACTS.quarantinedImages.toLocaleString(
                    "id-ID"
                  )}
                </CardTitle>
              </CardHeader>
              <CardContent className="text-xs text-muted-foreground">
                Mengandung kelas non-4 resmi (D43/D44/Repair/dll)
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="pb-2">
                <CardDescription>Dataset Aktif YOLO</CardDescription>
                <CardTitle className="font-mono text-2xl tabular-nums">
                  {VERIFIED_DATASET_FACTS.activeYoloImages.toLocaleString(
                    "id-ID"
                  )}
                </CardTitle>
              </CardHeader>
              <CardContent className="text-xs text-muted-foreground">
                {VERIFIED_DATASET_FACTS.activeOfficialBoxes.toLocaleString(
                  "id-ID"
                )}{" "}
                kotak tervalidasi 100%
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="pb-2">
                <CardDescription>Penguatan Kelas D10</CardDescription>
                <CardTitle className="font-mono text-2xl tabular-nums">
                  {VERIFIED_DATASET_FACTS.d10Multiplier}×
                </CardTitle>
              </CardHeader>
              <CardContent className="text-xs text-muted-foreground">
                Dari 63 (India) menjadi 1.396 kotak D10
              </CardContent>
            </Card>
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
