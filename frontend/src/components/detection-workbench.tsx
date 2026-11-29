"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  Camera,
  CheckCircle2,
  ImageUp,
  RefreshCw,
  ScanSearch,
  SwitchCamera,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Separator } from "@/components/ui/separator";
import { Spinner } from "@/components/ui/spinner";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ApiError } from "@/lib/api/client";
import {
  checkBackendHealth,
  detectRoadDamage,
  saveLocalSessionAnalysis,
} from "@/lib/api/nemroad";
import { DAMAGE_CLASS_LIST, SYSTEM_DISCLAIMER } from "@/lib/nemroad-constants";
import { cn } from "@/lib/utils";
import type {
  AnalysisRecord,
  BackendHealthStatus,
  InputSourceType,
} from "@/types/nemroad";

const MAX_FILE_SIZE_MB = 10;
const ACCEPTED_MIME_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);

interface StagedImage {
  file: File;
  previewUrl: string;
  width: number;
  height: number;
  source: InputSourceType;
}

function readImageDimensions(
  url: string
): Promise<{ width: number; height: number }> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () =>
      resolve({ width: img.naturalWidth, height: img.naturalHeight });
    img.onerror = () => reject(new Error("Gagal membaca dimensi gambar."));
    img.src = url;
  });
}

function fileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error("Gagal membaca file gambar."));
    reader.readAsDataURL(file);
  });
}

export function DetectionWorkbench() {
  const router = useRouter();
  const [activeTab, setActiveTab] = React.useState<"upload" | "camera">("upload");
  const [staged, setStaged] = React.useState<StagedImage | null>(null);
  const [isDragging, setIsDragging] = React.useState(false);
  const [isAnalyzing, setIsAnalyzing] = React.useState(false);
  const [apiError, setApiError] = React.useState<string | null>(null);
  const [backendOfflinePrompt, setBackendOfflinePrompt] = React.useState(false);
  const [health, setHealth] = React.useState<BackendHealthStatus | null>(null);

  // Camera state
  const videoRef = React.useRef<HTMLVideoElement | null>(null);
  const streamRef = React.useRef<MediaStream | null>(null);
  const [cameraActive, setCameraActive] = React.useState(false);
  const [cameraError, setCameraError] = React.useState<string | null>(null);
  const [facingMode, setFacingMode] = React.useState<"environment" | "user">(
    "environment"
  );

  const fileInputRef = React.useRef<HTMLInputElement | null>(null);
  const requestAbortRef = React.useRef<AbortController | null>(null);

  React.useEffect(() => {
    const controller = new AbortController();
    checkBackendHealth(controller.signal).then(setHealth).catch(() => {});
    return () => {
      controller.abort();
      requestAbortRef.current?.abort();
    };
  }, []);

  const releaseCameraTracks = React.useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
  }, []);

  const stopCamera = React.useCallback(() => {
    releaseCameraTracks();
    setCameraActive(false);
  }, [releaseCameraTracks]);

  React.useEffect(() => {
    return () => releaseCameraTracks();
  }, [releaseCameraTracks]);

  const startCamera = React.useCallback(
    async (mode: "environment" | "user" = facingMode) => {
      setCameraError(null);
      if (
        typeof navigator === "undefined" ||
        !navigator.mediaDevices?.getUserMedia
      ) {
        setCameraError(
          "Browser atau konteks halaman saat ini tidak mendukung akses kamera. Gunakan HTTPS atau localhost, atau beralih ke tab Unggah Foto."
        );
        return;
      }

      stopCamera();
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: mode }, width: { ideal: 1280 } },
          audio: false,
        });
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play();
        }
        setCameraActive(true);
      } catch (err) {
        const msg =
          err instanceof Error && err.name === "NotAllowedError"
            ? "Izin kamera ditolak. Aktifkan izin kamera pada browser Anda atau gunakan mode Unggah Foto."
            : "Kamera perangkat tidak ditemukan atau sedang dipakai aplikasi lain.";
        setCameraError(msg);
      }
    },
    [facingMode, stopCamera]
  );

  const stageFile = async (file: File, source: InputSourceType) => {
    setApiError(null);
    setBackendOfflinePrompt(false);

    if (!ACCEPTED_MIME_TYPES.has(file.type)) {
      toast.error("Format file harus JPG, PNG, atau WebP.");
      return;
    }
    if (file.size > MAX_FILE_SIZE_MB * 1024 * 1024) {
      toast.error(`Ukuran file melebihi batas ${MAX_FILE_SIZE_MB} MB.`);
      return;
    }

    try {
      const dataUrl = await fileToDataUrl(file);
      const dims = await readImageDimensions(dataUrl);
      setStaged({
        file,
        previewUrl: dataUrl,
        width: dims.width,
        height: dims.height,
        source,
      });
    } catch {
      toast.error("File gambar tidak dapat dibaca atau rusak.");
    }
  };

  const handleCaptureFrame = async () => {
    const video = videoRef.current;
    if (!video || !cameraActive) return;

    const canvas = document.createElement("canvas");
    canvas.width = video.videoWidth || 1280;
    canvas.height = video.videoHeight || 720;
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      toast.error("Gagal memproses frame kamera.");
      return;
    }
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);

    canvas.toBlob(
      async (blob) => {
        if (!blob) {
          toast.error("Gagal mengambil gambar dari kamera.");
          return;
        }
        const timestamp = new Date().toISOString().replace(/[:.]/g, "-");
        const capturedFile = new File(
          [blob],
          `nemroad-capture-${timestamp}.jpg`,
          { type: "image/jpeg" }
        );
        await stageFile(capturedFile, "camera");
        stopCamera();
        toast.success("Foto kamera berhasil diambil.");
      },
      "image/jpeg",
      0.92
    );
  };

  const handleRunAnalysis = async () => {
    if (!staged) return;
    requestAbortRef.current?.abort();
    const controller = new AbortController();
    requestAbortRef.current = controller;

    setIsAnalyzing(true);
    setApiError(null);
    setBackendOfflinePrompt(false);

    try {
      const result = await detectRoadDamage(
        staged.file,
        staged.source,
        controller.signal
      );
      saveLocalSessionAnalysis(result);
      toast.success("Analisis kerusakan jalan selesai.");
      router.push(`/results/${encodeURIComponent(result.id)}`);
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") return;
      if (err instanceof ApiError && err.status === 0) {
        setBackendOfflinePrompt(true);
        setApiError(
          "Backend FastAPI (Phase 6) belum aktif di server lokal, sehingga inferensi YOLO belum dapat dijalankan."
        );
      } else {
        setApiError(
          err instanceof Error
            ? err.message
            : "Terjadi kesalahan saat menganalisis gambar."
        );
      }
    } finally {
      setIsAnalyzing(false);
    }
  };

  const handleOpenUiInspectionPreview = () => {
    if (!staged) return;
    const previewId = `preview-${Date.now()}`;
    const previewRecord: AnalysisRecord = {
      id: previewId,
      createdAt: new Date().toISOString(),
      source: staged.source,
      filename: staged.file.name,
      imageWidth: staged.width,
      imageHeight: staged.height,
      imageUrl: staged.previewUrl,
      inferenceMs: null,
      confThresholdUsed: 0.25,
      detections: [],
      classCounts: { D00: 0, D10: 0, D20: 0, D40: 0 },
      totalDamageAreaPercent: 0,
      meanConfidence: null,
      cluster: {
        status: "no_damage",
        clusterId: null,
        clusterLabel: "Menunggu Inferensi Backend AI",
        pcaCoords: null,
      },
      origin: "local_preview_no_backend",
    };
    saveLocalSessionAnalysis(previewRecord);
    toast("Membuka halaman inspeksi dalam Mode Preview UI (tanpa prediksi palsu).");
    router.push(`/results/${encodeURIComponent(previewId)}`);
  };

  return (
    <div className="flex flex-col gap-6">
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Left Dominant Inspection Input Canvas (7 cols) */}
        <Card className="lg:col-span-7">
          <CardHeader>
            <CardTitle>Input Gambar Jalan</CardTitle>
            <CardDescription>
              Pilih unggah foto dari perangkat atau ambil foto langsung menggunakan kamera. Video tidak didukung pada cakupan saat ini.
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-4">
            <Tabs
              value={activeTab}
              onValueChange={(v) => {
                const next = v as "upload" | "camera";
                if (next !== "camera") {
                  stopCamera();
                }
                setActiveTab(next);
              }}
            >
              <TabsList className="w-full sm:w-auto">
                <TabsTrigger value="upload">
                  <ImageUp />
                  Unggah Foto
                </TabsTrigger>
                <TabsTrigger value="camera">
                  <Camera />
                  Kamera Perangkat
                </TabsTrigger>
              </TabsList>

              <TabsContent value="upload" className="mt-4">
                {staged && staged.source === "upload" ? (
                  <div className="relative overflow-hidden rounded-lg border bg-neutral-950">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={staged.previewUrl}
                      alt="Preview unggahan jalan"
                      className="mx-auto max-h-[420px] w-full object-contain"
                    />
                    <div className="flex items-center justify-between border-t bg-card px-3 py-2">
                      <span className="truncate font-mono text-xs text-muted-foreground">
                        {staged.file.name}
                      </span>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => setStaged(null)}
                      >
                        <Trash2 data-icon="inline-start" />
                        Ganti Foto
                      </Button>
                    </div>
                  </div>
                ) : (
                  <div
                    role="button"
                    tabIndex={0}
                    onClick={() => fileInputRef.current?.click()}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        fileInputRef.current?.click();
                      }
                    }}
                    onDragOver={(e) => {
                      e.preventDefault();
                      setIsDragging(true);
                    }}
                    onDragLeave={() => setIsDragging(false)}
                    onDrop={async (e) => {
                      e.preventDefault();
                      setIsDragging(false);
                      const f = e.dataTransfer.files?.[0];
                      if (f) await stageFile(f, "upload");
                    }}
                    className={cn(
                      "flex min-h-[320px] cursor-pointer flex-col items-center justify-center gap-3 rounded-lg border-2 border-dashed p-8 text-center transition-colors",
                      isDragging
                        ? "border-amber-600 bg-accent/40"
                        : "border-input bg-muted/30 hover:border-foreground/40"
                    )}
                  >
                    <div className="flex size-12 items-center justify-center rounded-lg border bg-card">
                      <ImageUp className="size-6 text-foreground" />
                    </div>
                    <div className="flex flex-col gap-1">
                      <p className="text-sm font-semibold text-foreground">
                        Tarik & lepas foto permukaan jalan di sini
                      </p>
                      <p className="text-xs text-muted-foreground">
                        atau klik untuk memilih file JPG, PNG, atau WebP (maks. {MAX_FILE_SIZE_MB} MB)
                      </p>
                    </div>
                    <Button type="button" variant="outline" size="sm">
                      Pilih File Gambar
                    </Button>
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      className="hidden"
                      onChange={async (e) => {
                        const f = e.target.files?.[0];
                        if (f) await stageFile(f, "upload");
                        e.target.value = "";
                      }}
                    />
                  </div>
                )}
              </TabsContent>

              <TabsContent value="camera" className="mt-4">
                {staged && staged.source === "camera" ? (
                  <div className="relative overflow-hidden rounded-lg border bg-neutral-950">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={staged.previewUrl}
                      alt="Hasil tangkapan kamera"
                      className="mx-auto max-h-[420px] w-full object-contain"
                    />
                    <div className="flex items-center justify-between border-t bg-card px-3 py-2">
                      <span className="font-mono text-xs text-muted-foreground">
                        Capture Kamera ({staged.width} × {staged.height})
                      </span>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => {
                          setStaged(null);
                          startCamera(facingMode);
                        }}
                      >
                        <RefreshCw data-icon="inline-start" />
                        Foto Ulang
                      </Button>
                    </div>
                  </div>
                ) : (
                  <div className="flex flex-col gap-3">
                    <div className="relative flex min-h-[320px] items-center justify-center overflow-hidden rounded-lg border bg-neutral-950">
                      <video
                        ref={videoRef}
                        playsInline
                        muted
                        className={cn(
                          "max-h-[400px] w-full object-contain",
                          cameraActive ? "block" : "hidden"
                        )}
                      />
                      {!cameraActive && (
                        <div className="flex max-w-sm flex-col items-center gap-3 p-6 text-center text-white/90">
                          <Camera className="size-8 text-amber-400" />
                          <p className="text-sm font-medium">
                            Kamera belum diaktifkan
                          </p>
                          <p className="text-xs text-white/70">
                            Aktifkan kamera perangkat untuk mengambil foto langsung kondisi jalan.
                          </p>
                          <Button
                            type="button"
                            onClick={() => startCamera(facingMode)}
                          >
                            <Camera data-icon="inline-start" />
                            Aktifkan Kamera
                          </Button>
                        </div>
                      )}
                    </div>

                    {cameraError && (
                      <Alert variant="destructive">
                        <AlertCircle className="size-4" />
                        <AlertTitle>Akses Kamera Gagal</AlertTitle>
                        <AlertDescription>{cameraError}</AlertDescription>
                      </Alert>
                    )}

                    {cameraActive && (
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => {
                            const next =
                              facingMode === "environment"
                                ? "user"
                                : "environment";
                            setFacingMode(next);
                            startCamera(next);
                          }}
                        >
                          <SwitchCamera data-icon="inline-start" />
                          Ganti Kamera ({facingMode === "environment" ? "Belakang" : "Depan"})
                        </Button>
                        <div className="flex items-center gap-2">
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={stopCamera}
                          >
                            Matikan
                          </Button>
                          <Button type="button" onClick={handleCaptureFrame}>
                            <Camera data-icon="inline-start" />
                            Ambil Foto
                          </Button>
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </TabsContent>
            </Tabs>
          </CardContent>
        </Card>

        {/* Right Inspection Spec & Execution Panel (5 cols) */}
        <Card className="flex flex-col justify-between lg:col-span-5">
          <CardHeader>
            <div className="flex items-center justify-between gap-2">
              <CardTitle>Parameter Inspeksi</CardTitle>
              <Badge variant={health?.connected ? "secondary" : "outline"}>
                {health?.connected ? "FastAPI Online" : "Menunggu Backend"}
              </Badge>
            </div>
            <CardDescription>
              Kedua jalur input (upload dan kamera) diproses oleh pipeline YOLO + K-Means yang sama.
            </CardDescription>
          </CardHeader>

          <CardContent className="flex flex-col gap-4">
            {/* Staged Image Metadata */}
            <div className="flex flex-col gap-2 rounded-lg border bg-muted/35 p-3">
              <div className="flex items-center justify-between text-xs">
                <span className="text-muted-foreground">Status Input</span>
                {staged ? (
                  <span className="inline-flex items-center gap-1 font-medium text-foreground">
                    <CheckCircle2 className="size-3.5 text-teal-600" />
                    Siap dianalisis
                  </span>
                ) : (
                  <span className="text-muted-foreground">Belum ada foto</span>
                )}
              </div>
              <Separator />
              <div className="grid grid-cols-2 gap-2 text-xs">
                <div>
                  <span className="text-muted-foreground">Sumber</span>
                  <p className="font-mono font-medium">
                    {staged ? (staged.source === "camera" ? "Kamera" : "Upload") : "—"}
                  </p>
                </div>
                <div>
                  <span className="text-muted-foreground">Resolusi</span>
                  <p className="font-mono font-medium tabular-nums">
                    {staged ? `${staged.width} × ${staged.height} px` : "—"}
                  </p>
                </div>
                <div>
                  <span className="text-muted-foreground">Ukuran File</span>
                  <p className="font-mono font-medium tabular-nums">
                    {staged
                      ? `${(staged.file.size / 1024).toFixed(1)} KB`
                      : "—"}
                  </p>
                </div>
                <div>
                  <span className="text-muted-foreground">Target Kelas</span>
                  <p className="font-mono font-medium">4 Kelas Resmi</p>
                </div>
              </div>
            </div>

            {/* Target Classes Reference */}
            <div className="flex flex-col gap-2">
              <span className="text-xs font-medium text-muted-foreground">
                Kategori yang Dideteksi
              </span>
              <div className="grid grid-cols-2 gap-2">
                {DAMAGE_CLASS_LIST.map((cls) => (
                  <div
                    key={cls.code}
                    className="flex items-center gap-2 rounded-md border px-2.5 py-2 text-xs"
                  >
                    <span
                      className="size-2.5 shrink-0 rounded-full"
                      style={{ backgroundColor: cls.colorHex }}
                    />
                    <div className="min-w-0">
                      <p className="font-mono font-semibold">{cls.code}</p>
                      <p className="truncate text-[11px] text-muted-foreground">
                        {cls.shortLabel}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {apiError && (
              <Alert>
                <AlertCircle className="size-4" />
                <AlertTitle>Koneksi AI Engine Belum Tersedia</AlertTitle>
                <AlertDescription className="flex flex-col gap-2">
                  <span>{apiError}</span>
                  {backendOfflinePrompt && staged && (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={handleOpenUiInspectionPreview}
                    >
                      Buka Halaman Hasil (Mode Preview UI)
                    </Button>
                  )}
                </AlertDescription>
              </Alert>
            )}
          </CardContent>

          <CardFooter className="flex flex-col items-stretch gap-3 border-t pt-4">
            <Button
              type="button"
              size="lg"
              disabled={!staged || isAnalyzing}
              onClick={handleRunAnalysis}
            >
              {isAnalyzing ? (
                <>
                  <Spinner data-icon="inline-start" />
                  Menjalankan Deteksi...
                </>
              ) : (
                <>
                  <ScanSearch data-icon="inline-start" />
                  Analisis Kerusakan Jalan
                </>
              )}
            </Button>
            <p className="text-[11px] leading-relaxed text-muted-foreground">
              {SYSTEM_DISCLAIMER}
            </p>
          </CardFooter>
        </Card>
      </div>
    </div>
  );
}
