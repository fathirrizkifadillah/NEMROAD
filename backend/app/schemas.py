"""Pydantic V2 schemas matching the NEMROAD Frontend TypeScript contracts."""

from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, Field

DamageClassCode = Literal["D00", "D10", "D20", "D40"]
InputSourceType = Literal["upload", "camera"]


class BBoxCoords(BaseModel):
    x1: float
    y1: float
    x2: float
    y2: float


class DetectionBox(BaseModel):
    id: str
    classCode: DamageClassCode
    className: str
    confidence: float
    bbox: BBoxCoords
    areaPercent: float
    aspectRatio: float


class ClusterAssignment(BaseModel):
    status: Literal["clustered", "no_damage"]
    clusterId: int | None
    clusterLabel: str
    pcaCoords: tuple[float, float] | None = None


class AnalysisRecord(BaseModel):
    id: str
    createdAt: str
    source: InputSourceType
    filename: str
    imageWidth: int
    imageHeight: int
    imageUrl: str
    inferenceMs: float | None
    confThresholdUsed: float
    detections: list[DetectionBox]
    classCounts: dict[DamageClassCode, int]
    totalDamageAreaPercent: float
    meanConfidence: float | None
    cluster: ClusterAssignment
    origin: Literal["fastapi_ai", "local_preview_no_backend"]


class ClusterProfileSpec(BaseModel):
    clusterId: int
    nImages: int
    sharePct: float
    empiricalProfile: str
    meanObjects: float
    totalAreaPct: float
    meanAspectRatio: float
    propD00: float
    propD10: float
    propD20: float
    propD40: float
    meanConfidence: float | None = None


class ClusterPcaPoint(BaseModel):
    filename: str
    clusterId: int
    pc1: float
    pc2: float
    totalObjects: int


class ClusterAnalyticsSummary(BaseModel):
    sourceTag: str
    statusNote: str
    nImagesClustered: int
    nTotalTestImages: int
    nNoDamageImages: int
    selectedPreprocessing: str
    rawStandardMeanSilK4to6: float
    log1pStandardMeanSilK4to6: float
    selectedK: int
    silhouetteScore: float
    calinskiHarabasz: float
    daviesBouldin: float
    ari10SeedMean: float
    pcaExplainedVariance: dict[str, float]
    profiles: list[ClusterProfileSpec]
    samplePcaPoints: list[ClusterPcaPoint] = Field(default_factory=list)


class OverallEvaluationMetrics(BaseModel):
    precision: float
    recall: float
    f1Score: float
    mAP50: float
    mAP50_95: float


class PerClassEvaluationRow(BaseModel):
    classCode: DamageClassCode
    precision: float
    recall: float
    f1Score: float
    mAP50: float
    mAP50_95: float


class PerCountrySliceRow(BaseModel):
    country: str
    images: int
    gtBoxes: int
    precision: float
    recall: float
    negFpRate: float


class ModelVariantComparisonRow(BaseModel):
    variant: str
    weights: str
    imgsz: int
    valPrecision: float
    valRecall: float
    valMap50: float
    valMap50_95: float
    cpuPytorchMs: float
    cpuOnnxMs: float
    selected: bool


class ThresholdSweepPoint(BaseModel):
    conf: float
    precision: float
    recall: float
    f1: float
    negFpRate: float


class BBoxSizeSliceRow(BaseModel):
    sliceName: str
    detected: int
    missed: int
    recall: float


class ModelEvaluationSummary(BaseModel):
    status: Literal["ready", "pending_colab"]
    modelName: str
    imgsz: int
    lockedConfThreshold: float | None
    overall: OverallEvaluationMetrics | None
    perClass: list[PerClassEvaluationRow]
    perCountrySlice: list[PerCountrySliceRow]
    confusionMatrix: list[list[int]] | None
    confusionLabels: list[str]
    onnxLatencyMs: float | None = None
    variantComparison: list[ModelVariantComparisonRow] = Field(default_factory=list)
    valThresholdSweep: list[ThresholdSweepPoint] = Field(default_factory=list)
    bboxSizeSlices: list[BBoxSizeSliceRow] = Field(default_factory=list)


class HealthResponse(BaseModel):
    status: str
    model_loaded: bool
    clustering_loaded: bool
    database_dialect: str
    model_name: str
    imgsz: int
