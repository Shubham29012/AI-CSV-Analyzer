"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ApiError, fetchAppLimits, fetchJobStatus, subscribeToJobProgress, uploadCsvForImport } from "@/lib/api";
import { CsvPreview, parseCsvFile } from "@/lib/csv";
import { ImportResult, ImportStep, JobErrorCode, JobProgressEvent } from "@/lib/types";

const DEFAULT_MAX_ROWS = 70;

interface ImportFlowState {
  step: ImportStep;
  file: File | null;
  preview: CsvPreview | null;
  progress: JobProgressEvent | null;
  result: ImportResult | null;
  error: string | null;
  errorCode: JobErrorCode | null;
  retryAfterMs: number | null;
  isUploading: boolean;
  maxRowsPerUpload: number;
}

const initialState: ImportFlowState = {
  step: "upload",
  file: null,
  preview: null,
  progress: null,
  result: null,
  error: null,
  errorCode: null,
  retryAfterMs: null,
  isUploading: false,
  maxRowsPerUpload: DEFAULT_MAX_ROWS,
};

export function useImportFlow() {
  const [state, setState] = useState<ImportFlowState>(initialState);
  const unsubscribeRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    fetchAppLimits().then(({ maxRowsPerUpload }) => {
      setState((s) => ({ ...s, maxRowsPerUpload }));
    });
  }, []);

  const selectFile = useCallback(
    async (file: File) => {
      setState((s) => ({ ...s, error: null, errorCode: null, retryAfterMs: null }));
      try {
        const preview = await parseCsvFile(file);
        if (preview.rows.length > state.maxRowsPerUpload) {
          setState((s) => ({
            ...s,
            error: `This is a free trial - imports are limited to ${s.maxRowsPerUpload} rows per file. Your file has ${preview.rows.length} rows.`,
          }));
          return;
        }
        setState((s) => ({ ...s, file, preview, step: "preview" }));
      } catch (err) {
        setState((s) => ({
          ...s,
          error: err instanceof Error ? err.message : "Could not parse this CSV file.",
        }));
      }
    },
    [state.maxRowsPerUpload]
  );

  const reset = useCallback(() => {
    unsubscribeRef.current?.();
    setState((s) => ({ ...initialState, maxRowsPerUpload: s.maxRowsPerUpload }));
  }, []);

  const confirmImport = useCallback(async () => {
    if (!state.file) return;

    setState((s) => ({ ...s, isUploading: true, error: null, errorCode: null, retryAfterMs: null }));

    try {
      const { jobId, totalBatches, totalRows } = await uploadCsvForImport(state.file);

      setState((s) => ({
        ...s,
        isUploading: false,
        step: "processing",
        progress: {
          type: "progress",
          completedBatches: 0,
          totalBatches,
          processedRows: 0,
          totalRows,
          elapsedMs: 0,
          estimatedRemainingMs: null,
        },
      }));

      unsubscribeRef.current = subscribeToJobProgress(
        jobId,
        (event) => {
          setState((s) => ({ ...s, progress: event }));
          if (event.type === "done" && event.result) {
            setState((s) => ({ ...s, step: "results", result: event.result! }));
          } else if (event.type === "error") {
            setState((s) => ({
              ...s,
              error: event.message || "AI processing failed.",
              errorCode: event.errorCode ?? null,
              retryAfterMs: event.retryAfterMs ?? null,
              step: "preview",
            }));
          }
        },
        async () => {
          try {
            const status = await fetchJobStatus(jobId);
            if (status.status === "completed" && status.result) {
              setState((s) => ({ ...s, step: "results", result: status.result }));
            } else if (status.status === "failed") {
              setState((s) => ({
                ...s,
                error: status.error || "AI processing failed.",
                errorCode: status.errorCode ?? null,
                retryAfterMs: status.retryAfterMs ?? null,
                step: "preview",
              }));
            } else {
              setState((s) => ({
                ...s,
                error: "Lost connection to the server while processing. Please try again.",
                step: "preview",
              }));
            }
          } catch {
            setState((s) => ({
              ...s,
              error: "Lost connection to the server while processing. Please try again.",
              step: "preview",
            }));
          }
        }
      );
    } catch (err) {
      setState((s) => ({
        ...s,
        isUploading: false,
        error: err instanceof ApiError ? err.message : "Failed to upload CSV for processing.",
      }));
    }
  }, [state.file]);

  return { state, selectFile, confirmImport, reset };
}
