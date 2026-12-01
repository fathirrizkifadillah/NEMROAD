export type DamageClassCode = "D00" | "D10" | "D20" | "D40";

export type InputSourceType = "upload" | "camera";

export interface DetectionBox {
  id: string;
  classCode: DamageClassCode;
  className: string;
  confidence: number;
  /** Pixel coordinates relative to original image dimensions */
  bbox: {
    x1: number;
    y1: number;
    x2: number;
    y2: number;
  };
  areaPercent: number;
  aspectRatio: number;
}

export interface ClusterAssignment {
  status: "clustered" | "no_damage";
  clusterId: number | null;
  clusterLabel: string;
  pcaCoords: [number, number] | null;
}

export interface AnalysisRecord {
  id: string;
  createdAt: string;
  source: InputSourceType;
  filename: string;
  imageWidth: number;
  imageHeight: number;
  /** Data URL, blob URL, or backend-served image URL */
  imageUrl: string;
  inferenceMs: number | null;
  confThresholdUsed: number;
  detections: DetectionBox[];
  classCounts: Record<DamageClassCode, number>;
  totalDamageAreaPercent: number;
  meanConfidence: number | null;
  cluster: ClusterAssignment;
  /** Explicitly marks whether record came from real FastAPI AI engine or local UI inspection preview */
  origin: "fastapi_ai" | "local_preview_no_backend";
}

export interface ClusterProfileSpec {
  clusterId: number;
  nImages: number;
  sharePct: number;
  empiricalProfile: string;
  meanObjects: number;
  totalAreaPct: number;
  meanAspectRatio: number;
  propD00: number;
  propD10: number;
  propD20: number;
  propD40: number;
  meanConfidence?: number | null;
}

export interface ClusterPcaPoint {
  filename: string;
  clusterId: number;
  pc1: number;
  pc2: number;
  totalObjects: number;
}

export interface ClusterAnalyticsSummary {
  sourceTag: string;
  statusNote: string;
  nImagesClustered: number;
  nTotalTestImages: number;
  nNoDamageImages: number;
  selectedPreprocessing: string;
  rawStandardMeanSilK4to6: number;
  log1pStandardMeanSilK4to6: number;
  selectedK: number;
  silhouetteScore: number;
  calinskiHarabasz: number;
  daviesBouldin: number;
  ari10SeedMean: number;
  pcaExplainedVariance: {
    pc1Pct: number;
    pc2Pct: number;
    totalPct: number;
  };
  profiles: ClusterProfileSpec[];
  samplePcaPoints: ClusterPcaPoint[];
}

export interface ModelEvaluationSummary {
  status: "ready" | "pending_colab";
  modelName: string;
  imgsz: number;
  lockedConfThreshold: number | null;
  overall: {
    precision: number;
    recall: number;
    f1Score: number;
    mAP50: number;
    mAP50_95: number;
  } | null;
  perClass: Array<{
    classCode: DamageClassCode;
    precision: number;
    recall: number;
    f1Score: number;
    mAP50: number;
    mAP50_95: number;
  }>;
  perCountrySlice: Array<{
    country: string;
    images: number;
    gtBoxes: number;
    precision: number;
    recall: number;
    negFpRate: number;
  }>;
  confusionMatrix: number[][] | null;
  confusionLabels: string[];
  onnxLatencyMs?: number | null;
  variantComparison?: Array<{
    variant: string;
    weights: string;
    imgsz: number;
    valPrecision: number;
    valRecall: number;
    valMap50: number;
    valMap50_95: number;
    cpuPytorchMs: number;
    cpuOnnxMs: number;
    selected: boolean;
  }>;
  valThresholdSweep?: Array<{
    conf: number;
    precision: number;
    recall: number;
    f1: number;
    negFpRate: number;
  }>;
  bboxSizeSlices?: Array<{
    sliceName: string;
    detected: number;
    missed: number;
    recall: number;
  }>;
}

export interface BackendHealthStatus {
  connected: boolean;
  apiUrl: string;
  modelLoaded: boolean;
  clusteringLoaded: boolean;
  databaseDialect?: string;
  checkedAt: string;
  detail: string;
}
