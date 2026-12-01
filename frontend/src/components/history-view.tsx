"use client";

import * as React from "react";
import Link from "next/link";
import {
  Camera,
  Eye,
  FilterX,
  History as HistoryIcon,
  Search,
  Trash2,
  Upload,
} from "lucide-react";
import { toast } from "sonner";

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
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  checkBackendHealth,
  deleteAnalysisById,
  fetchAnalyses,
} from "@/lib/api/nemroad";
import { DAMAGE_CLASSES, DAMAGE_CLASS_LIST } from "@/lib/nemroad-constants";
import type {
  AnalysisRecord,
  BackendHealthStatus,
  DamageClassCode,
} from "@/types/nemroad";

const CLASS_FILTER_ITEMS = [
  { value: "all", label: "Semua Kelas" },
  { value: "D00", label: "D00 — Longitudinal" },
  { value: "D10", label: "D10 — Transverse" },
  { value: "D20", label: "D20 — Alligator" },
  { value: "D40", label: "D40 — Pothole" },
  { value: "none", label: "Tanpa Deteksi" },
];

const STATUS_FILTER_ITEMS = [
  { value: "all", label: "Semua Status" },
  { value: "clustered", label: "Masuk Cluster" },
  { value: "no_damage", label: "No Damage" },
  { value: "fastapi_ai", label: "Engine FastAPI AI" },
  { value: "local_preview_no_backend", label: "Preview Lokal" },
];

export function HistoryView() {
  const [analyses, setAnalyses] = React.useState<AnalysisRecord[]>([]);
  const [fromBackend, setFromBackend] = React.useState(false);
  const [health, setHealth] = React.useState<BackendHealthStatus | null>(null);
  const [searchQuery, setSearchQuery] = React.useState("");
  const [classFilter, setClassFilter] = React.useState("all");
  const [statusFilter, setStatusFilter] = React.useState("all");
  const [confirmDeleteId, setConfirmDeleteId] = React.useState<string | null>(
    null
  );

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

  const storageBadgeText = React.useMemo(() => {
    if (!fromBackend && !health?.connected) {
      return "Riwayat Sesi Browser";
    }
    if (health?.databaseDialect === "postgresql") {
      return "Riwayat PostgreSQL";
    }
    if (health?.databaseDialect === "sqlite") {
      return "Riwayat SQLite Lokal";
    }
    return fromBackend ? "Riwayat Database Backend" : "Riwayat Sesi Browser";
  }, [fromBackend, health]);

  const filtered = React.useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return analyses.filter((item) => {
      if (q) {
        const matchText =
          item.filename.toLowerCase().includes(q) ||
          item.id.toLowerCase().includes(q) ||
          item.cluster.clusterLabel.toLowerCase().includes(q);
        if (!matchText) return false;
      }

      if (classFilter === "none") {
        if (item.detections.length > 0) return false;
      } else if (classFilter !== "all") {
        const count = item.classCounts[classFilter as DamageClassCode] ?? 0;
        if (count === 0) return false;
      }

      if (statusFilter === "clustered" || statusFilter === "no_damage") {
        if (item.cluster.status !== statusFilter) return false;
      } else if (
        statusFilter === "fastapi_ai" ||
        statusFilter === "local_preview_no_backend"
      ) {
        if (item.origin !== statusFilter) return false;
      }

      return true;
    });
  }, [analyses, searchQuery, classFilter, statusFilter]);

  const hasActiveFilters =
    searchQuery.trim() !== "" || classFilter !== "all" || statusFilter !== "all";

  const resetFilters = () => {
    setSearchQuery("");
    setClassFilter("all");
    setStatusFilter("all");
  };

  const handleDeleteRecord = async (id: string, filename: string) => {
    try {
      await deleteAnalysisById(id);
      setAnalyses((prev) => prev.filter((item) => item.id !== id));
      setConfirmDeleteId(null);
      toast.success(`Rekaman "${filename}" dihapus.`);
    } catch {
      toast.error("Gagal menghapus rekaman analisis.");
    }
  };

  return (
    <div className="flex flex-col gap-5">
      {/* Header Band */}
      <div className="flex flex-col justify-between gap-4 border-b border-border/80 pb-4 sm:flex-row sm:items-end">
        <div className="flex flex-col gap-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="font-heading text-2xl font-bold tracking-tight text-balance text-foreground">
              Riwayat Analisis
            </h1>
            <Badge
              variant="outline"
              className="gap-1.5 font-mono text-[11px]"
            >
              <span
                className={`size-1.5 rounded-full ${
                  fromBackend || health?.connected
                    ? "bg-emerald-600"
                    : "bg-amber-600"
                }`}
              />
              {storageBadgeText}
            </Badge>
          </div>
          <p className="text-sm text-pretty text-muted-foreground">
            Rekaman foto permukaan jalan beserta komposisi kelas kerusakan dan pemetaan cluster.
          </p>
        </div>

        <Button
          render={<Link href="/advance/detect" />}
          nativeButton={false}
          className="transition-transform duration-150 ease-out active:scale-[0.98]"
        >
          Analisis Gambar Baru
        </Button>
      </div>

      {/* Unified Hairline Filter & Records Container */}
      <section className="overflow-hidden rounded-lg border bg-card">
        <div className="flex flex-col gap-3 border-b px-5 py-4 md:flex-row md:items-center md:justify-between">
          <div className="flex flex-1 flex-wrap items-center gap-2.5">
            <div className="relative min-w-[220px] flex-1 max-w-md">
              <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Cari nama file, ID, atau label cluster..."
                className="pl-8"
              />
            </div>

            <Select
              items={CLASS_FILTER_ITEMS}
              value={classFilter}
              onValueChange={(v) => setClassFilter(v ?? "all")}
            >
              <SelectTrigger className="w-[180px]">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectGroup>
                  {CLASS_FILTER_ITEMS.map((opt) => (
                    <SelectItem key={opt.value} value={opt.value}>
                      {opt.label}
                    </SelectItem>
                  ))}
                </SelectGroup>
              </SelectContent>
            </Select>

            <Select
              items={STATUS_FILTER_ITEMS}
              value={statusFilter}
              onValueChange={(v) => setStatusFilter(v ?? "all")}
            >
              <SelectTrigger className="w-[180px]">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectGroup>
                  {STATUS_FILTER_ITEMS.map((opt) => (
                    <SelectItem key={opt.value} value={opt.value}>
                      {opt.label}
                    </SelectItem>
                  ))}
                </SelectGroup>
              </SelectContent>
            </Select>

            {hasActiveFilters && (
              <Button variant="ghost" size="sm" onClick={resetFilters}>
                <FilterX />
                Reset
              </Button>
            )}
          </div>

          <span className="shrink-0 font-mono text-xs tabular-nums text-muted-foreground">
            {filtered.length} / {analyses.length} rekaman
          </span>
        </div>

        {filtered.length === 0 ? (
          <div className="py-14">
            <Empty>
              <EmptyHeader>
                <EmptyMedia variant="icon">
                  <HistoryIcon />
                </EmptyMedia>
                <EmptyTitle>
                  {analyses.length === 0
                    ? "Belum Ada Riwayat Analisis"
                    : "Tidak Ada Hasil yang Cocok"}
                </EmptyTitle>
                <EmptyDescription className="text-pretty">
                  {analyses.length === 0
                    ? "Unggah foto jalan atau tangkap gambar langsung lewat kamera di halaman Deteksi AI untuk mulai mencatat riwayat."
                    : "Coba ubah kata kunci pencarian atau setel ulang filter kelas & status."}
                </EmptyDescription>
              </EmptyHeader>
              <EmptyContent>
                {analyses.length === 0 ? (
                  <Button
                    render={<Link href="/advance/detect" />}
                    nativeButton={false}
                    className="transition-transform duration-150 ease-out active:scale-[0.98]"
                  >
                    Mulai Deteksi Gambar
                  </Button>
                ) : (
                  <Button variant="outline" onClick={resetFilters}>
                    Setel Ulang Filter
                  </Button>
                )}
              </EmptyContent>
            </Empty>
          </div>
        ) : (
          <Table>
            <TableHeader>
              <TableRow className="bg-muted/25 hover:bg-muted/25">
                <TableHead className="pl-5">Gambar</TableHead>
                <TableHead>Sumber</TableHead>
                <TableHead>Resolusi</TableHead>
                <TableHead className="text-right">Deteksi</TableHead>
                <TableHead>Kelas Ditemukan</TableHead>
                <TableHead>Cluster</TableHead>
                <TableHead>Asal Mesin</TableHead>
                <TableHead className="pr-5 text-right">Aksi</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filtered.map((item) => {
                const isConfirming = confirmDeleteId === item.id;
                return (
                  <TableRow key={item.id}>
                    <TableCell className="max-w-[240px] pl-5">
                      <div className="flex items-center gap-3">
                        {item.imageUrl ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={item.imageUrl}
                            alt={item.filename}
                            className="size-9 shrink-0 rounded border object-cover bg-muted"
                          />
                        ) : null}
                        <div className="flex min-w-0 flex-col">
                          <span className="truncate font-mono text-xs font-semibold text-foreground">
                            {item.filename}
                          </span>
                          <span className="font-mono text-[11px] tabular-nums text-muted-foreground">
                            {new Date(item.createdAt).toLocaleString("id-ID")}
                          </span>
                        </div>
                      </div>
                    </TableCell>
                    <TableCell>
                      <Badge variant="outline" className="gap-1 font-normal">
                        {item.source === "camera" ? (
                          <Camera className="size-3" />
                        ) : (
                          <Upload className="size-3" />
                        )}
                        {item.source === "camera" ? "Kamera" : "Upload"}
                      </Badge>
                    </TableCell>
                    <TableCell className="font-mono text-xs tabular-nums">
                      {item.imageWidth}×{item.imageHeight}
                    </TableCell>
                    <TableCell className="text-right font-mono text-xs font-semibold tabular-nums">
                      {item.detections.length}
                    </TableCell>
                    <TableCell>
                      <div className="flex flex-wrap gap-1">
                        {DAMAGE_CLASS_LIST.filter(
                          (cls) => (item.classCounts[cls.code] ?? 0) > 0
                        ).map((cls) => (
                          <Badge
                            key={cls.code}
                            variant="outline"
                            style={DAMAGE_CLASSES[cls.code].badgeStyle}
                            className="font-mono text-[11px] tabular-nums"
                          >
                            {cls.code}: {item.classCounts[cls.code]}
                          </Badge>
                        ))}
                        {item.detections.length === 0 && (
                          <span className="text-xs text-muted-foreground">
                            —
                          </span>
                        )}
                      </div>
                    </TableCell>
                    <TableCell className="max-w-[200px]">
                      <Badge
                        variant={
                          item.cluster.status === "clustered"
                            ? "secondary"
                            : "outline"
                        }
                        className="max-w-full truncate font-mono text-[11px]"
                      >
                        {item.cluster.clusterId !== null
                          ? `C${item.cluster.clusterId}`
                          : "No Damage"}
                      </Badge>
                    </TableCell>
                    <TableCell>
                      <Badge
                        variant={
                          item.origin === "fastapi_ai" ? "default" : "outline"
                        }
                        className="text-[11px]"
                      >
                        {item.origin === "fastapi_ai"
                          ? "FastAPI AI"
                          : "Preview Lokal"}
                      </Badge>
                    </TableCell>
                    <TableCell className="pr-5 text-right">
                      {isConfirming ? (
                        <div className="flex items-center justify-end gap-1.5">
                          <span className="text-[11px] text-destructive font-medium">
                            Hapus?
                          </span>
                          <Button
                            size="sm"
                            variant="destructive"
                            className="h-7 px-2 text-xs"
                            onClick={() =>
                              handleDeleteRecord(item.id, item.filename)
                            }
                          >
                            Ya
                          </Button>
                          <Button
                            size="sm"
                            variant="ghost"
                            className="h-7 px-2 text-xs"
                            onClick={() => setConfirmDeleteId(null)}
                          >
                            Batal
                          </Button>
                        </div>
                      ) : (
                        <div className="flex items-center justify-end gap-1">
                          <Button
                            size="sm"
                            variant="outline"
                            render={
                              <Link
                                href={`/advance/results/${encodeURIComponent(item.id)}`}
                              />
                            }
                            nativeButton={false}
                            className="transition-transform duration-150 ease-out active:scale-[0.98]"
                          >
                            <Eye />
                            Detail
                          </Button>
                          <Button
                            size="sm"
                            variant="ghost"
                            aria-label={`Hapus ${item.filename}`}
                            onClick={() => setConfirmDeleteId(item.id)}
                          >
                            <Trash2 className="size-4 text-muted-foreground hover:text-destructive" />
                          </Button>
                        </div>
                      )}
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        )}
      </section>
    </div>
  );
}
