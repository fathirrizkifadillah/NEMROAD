import { API_BASE_URL, apiRequest } from "@/lib/api/client";
import type {
  AnalysisRecord,
  BackendHealthStatus,
  ClusterAnalyticsSummary,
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
      database_dialect?: string;
    }>("/api/health", { signal, timeoutMs: 2500 });

    return {
      connected: true,
      apiUrl: API_BASE_URL,
      modelLoaded: Boolean(data?.model_loaded ?? true),
      clusteringLoaded: Boolean(data?.clustering_loaded ?? true),
      databaseDialect: data?.database_dialect,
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
  signal?: AbortSignal,
  confThreshold?: number
): Promise<AnalysisRecord> {
  const formData = new FormData();
  formData.append("file", file);
  formData.append("source", source);
  if (confThreshold !== undefined) {
    formData.append("conf_threshold", confThreshold.toFixed(2));
  }

  return apiRequest<AnalysisRecord>("/api/detect", {
    method: "POST",
    body: formData,
    signal,
    timeoutMs: 45000,
  });
}

export async function deleteAnalysisById(
  id: string,
  signal?: AbortSignal
): Promise<void> {
  removeLocalSessionAnalysis(id);
  try {
    await apiRequest<void>(`/api/analyses/${encodeURIComponent(id)}`, {
      method: "DELETE",
      signal,
      timeoutMs: 5000,
    });
  } catch (err) {
    // Ignore 404 or standalone mode if local preview record was removed from sessionStorage
    if (err instanceof Error && "status" in err && (err as { status: number }).status === 0) {
      return;
    }
    if (err instanceof Error && "status" in err && (err as { status: number }).status === 404) {
      return;
    }
    throw err;
  }
}

export async function fetchAnalyses(
  signal?: AbortSignal
): Promise<{ items: AnalysisRecord[]; fromBackend: boolean }> {
  try {
    const items = await apiRequest<AnalysisRecord[]>("/api/analyses", {
      signal,
      timeoutMs: 8000,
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
      timeoutMs: 8000,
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
      timeoutMs: 8000,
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
      timeoutMs: 8000,
    });
    return { profiles, fromBackend: true };
  } catch {
    return { profiles: [], fromBackend: false };
  }
}

export async function fetchClusteringSummary(
  signal?: AbortSignal
): Promise<ClusterAnalyticsSummary | null> {
  try {
    return await apiRequest<ClusterAnalyticsSummary>(
      "/api/analytics/clustering",
      {
        signal,
        timeoutMs: 8000,
      }
    );
  } catch {
    return null;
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

export function removeLocalSessionAnalysis(id: string): void {
  if (typeof window === "undefined") return;
  try {
    const updated = getLocalSessionAnalyses().filter((r) => r.id !== id);
    window.sessionStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(updated));
  } catch {
    // Ignore sessionStorage access errors
  }
}
