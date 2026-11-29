import { API_BASE_URL, apiRequest } from "@/lib/api/client";
import type {
  AnalysisRecord,
  BackendHealthStatus,
  ClusterProfileSpec,
  InputSourceType,
  ModelEvaluationSummary,
} from "@/types/nemroad";

const SESSION_STORAGE_KEY = "nemroad.session_analyses.v1";

export async function checkBackendHealth(
  signal?: AbortSignal
): Promise<BackendHealthStatus> {
  const checkedAt = new Date().toISOString();
  try {
    const data = await apiRequest<{
      status: string;
      model_loaded?: boolean;
      clustering_loaded?: boolean;
    }>("/api/health", { signal, timeoutMs: 2500 });

    return {
      connected: true,
      apiUrl: API_BASE_URL,
      modelLoaded: Boolean(data?.model_loaded ?? true),
      clusteringLoaded: Boolean(data?.clustering_loaded ?? true),
      checkedAt,
      detail: "Backend FastAPI terhubung",
    };
  } catch {
    return {
      connected: false,
      apiUrl: API_BASE_URL,
      modelLoaded: false,
      clusteringLoaded: false,
      checkedAt,
      detail: "Mode Frontend Standalone (Backend FastAPI belum aktif)",
    };
  }
}

export async function detectRoadDamage(
  file: File,
  source: InputSourceType,
  signal?: AbortSignal
): Promise<AnalysisRecord> {
  const formData = new FormData();
  formData.append("file", file);
  formData.append("source", source);

  return apiRequest<AnalysisRecord>("/api/detect", {
    method: "POST",
    body: formData,
    signal,
    timeoutMs: 45000,
  });
}

export async function fetchAnalyses(
  signal?: AbortSignal
): Promise<{ items: AnalysisRecord[]; fromBackend: boolean }> {
  try {
    const items = await apiRequest<AnalysisRecord[]>("/api/analyses", {
      signal,
      timeoutMs: 3000,
    });
    return { items, fromBackend: true };
  } catch {
    return { items: getLocalSessionAnalyses(), fromBackend: false };
  }
}

export async function fetchAnalysisById(
  id: string,
  signal?: AbortSignal
): Promise<AnalysisRecord | null> {
  try {
    return await apiRequest<AnalysisRecord>(`/api/analyses/${encodeURIComponent(id)}`, {
      signal,
      timeoutMs: 3000,
    });
  } catch {
    const local = getLocalSessionAnalyses().find((a) => a.id === id);
    return local ?? null;
  }
}

export async function fetchModelEvaluation(
  signal?: AbortSignal
): Promise<ModelEvaluationSummary> {
  try {
    return await apiRequest<ModelEvaluationSummary>("/api/analytics/model", {
      signal,
      timeoutMs: 2500,
    });
  } catch {
    return {
      status: "pending_colab",
      modelName: "YOLO11 (Exp A: yolo11n@640 vs Exp B: yolo11s@736)",
      imgsz: 640,
      lockedConfThreshold: null,
      overall: null,
      perClass: [],
      perCountrySlice: [],
      confusionMatrix: null,
      confusionLabels: ["D00", "D10", "D20", "D40", "Background"],
    };
  }
}

export async function fetchLiveClusterProfiles(
  signal?: AbortSignal
): Promise<{ profiles: ClusterProfileSpec[]; fromBackend: boolean }> {
  try {
    const profiles = await apiRequest<ClusterProfileSpec[]>("/api/clusters", {
      signal,
      timeoutMs: 2500,
    });
    return { profiles, fromBackend: true };
  } catch {
    return { profiles: [], fromBackend: false };
  }
}

export function getLocalSessionAnalyses(): AnalysisRecord[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.sessionStorage.getItem(SESSION_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as AnalysisRecord[]) : [];
  } catch {
    return [];
  }
}

export function saveLocalSessionAnalysis(record: AnalysisRecord): void {
  if (typeof window === "undefined") return;
  try {
    const existing = getLocalSessionAnalyses().filter((r) => r.id !== record.id);
    const updated = [record, ...existing].slice(0, 20);
    window.sessionStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(updated));
  } catch {
    // Ignore sessionStorage quota issues gracefully for large images
  }
}
