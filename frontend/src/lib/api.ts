import { ImportResult, JobErrorCode, JobProgressEvent, JobStatus, UploadCsvResponse } from "./types";

const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:4000";

export class ApiError extends Error {}

export interface AppLimits {
  maxRowsPerUpload: number;
}

const FALLBACK_LIMITS: AppLimits = { maxRowsPerUpload: 70 };

export async function fetchAppLimits(): Promise<AppLimits> {
  try {
    const response = await fetch(`${API_URL}/health`);
    if (!response.ok) return FALLBACK_LIMITS;
    const body = await response.json();
    return body?.limits ?? FALLBACK_LIMITS;
  } catch {
    return FALLBACK_LIMITS;
  }
}

export async function uploadCsvForImport(file: File): Promise<UploadCsvResponse> {
  const formData = new FormData();
  formData.append("file", file);

  const response = await fetch(`${API_URL}/api/import`, {
    method: "POST",
    body: formData,
  });

  if (!response.ok) {
    const body = await response.json().catch(() => null);
    throw new ApiError(body?.error || `Upload failed with status ${response.status}`);
  }

  return response.json();
}

export interface JobStatusResponse {
  jobId: string;
  status: JobStatus;
  totalRows: number;
  totalBatches: number;
  completedBatches: number;
  elapsedMs: number;
  estimatedRemainingMs: number | null;
  result: ImportResult | null;
  error: string | null;
  errorCode?: JobErrorCode | null;
  retryAfterMs?: number | null;
}

export async function fetchJobStatus(jobId: string): Promise<JobStatusResponse> {
  const response = await fetch(`${API_URL}/api/import/${jobId}`);
  if (!response.ok) {
    const body = await response.json().catch(() => null);
    throw new ApiError(body?.error || `Failed to fetch job status (${response.status})`);
  }
  return response.json();
}

export function subscribeToJobProgress(
  jobId: string,
  onEvent: (event: JobProgressEvent) => void,
  onError: (error: Error) => void
): () => void {
  const source = new EventSource(`${API_URL}/api/import/${jobId}/stream`);

  source.onmessage = (message) => {
    try {
      const parsed: JobProgressEvent = JSON.parse(message.data);
      onEvent(parsed);
      if (parsed.type === "done" || parsed.type === "error") {
        source.close();
      }
    } catch {
      onError(new Error("Received a malformed progress update from the server"));
    }
  };

  source.onerror = () => {
    if (source.readyState === EventSource.CLOSED) return;
    onError(new Error("Lost connection to the import progress stream"));
    source.close();
  };

  return () => source.close();
}
