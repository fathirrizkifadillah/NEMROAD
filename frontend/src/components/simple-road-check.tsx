"use client";

import * as React from "react";
import Link from "next/link";
import {
  AlertCircle,
  ArrowUpRight,
  Camera,
  CheckCircle2,
  Download,
  Eye,
  EyeOff,
  ImageUp,
  Info,
  RefreshCw,
  ScanSearch,
  SlidersHorizontal,
  SwitchCamera,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";

import { RoadMarkLogo } from "@/components/app-shell";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { Switch } from "@/components/ui/switch";
import { ApiError } from "@/lib/api/client";
import {
  checkBackendHealth,
  detectRoadDamage,
  saveLocalSessionAnalysis,
} from "@/lib/api/nemroad";
import {
  DAMAGE_CLASSES,
  DAMAGE_CLASS_LIST,
  SYSTEM_DISCLAIMER,
} from "@/lib/nemroad-constants";
import { cn } from "@/lib/utils";
import type {
  AnalysisRecord,
  BackendHealthStatus,
  InputSourceType,
} from "@/types/nemroad";

const MAX_FILE_SIZE_MB = 10;
const ACCEPTED_MIME_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);

const SAMPLE_PRESETS = [
  {
    id: "lubang",
    title: "Lubang Jalan",
    url: "/samples/lubang-jalan.jpg",
    filename: "contoh-lubang-jalan.jpg",
  },
  {
    id: "retak",
    title: "Retak Melintang",
    url: "/samples/retak-melintang.jpg",
    filename: "contoh-retak-melintang.jpg",
  },
  {
    id: "mulus",
    title: "Jalan Mulus",
    url: "/samples/jalan-mulus.jpg",
    filename: "contoh-jalan-mulus.jpg",
  },
] as const;

const SENSITIVITY_OPTIONS = [
  { label: "Sensitif", value: 0.15, hint: "Tanda awal kerusakan" },
  { label: "Standar", value: 0.25, hint: "Keseimbangan utama" },
  { label: "Ketat", value: 0.4, hint: "Temuan keyakinan tinggi" },
] as const;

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
    img.onerror = () => reject(new Error("Gambar gagal dimuat."));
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

export function SimpleRoadCheck() {
  const [inputMode, setInputMode] = React.useState<"upload" | "camera">(
    "upload"
  );
  const [staged, setStaged] = React.useState<StagedImage | null>(null);
  const [result, setResult] = React.useState<AnalysisRecord | null>(null);
  const [isDragging, setIsDragging] = React.useState(false);
  const [isAnalyzing, setIsAnalyzing] = React.useState(false);
  const [loadingSample, setLoadingSample] = React.useState<string | null>(null);
  const [sensitivity, setSensitivity] = React.useState<number>(0.25);
  const [showMarkers, setShowMarkers] = React.useState(true);
  const [apiError, setApiError] = React.useState<string | null>(null);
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
    const check = () => {
      checkBackendHealth(controller.signal).then(setHealth).catch(() => {});
    };
    check();
    const onFocus = () => check();
    window.addEventListener("focus", onFocus);
    const interval = window.setInterval(check, 12000);
    return () => {
      controller.abort();
      requestAbortRef.current?.abort();
      window.removeEventListener("focus", onFocus);
      window.clearInterval(interval);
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
          "Kamera tidak didukung pada konteks browser ini. Silakan unggah foto dari perangkat."
        );
        return;
      }

      releaseCameraTracks();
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
            ? "Izin kamera ditolak. Aktifkan izin kamera pada browser Anda atau unggah foto."
            : "Kamera tidak ditemukan atau sedang digunakan aplikasi lain.";
        setCameraError(msg);
      }
    },
    [facingMode, releaseCameraTracks]
  );

  const stageFile = async (
    file: File,
    source: InputSourceType
  ): Promise<StagedImage | null> => {
    setApiError(null);
    setResult(null);

    if (!ACCEPTED_MIME_TYPES.has(file.type)) {
      toast.error("Gunakan foto JPG, PNG, atau WebP.");
      return null;
    }
    if (file.size > MAX_FILE_SIZE_MB * 1024 * 1024) {
      toast.error(`Ukuran foto maksimal ${MAX_FILE_SIZE_MB} MB.`);
      return null;
    }

    try {
      const dataUrl = await fileToDataUrl(file);
      const dims = await readImageDimensions(dataUrl);
      const next: StagedImage = {
        file,
        previewUrl: dataUrl,
        width: dims.width,
        height: dims.height,
        source,
      };
      setStaged(next);
      return next;
    } catch {
      toast.error("File foto gagal dibaca.");
      return null;
    }
  };

  const runDetection = async (
    target: StagedImage,
    confValue: number
  ): Promise<void> => {
    requestAbortRef.current?.abort();
    const controller = new AbortController();
    requestAbortRef.current = controller;

    setIsAnalyzing(true);
    setApiError(null);

    try {
      const data = await detectRoadDamage(
        target.file,
        target.source,
        controller.signal,
        confValue
      );
      saveLocalSessionAnalysis(data);
      setResult(data);
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") return;
      if (err instanceof ApiError && err.status === 0) {
        setApiError(
          "Layanan AI belum aktif di komputer/server ini. Jalankan backend FastAPI terlebih dahulu, atau lihat metrik pada Mode Lanjutan."
        );
      } else {
        setApiError(
          err instanceof Error
            ? err.message
            : "Terjadi kendala saat memeriksa gambar."
        );
      }
    } finally {
      setIsAnalyzing(false);
    }
  };

  const handleLoadSample = async (preset: (typeof SAMPLE_PRESETS)[number]) => {
    setLoadingSample(preset.id);
    try {
      const res = await fetch(preset.url);
      if (!res.ok) throw new Error("Gagal mengambil foto contoh");
      const blob = await res.blob();
      const file = new File([blob], preset.filename, { type: "image/jpeg" });
      stopCamera();
      setInputMode("upload");
      const next = await stageFile(file, "upload");
      if (next && health?.connected) {
        await runDetection(next, sensitivity);
      }
    } catch {
      toast.error("Foto contoh gagal dimuat.");
    } finally {
      setLoadingSample(null);
    }
  };

  const handleCaptureFrame = async () => {
    const video = videoRef.current;
    if (!video || !cameraActive) return;

    const canvas = document.createElement("canvas");
    canvas.width = video.videoWidth || 1280;
    canvas.height = video.videoHeight || 720;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    canvas.toBlob(
      async (blob) => {
        if (!blob) return;
        const ts = new Date().toISOString().replace(/[:.]/g, "-");
        const captured = new File([blob], `foto-jalan-${ts}.jpg`, {
          type: "image/jpeg",
        });
        await stageFile(captured, "camera");
        stopCamera();
        setInputMode("upload");
        toast.success("Foto kamera siap diperiksa.");
      },
      "image/jpeg",
      0.92
    );
  };

  const handleDownloadAnnotated = async () => {
    if (!result) return;
    try {
      const srcUrl = staged?.previewUrl || result.imageUrl;
      const img = new Image();
      img.crossOrigin = "anonymous";
      await new Promise<void>((resolve, reject) => {
        img.onload = () => resolve();
        img.onerror = () => reject(new Error("Gagal memuat foto"));
        img.src = srcUrl;
      });

      const canvas = document.createElement("canvas");
      canvas.width = img.naturalWidth || result.imageWidth;
      canvas.height = img.naturalHeight || result.imageHeight;
      const ctx = canvas.getContext("2d");
      if (!ctx) return;
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

      if (showMarkers) {
        const strokeW = Math.max(2.5, canvas.width / 240);
        ctx.font = `600 ${Math.max(13, Math.round(canvas.width / 46))}px sans-serif`;
        result.detections.forEach((box) => {
          const meta = DAMAGE_CLASSES[box.classCode];
          const w = box.bbox.x2 - box.bbox.x1;
          const h = box.bbox.y2 - box.bbox.y1;
          ctx.strokeStyle = meta.colorHex;
          ctx.lineWidth = strokeW;
          ctx.strokeRect(box.bbox.x1, box.bbox.y1, w, h);

          const textW = ctx.measureText(meta.shortLabel).width + 14;
          const tagH = Math.max(22, Math.round(canvas.width / 32));
          const tagY = box.bbox.y1 > tagH + 4 ? box.bbox.y1 - tagH : box.bbox.y1;
          ctx.fillStyle = meta.colorHex;
          ctx.fillRect(box.bbox.x1, tagY, textW, tagH);
          ctx.fillStyle = "#FFFFFF";
          ctx.fillText(meta.shortLabel, box.bbox.x1 + 7, tagY + tagH * 0.72);
        });
      }

      const link = document.createElement("a");
      link.download = `nemroad-${result.filename.replace(/\.[^.]+$/, "")}.png`;
      link.href = canvas.toDataURL("image/png");
      link.click();
      toast.success("Foto hasil pemeriksaan berhasil diunduh.");
    } catch {
      toast.error("Tidak dapat mengekspor foto hasil.");
    }
  };

  const displayImageUrl = staged?.previewUrl || result?.imageUrl || "";
  const safeW = result?.imageWidth || staged?.width || 720;
  const safeH = result?.imageHeight || staged?.height || 480;

  return (
    <div className="flex min-h-dvh flex-col bg-background">
      {/* Crisp Architectural Header */}
      <header className="sticky top-0 z-20 border-b bg-card/95 backdrop-blur-sm">
        <div className="mx-auto flex h-14 max-w-7xl items-center justify-between gap-4 px-4 sm:px-6">
          <Link href="/" className="flex items-center gap-2.5">
            <RoadMarkLogo />
            <span className="font-heading text-base font-bold tracking-tight text-foreground">
              NEMROAD
            </span>
          </Link>

          <div className="flex items-center gap-4">
            <div className="hidden items-center gap-2 text-xs text-muted-foreground sm:flex">
              <span
                className={cn(
                  "size-2 rounded-full",
                  health?.connected ? "bg-teal-600" : "bg-amber-600"
                )}
              />
              <span>
                {health?.connected ? "Mesin AI aktif" : "Server AI offline"}
              </span>
            </div>

            <Button
              variant="outline"
              size="sm"
              className="transition-transform duration-150 ease-out active:scale-[0.98]"
              render={<Link href="/advance" />}
              nativeButton={false}
            >
              <SlidersHorizontal className="size-3.5" />
              Mode Lanjutan
            </Button>
          </div>
        </div>
      </header>

      {/* Main Split Inspection Workbench */}
      <main className="mx-auto w-full max-w-7xl flex-1 px-4 sm:px-6">
        <div className="grid grid-cols-1 lg:grid-cols-12">
          {/* Left Rail: Focused Photo & Sensitivity Controls */}
          <aside className="flex min-w-0 flex-col gap-6 py-6 lg:col-span-5 lg:border-r lg:pr-8 lg:py-8">
            <div className="flex flex-col gap-2">
              <h1 className="text-balance font-heading text-2xl font-bold tracking-tight text-foreground sm:text-3xl">
                Periksa lubang dan retakan jalan dari foto
              </h1>
              <p className="max-w-[52ch] text-pretty text-sm leading-relaxed text-muted-foreground">
                Unggah foto permukaan jalan atau potret lewat kamera untuk menandai kerusakan secara otomatis tanpa pengaturan teknis rumit.
              </p>
            </div>

            {/* Mode Switcher (Upload / Camera) */}
            <div className="flex flex-col gap-3">
              <div className="inline-grid w-full grid-cols-2 rounded-md border bg-muted/60 p-1">
                <button
                  type="button"
                  onClick={() => {
                    stopCamera();
                    setInputMode("upload");
                  }}
                  className={cn(
                    "flex items-center justify-center gap-2 rounded-sm px-3 py-1.5 text-xs font-medium transition-colors duration-150",
                    inputMode === "upload"
                      ? "bg-card text-foreground shadow-xs"
                      : "text-muted-foreground hover:text-foreground"
                  )}
                >
                  <ImageUp className="size-3.5" />
                  Unggah Foto
                </button>
                <button
                  type="button"
                  onClick={() => setInputMode("camera")}
                  className={cn(
                    "flex items-center justify-center gap-2 rounded-sm px-3 py-1.5 text-xs font-medium transition-colors duration-150",
                    inputMode === "camera"
                      ? "bg-card text-foreground shadow-xs"
                      : "text-muted-foreground hover:text-foreground"
                  )}
                >
                  <Camera className="size-3.5" />
                  Kamera Perangkat
                </button>
              </div>

              {inputMode === "upload" ? (
                staged ? (
                  <div className="flex items-center justify-between gap-3 rounded-lg border bg-card p-3">
                    <div className="flex min-w-0 items-center gap-3">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={staged.previewUrl}
                        alt={staged.file.name}
                        className="size-12 shrink-0 rounded-md border object-cover"
                      />
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium text-foreground">
                          {staged.file.name}
                        </p>
                        <p className="font-mono text-xs text-muted-foreground tabular-nums">
                          {staged.width}×{staged.height} px ·{" "}
                          {(staged.file.size / 1024).toFixed(0)} KB
                        </p>
                      </div>
                    </div>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      aria-label="Hapus foto pilihan"
                      onClick={() => {
                        setStaged(null);
                        setResult(null);
                        setApiError(null);
                      }}
                    >
                      <Trash2 className="size-4 text-muted-foreground" />
                    </Button>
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
                      "flex min-h-[144px] cursor-pointer flex-col items-center justify-center gap-2 rounded-lg border border-dashed p-5 text-center transition-colors duration-150",
                      isDragging
                        ? "border-amber-600 bg-accent/50"
                        : "border-input bg-card hover:border-foreground/40"
                    )}
                  >
                    <ImageUp className="size-6 text-muted-foreground" />
                    <p className="text-sm font-medium text-foreground">
                      Pilih atau seret foto jalan ke sini
                    </p>
                    <p className="text-xs text-muted-foreground">
                      JPG, PNG, WebP · maks. {MAX_FILE_SIZE_MB} MB
                    </p>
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
                )
              ) : (
                <div className="flex flex-col gap-3 rounded-lg border bg-card p-3">
                  <div className="relative overflow-hidden rounded-md bg-neutral-950">
                    <video
                      ref={videoRef}
                      playsInline
                      muted
                      className={cn(
                        "aspect-video w-full object-cover",
                        !cameraActive && "hidden"
                      )}
                    />
                    {!cameraActive && (
                      <div className="flex aspect-video flex-col items-center justify-center gap-2.5 p-4 text-center text-neutral-300">
                        <Camera className="size-7 text-neutral-400" />
                        <p className="text-xs">
                          Arahkan kamera ke jalan lalu potret.
                        </p>
                        <Button
                          type="button"
                          size="sm"
                          onClick={() => startCamera(facingMode)}
                        >
                          Aktifkan Kamera
                        </Button>
                      </div>
                    )}
                  </div>
                  {cameraError && (
                    <p className="text-xs text-destructive">{cameraError}</p>
                  )}
                  {cameraActive && (
                    <div className="flex items-center justify-between gap-2">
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
                        <SwitchCamera className="size-3.5" />
                        Putar
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        onClick={handleCaptureFrame}
                      >
                        <Camera className="size-3.5" />
                        Ambil Foto
                      </Button>
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Photographic 1-Click Sample Strip */}
            <div className="flex flex-col gap-2.5 border-t pt-5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-foreground">
                  Coba langsung foto sampel
                </span>
                <span className="text-[11px] text-muted-foreground">
                  1-klik deteksi
                </span>
              </div>
              <div className="grid grid-cols-3 gap-2.5">
                {SAMPLE_PRESETS.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    disabled={loadingSample !== null || isAnalyzing}
                    onClick={() => handleLoadSample(preset)}
                    className="group flex flex-col overflow-hidden rounded-md border bg-card text-left transition-transform duration-150 ease-out hover:border-foreground/40 active:scale-[0.98]"
                  >
                    <div className="relative aspect-[16/10] w-full overflow-hidden bg-muted">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={preset.url}
                        alt={preset.title}
                        className="size-full object-cover"
                      />
                      {loadingSample === preset.id && (
                        <div className="absolute inset-0 flex items-center justify-center bg-black/40">
                          <Spinner className="size-4 text-white" />
                        </div>
                      )}
                    </div>
                    <span className="truncate px-2 py-1.5 text-[11px] font-medium text-foreground">
                      {preset.title}
                    </span>
                  </button>
                ))}
              </div>
            </div>

            {/* Sensitivity Segment & Main Action */}
            <div className="flex flex-col gap-3 border-t pt-5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-foreground">
                  Tingkat kepekaan
                </span>
                <span className="text-muted-foreground">
                  {
                    SENSITIVITY_OPTIONS.find((s) => s.value === sensitivity)
                      ?.hint
                  }
                </span>
              </div>
              <div className="grid grid-cols-3 divide-x overflow-hidden rounded-md border bg-card">
                {SENSITIVITY_OPTIONS.map((opt) => (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => setSensitivity(opt.value)}
                    className={cn(
                      "px-2 py-2 text-xs font-medium transition-colors duration-150",
                      sensitivity === opt.value
                        ? "bg-primary text-primary-foreground"
                        : "text-foreground hover:bg-muted/60"
                    )}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>

              {apiError && (
                <Alert variant="destructive">
                  <AlertCircle className="size-4" />
                  <AlertTitle>Koneksi AI Terkendala</AlertTitle>
                  <AlertDescription>{apiError}</AlertDescription>
                </Alert>
              )}

              <Button
                type="button"
                size="lg"
                disabled={!staged || isAnalyzing}
                onClick={() => staged && runDetection(staged, sensitivity)}
                className="w-full transition-transform duration-150 ease-out active:scale-[0.98]"
              >
                {isAnalyzing ? (
                  <>
                    <Spinner />
                    Memeriksa Foto Jalan...
                  </>
                ) : (
                  <>
                    <ScanSearch />
                    Periksa Kondisi Jalan
                  </>
                )}
              </Button>
            </div>
          </aside>

          {/* Right Inspection Stage */}
          <section className="flex min-w-0 flex-col gap-5 py-6 lg:col-span-7 lg:py-8 lg:pl-8">
            {!displayImageUrl && !result ? (
              /* Editorial Field Guide when awaiting first photo */
              <div className="flex flex-col justify-between gap-6 rounded-lg border bg-card p-6 sm:p-8">
                <div className="flex flex-col gap-2">
                  <span className="font-mono text-xs text-muted-foreground">
                    Panduan Deteksi Permukaan Jalan
                  </span>
                  <h2 className="text-balance font-heading text-xl font-semibold text-foreground">
                    Empat pola kerusakan yang ditandai sistem
                  </h2>
                  <p className="max-w-[60ch] text-pretty text-sm leading-relaxed text-muted-foreground">
                    Pilih salah satu contoh foto di panel kiri untuk melihat langsung cara kerja penandaan, atau unggah foto permukaan jalan Anda sendiri.
                  </p>
                </div>

                <div className="grid grid-cols-1 divide-y border-t border-b sm:grid-cols-2 sm:divide-x sm:divide-y-0">
                  <div className="grid divide-y sm:col-span-2 sm:grid-cols-2 sm:divide-x">
                    {DAMAGE_CLASS_LIST.map((cls) => (
                      <div
                        key={cls.code}
                        className="flex flex-col gap-1.5 border-b p-4 last:border-b-0 sm:[&:nth-last-child(-n+2)]:border-b-0"
                      >
                        <div className="flex items-center gap-2">
                          <span
                            className="size-2.5 rounded-full"
                            style={{ backgroundColor: cls.colorHex }}
                          />
                          <span className="text-sm font-semibold text-foreground">
                            {cls.shortLabel}
                          </span>
                        </div>
                        <p className="text-xs leading-relaxed text-muted-foreground">
                          {cls.description}
                        </p>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="flex items-start gap-2.5 text-xs leading-relaxed text-muted-foreground">
                  <Info className="mt-0.5 size-4 shrink-0 text-amber-600" />
                  <span>
                    Catatan akurasi lapangan: lubang berair yang memantulkan langit terang atau foto yang terlalu buram dapat membutuhkan tingkat kepekaan <strong className="font-medium text-foreground">Sensitif</strong>.
                  </span>
                </div>
              </div>
            ) : (
              /* Active Inspection Image Stage + Unified Verdict Ledger */
              <div className="flex flex-col gap-4">
                <div className="relative overflow-hidden rounded-lg border bg-neutral-950">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={displayImageUrl}
                    alt={result ? `Hasil ${result.filename}` : "Pratinjau jalan"}
                    className="block max-h-[520px] w-full object-contain select-none"
                  />
                  {result && showMarkers && result.detections.length > 0 && (
                    <svg
                      viewBox={`0 0 ${safeW} ${safeH}`}
                      className="pointer-events-none absolute inset-0 size-full"
                      preserveAspectRatio="xMidYMid meet"
                    >
                      {result.detections.map((box) => {
                        const meta = DAMAGE_CLASSES[box.classCode];
                        const bw = Math.max(1, box.bbox.x2 - box.bbox.x1);
                        const bh = Math.max(1, box.bbox.y2 - box.bbox.y1);
                        const labelW = Math.max(
                          92,
                          meta.shortLabel.length * 7.4 + 18
                        );
                        const labelY =
                          box.bbox.y1 > 26
                            ? box.bbox.y1 - 24
                            : box.bbox.y1 + 2;
                        return (
                          <g key={box.id}>
                            <rect
                              x={box.bbox.x1}
                              y={box.bbox.y1}
                              width={bw}
                              height={bh}
                              fill={meta.colorHex}
                              fillOpacity={0.14}
                              stroke={meta.colorHex}
                              strokeWidth={Math.max(2.5, safeW / 240)}
                            />
                            <rect
                              x={box.bbox.x1}
                              y={labelY}
                              width={labelW}
                              height={22}
                              rx={4}
                              fill={meta.colorHex}
                            />
                            <text
                              x={box.bbox.x1 + 7}
                              y={labelY + 15}
                              fill="#FFFFFF"
                              fontSize={12}
                              fontWeight={600}
                              fontFamily="var(--font-jakarta), sans-serif"
                            >
                              {meta.shortLabel}
                            </text>
                          </g>
                        );
                      })}
                    </svg>
                  )}
                </div>

                {/* Hairline Verdict Bar */}
                {result ? (
                  <div className="divide-y rounded-lg border bg-card">
                    <div className="flex flex-wrap items-center justify-between gap-3 p-4">
                      <div className="flex items-center gap-2.5">
                        {result.detections.length > 0 ? (
                          <CheckCircle2 className="size-5 text-amber-600" />
                        ) : (
                          <Info className="size-5 text-muted-foreground" />
                        )}
                        <div>
                          <p className="text-base font-semibold text-foreground">
                            {result.detections.length > 0
                              ? `Terindikasi ${result.detections.length} titik kerusakan`
                              : "Tidak ada kerusakan terdeteksi"}
                          </p>
                          <p className="text-xs text-muted-foreground">
                            Kepekaan{" "}
                            <span className="font-mono tabular-nums">
                              {result.confThresholdUsed.toFixed(2)}
                            </span>
                            {result.inferenceMs !== null && (
                              <>
                                {" · "}
                                <span className="font-mono tabular-nums">
                                  {Math.round(result.inferenceMs)} ms
                                </span>
                              </>
                            )}
                          </p>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-3">
                        {result.detections.length > 0 && (
                          <>
                            <label className="flex cursor-pointer items-center gap-1.5 text-xs font-medium text-muted-foreground">
                              <Switch
                                checked={showMarkers}
                                onCheckedChange={setShowMarkers}
                                aria-label="Tampilkan penanda kerusakan"
                              />
                              {showMarkers ? (
                                <Eye className="size-3.5" />
                              ) : (
                                <EyeOff className="size-3.5" />
                              )}
                              <span>Penanda</span>
                            </label>
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              onClick={handleDownloadAnnotated}
                            >
                              <Download className="size-3.5" />
                              Unduh Foto
                            </Button>
                          </>
                        )}
                        <Button
                          variant="ghost"
                          size="sm"
                          render={
                            <Link
                              href={`/advance/results/${encodeURIComponent(result.id)}`}
                            />
                          }
                          nativeButton={false}
                        >
                          Detail Teknis
                          <ArrowUpRight className="size-3.5" />
                        </Button>
                      </div>
                    </div>

                    <div className="p-4">
                      {result.detections.length > 0 ? (
                        <div className="flex flex-wrap gap-2">
                          {DAMAGE_CLASS_LIST.filter(
                            (c) => (result.classCounts[c.code] ?? 0) > 0
                          ).map((cls) => (
                            <div
                              key={cls.code}
                              className="inline-flex items-center gap-2 rounded-md border px-3 py-1.5 text-xs font-medium"
                            >
                              <span
                                className="size-2 rounded-full"
                                style={{ backgroundColor: cls.colorHex }}
                              />
                              <span className="text-foreground">
                                {cls.shortLabel}
                              </span>
                              <span className="font-mono font-semibold text-foreground tabular-nums">
                                {result.classCounts[cls.code]}
                              </span>
                            </div>
                          ))}
                        </div>
                      ) : (
                        <div className="flex flex-wrap items-center justify-between gap-3">
                          <p className="max-w-[58ch] text-xs leading-relaxed text-muted-foreground">
                            Jika jalan berlubang penuh air atau pencahayaan redup, coba jalankan ulang dengan tingkat kepekaan lebih tinggi.
                          </p>
                          {staged && sensitivity > 0.15 && (
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              disabled={isAnalyzing}
                              onClick={() => {
                                setSensitivity(0.15);
                                runDetection(staged, 0.15);
                              }}
                            >
                              <RefreshCw className="size-3.5" />
                              Coba Mode Sensitif
                            </Button>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                ) : (
                  <div className="flex items-center justify-between rounded-lg border bg-card px-4 py-3 text-xs text-muted-foreground">
                    <span>
                      Foto siap diperiksa. Klik tombol{" "}
                      <strong className="font-medium text-foreground">
                        Periksa Kondisi Jalan
                      </strong>{" "}
                      untuk mulai menandai kerusakan.
                    </span>
                  </div>
                )}
              </div>
            )}
          </section>
        </div>
      </main>

      {/* Clean Minimal Footer Disclaimer */}
      <footer className="border-t bg-card/60">
        <div className="mx-auto max-w-7xl px-4 py-4 sm:px-6">
          <p className="text-pretty text-xs leading-relaxed text-muted-foreground">
            {SYSTEM_DISCLAIMER}
          </p>
        </div>
      </footer>
    </div>
  );
}
