import { DatasetPreviewResponse, DatasetStats, HealthStatus, MineParameters, MineResponse } from "./types";

const API_BASE = process.env.NEXT_PUBLIC_API_URL ?? "";

async function handleJson<T>(res: Response): Promise<T> {
  if (!res.ok) {
    let detail = `Request failed (${res.status})`;
    try {
      const err = await res.json();
      if (err && typeof err.detail === "string") {
        detail = err.detail;
      }
    } catch {
      detail = await res.text();
    }
    throw new Error(detail);
  }
  return res.json() as Promise<T>;
}

export async function fetchHealth(): Promise<HealthStatus> {
  const res = await fetch(`${API_BASE}/api/health`, { cache: "no-store" });
  return handleJson<HealthStatus>(res);
}

export async function fetchDatasetStats(): Promise<DatasetStats> {
  const res = await fetch(`${API_BASE}/api/dataset/stats`, { cache: "no-store" });
  return handleJson<DatasetStats>(res);
}

export async function fetchDatasetPreview(
  limit: number,
  phenotype: string,
  search: string
): Promise<DatasetPreviewResponse> {
  const params = new URLSearchParams({
    limit: String(limit),
    phenotype,
    search,
  });
  const res = await fetch(`${API_BASE}/api/dataset/preview?${params.toString()}`, {
    cache: "no-store",
  });
  return handleJson<DatasetPreviewResponse>(res);
}

export function getDatasetDownloadUrl(): string {
  return `${API_BASE}/api/dataset/download`;
}

export async function generateDataset(numSamples: number, seed = 42): Promise<DatasetStats> {
  const res = await fetch(`${API_BASE}/api/dataset/generate`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ num_samples: numSamples, seed }),
  });
  return handleJson<DatasetStats>(res);
}

export async function uploadDataset(file: File): Promise<DatasetStats> {
  const form = new FormData();
  form.append("file", file);
  const res = await fetch(`${API_BASE}/api/dataset/upload`, {
    method: "POST",
    body: form,
  });
  return handleJson<DatasetStats>(res);
}

export async function mineAssociationRules(params: MineParameters): Promise<MineResponse> {
  const res = await fetch(`${API_BASE}/api/mine`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(params),
  });
  return handleJson<MineResponse>(res);
}

export function getExportRulesUrl(format: "csv" | "json"): string {
  return `${API_BASE}/api/export/rules?format=${format}`;
}
