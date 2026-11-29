"use client";

import * as React from "react";
import { Eye, EyeOff } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Slider } from "@/components/ui/slider";
import { Switch } from "@/components/ui/switch";
import { DAMAGE_CLASSES, DAMAGE_CLASS_LIST } from "@/lib/nemroad-constants";
import { cn } from "@/lib/utils";
import type { DamageClassCode, DetectionBox } from "@/types/nemroad";

interface DetectionCanvasProps {
  imageUrl: string;
  imageWidth: number;
  imageHeight: number;
  detections: DetectionBox[];
  selectedBoxId?: string | null;
  onSelectBox?: (id: string | null) => void;
  defaultConfThreshold?: number;
}

export function DetectionCanvas({
  imageUrl,
  imageWidth,
  imageHeight,
  detections,
  selectedBoxId,
  onSelectBox,
  defaultConfThreshold = 0.25,
}: DetectionCanvasProps) {
  const [confFilter, setConfFilter] = React.useState<number>(defaultConfThreshold);
  const [showOverlay, setShowOverlay] = React.useState<boolean>(true);
  const [visibleClasses, setVisibleClasses] = React.useState<
    Record<DamageClassCode, boolean>
  >({
    D00: true,
    D10: true,
    D20: true,
    D40: true,
  });

  const filteredBoxes = React.useMemo(
    () =>
      detections.filter(
        (d) => visibleClasses[d.classCode] && d.confidence >= confFilter
      ),
    [detections, visibleClasses, confFilter]
  );

  const toggleClass = (code: DamageClassCode) => {
    setVisibleClasses((prev) => ({ ...prev, [code]: !prev[code] }));
  };

  const safeW = imageWidth > 0 ? imageWidth : 720;
  const safeH = imageHeight > 0 ? imageHeight : 720;

  return (
    <div className="flex flex-col gap-3">
      {/* Toolbar Controls */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border bg-card p-3">
        <div className="flex flex-wrap items-center gap-1.5">
          {DAMAGE_CLASS_LIST.map((cls) => {
            const active = visibleClasses[cls.code];
            const count = detections.filter(
              (d) => d.classCode === cls.code && d.confidence >= confFilter
            ).length;
            return (
              <button
                key={cls.code}
                type="button"
                onClick={() => toggleClass(cls.code)}
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-xs font-medium transition-opacity",
                  active ? "opacity-100" : "opacity-40"
                )}
                style={cls.badgeStyle}
              >
                <span
                  className="size-2 rounded-full"
                  style={{ backgroundColor: cls.colorHex }}
                />
                <span className="font-mono">{cls.code}</span>
                <span className="font-mono tabular-nums">({count})</span>
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-4">
          <div className="flex items-center gap-2.5">
            <span className="text-xs text-muted-foreground">Min. Conf</span>
            <div className="w-28">
              <Slider
                value={[Math.round(confFilter * 100)]}
                min={10}
                max={90}
                step={5}
                onValueChange={(val) => {
                  const num = Array.isArray(val) ? val[0] : val;
                  setConfFilter(Number(num) / 100);
                }}
                aria-label="Filter confidence minimum"
              />
            </div>
            <span className="w-10 font-mono text-xs font-medium tabular-nums">
              {confFilter.toFixed(2)}
            </span>
          </div>

          <label className="flex cursor-pointer items-center gap-2 text-xs font-medium">
            <Switch
              checked={showOverlay}
              onCheckedChange={setShowOverlay}
              aria-label="Tampilkan overlay bounding box"
            />
            {showOverlay ? (
              <Eye className="size-3.5 text-muted-foreground" />
            ) : (
              <EyeOff className="size-3.5 text-muted-foreground" />
            )}
            <span>Kotak</span>
          </label>
        </div>
      </div>

      {/* Image + SVG Precision Overlay */}
      <div className="relative overflow-hidden rounded-lg border bg-neutral-950">
        <div
          className="relative mx-auto w-full"
          style={{ aspectRatio: `${safeW} / ${safeH}`, maxHeight: "560px" }}
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={imageUrl}
            alt="Foto jalan yang dianalisis"
            className="size-full object-contain"
          />

          {showOverlay && (
            <svg
              viewBox={`0 0 ${safeW} ${safeH}`}
              preserveAspectRatio="xMidYMid meet"
              className="pointer-events-none absolute inset-0 size-full"
            >
              {filteredBoxes.map((det) => {
                const meta = DAMAGE_CLASSES[det.classCode];
                const { x1, y1, x2, y2 } = det.bbox;
                const w = Math.max(2, x2 - x1);
                const h = Math.max(2, y2 - y1);
                const isSelected = selectedBoxId === det.id;
                const strokeW = Math.max(2, safeW / 240);
                const fontSize = Math.max(12, Math.round(safeW / 44));
                const labelText = `${det.classCode} ${(det.confidence * 100).toFixed(0)}%`;
                const tagW = labelText.length * (fontSize * 0.64) + 12;
                const tagH = fontSize + 8;
                const tagY = y1 - tagH >= 0 ? y1 - tagH : y1;

                return (
                  <g
                    key={det.id}
                    className="pointer-events-auto cursor-pointer"
                    onClick={() => onSelectBox?.(isSelected ? null : det.id)}
                  >
                    <rect
                      x={x1}
                      y={y1}
                      width={w}
                      height={h}
                      fill={isSelected ? `${meta.colorHex}29` : "transparent"}
                      stroke={meta.colorHex}
                      strokeWidth={isSelected ? strokeW * 1.8 : strokeW}
                    />
                    <rect
                      x={x1}
                      y={tagY}
                      width={tagW}
                      height={tagH}
                      rx={3}
                      fill={meta.colorHex}
                    />
                    <text
                      x={x1 + 6}
                      y={tagY + tagH - 6}
                      fill="#FFFFFF"
                      fontSize={fontSize}
                      fontWeight={600}
                      fontFamily="monospace"
                    >
                      {labelText}
                    </text>
                  </g>
                );
              })}
            </svg>
          )}
        </div>

        <div className="flex items-center justify-between border-t bg-card px-3 py-2 text-xs text-muted-foreground">
          <span>
            Menampilkan{" "}
            <strong className="font-mono text-foreground tabular-nums">
              {filteredBoxes.length}
            </strong>{" "}
            dari{" "}
            <strong className="font-mono text-foreground tabular-nums">
              {detections.length}
            </strong>{" "}
            objek terdeteksi
          </span>
          <Badge variant="outline" className="font-mono text-[11px] tabular-nums">
            {safeW} × {safeH} px
          </Badge>
        </div>
      </div>
    </div>
  );
}
