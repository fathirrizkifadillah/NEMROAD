"use client";

import * as React from "react";
import Link from "next/link";
import {
  Camera,
  Eye,
  FilterX,
  History as HistoryIcon,
  Search,
  Upload,
} from "lucide-react";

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
import { fetchAnalyses } from "@/lib/api/nemroad";
import { DAMAGE_CLASSES, DAMAGE_CLASS_LIST } from "@/lib/nemroad-constants";
import type { AnalysisRecord, DamageClassCode } from "@/types/nemroad";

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
  const [searchQuery, setSearchQuery] = React.useState("");
  const [classFilter, setClassFilter] = React.useState("all");
  const [statusFilter, setStatusFilter] = React.useState("all");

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

  return (
    <div className="flex flex-col gap-6">
      {/* Header Band */}
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div className="flex flex-col gap-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-2xl font-bold tracking-tight">
              Riwayat Analisis
            </h1>
            <Badge variant={fromBackend ? "default" : "secondary"}>
              {fromBackend
                ? "Riwayat PostgreSQL"
                : "Riwayat Sesi Browser"}
            </Badge>
          </div>
          <p className="text-sm text-muted-foreground">
            Daftar seluruh gambar yang telah dianalisis, lengkap dengan komposisi kerusakan dan penetapan cluster.
          </p>
        </div>

        <Button render={<Link href="/detect" />} nativeButton={false}>
          Analisis Gambar Baru
        </Button>
      </div>

      {/* Filter Bar */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base">Filter & Pencarian</CardTitle>
          <CardDescription>
            Menampilkan{" "}
            <span className="font-mono font-medium text-foreground tabular-nums">
              {filtered.length}
            </span>{" "}
            dari{" "}
            <span className="font-mono font-medium text-foreground tabular-nums">
              {analyses.length}
            </span>{" "}
            rekaman analisis.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-3 md:flex-row md:items-center">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Cari nama file, ID analisis, atau label cluster..."
              className="pl-8"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Select
              items={CLASS_FILTER_ITEMS}
              value={classFilter}
              onValueChange={(v) => setClassFilter(v ?? "all")}
            >
              <SelectTrigger className="w-[190px]">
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
              <SelectTrigger className="w-[190px]">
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
        </CardContent>
      </Card>

      {/* Records Table or Empty State */}
      {filtered.length === 0 ? (
        <Empty className="border bg-card py-14">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <HistoryIcon />
            </EmptyMedia>
            <EmptyTitle>
              {analyses.length === 0
                ? "Belum Ada Riwayat Analisis"
                : "Tidak Ada Hasil yang Cocok"}
            </EmptyTitle>
            <EmptyDescription>
              {analyses.length === 0
                ? "Unggah foto jalan atau tangkap gambar langsung lewat kamera di halaman Deteksi AI untuk mulai mencatat riwayat."
                : "Coba ubah kata kunci pencarian atau setel ulang filter kelas & status."}
            </EmptyDescription>
          </EmptyHeader>
          <EmptyContent>
            {analyses.length === 0 ? (
              <Button render={<Link href="/detect" />} nativeButton={false}>
                Mulai Deteksi Gambar
              </Button>
            ) : (
              <Button variant="outline" onClick={resetFilters}>
                Setel Ulang Filter
              </Button>
            )}
          </EmptyContent>
        </Empty>
      ) : (
        <Card>
          <CardContent className="pt-6">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Gambar</TableHead>
                  <TableHead>Sumber</TableHead>
                  <TableHead>Resolusi</TableHead>
                  <TableHead className="text-right">Deteksi</TableHead>
                  <TableHead>Kelas Ditemukan</TableHead>
                  <TableHead>Cluster</TableHead>
                  <TableHead>Asal Mesin</TableHead>
                  <TableHead className="text-right">Aksi</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filtered.map((item) => (
                  <TableRow key={item.id}>
                    <TableCell className="max-w-[220px]">
                      <div className="flex flex-col">
                        <span className="truncate font-medium">
                          {item.filename}
                        </span>
                        <span className="font-mono text-xs text-muted-foreground">
                          {new Date(item.createdAt).toLocaleString("id-ID")}
                        </span>
                      </div>
                    </TableCell>
                    <TableCell>
                      <Badge variant="outline" className="gap-1">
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
                    <TableCell className="text-right font-mono font-medium tabular-nums">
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
                        className="max-w-full truncate"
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
                      >
                        {item.origin === "fastapi_ai"
                          ? "FastAPI AI"
                          : "Preview Lokal"}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-right">
                      <Button
                        size="sm"
                        variant="outline"
                        render={<Link href={`/results/${item.id}`} />}
                        nativeButton={false}
                      >
                        <Eye />
                        Detail
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
