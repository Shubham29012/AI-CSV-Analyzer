"use client";

import { StepIndicator } from "@/components/StepIndicator";
import { ThemeToggle } from "@/components/ThemeToggle";
import { UploadDropzone } from "@/components/UploadDropzone";
import { PreviewTable } from "@/components/PreviewTable";
import { ProgressBar } from "@/components/ProgressBar";
import { ResultsTable } from "@/components/ResultsTable";
import { ErrorBanner } from "@/components/ErrorBanner";
import { useImportFlow } from "@/hooks/useImportFlow";

export default function Home() {
  const { state, selectFile, confirmImport, reset } = useImportFlow();

  return (
    <main className="mx-auto min-h-screen max-w-6xl px-4 py-8 sm:px-6 lg:px-8">
      <header className="mb-8 flex items-center justify-between">
        <div>
          <p className="text-xs font-semibold uppercase tracking-widest text-brand-500">GrowEasy</p>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white sm:text-3xl">AI CSV Lead Importer</h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Upload any lead export and let AI map it into the GrowEasy CRM format.
          </p>
        </div>
        <div className="flex items-center gap-3">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-200 bg-amber-50 px-3 py-1 text-xs font-medium text-amber-700 dark:border-amber-900/50 dark:bg-amber-900/20 dark:text-amber-300">
            <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} className="h-3.5 w-3.5">
              <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v3.75m9-.75a9 9 0 1 1-18 0 9 9 0 0 1 18 0Zm-9 3.75h.008v.008H12v-.008Z" />
            </svg>
            Free trial · up to {state.maxRowsPerUpload} rows/file
          </span>
          <ThemeToggle />
        </div>
      </header>

      <div className="mb-8 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <StepIndicator current={state.step} />
      </div>

      {state.error && (
        <ErrorBanner message={state.error} errorCode={state.errorCode} retryAfterMs={state.retryAfterMs} />
      )}

      <section>
        {state.step === "upload" && <UploadDropzone onFileSelected={selectFile} maxRows={state.maxRowsPerUpload} />}

        {state.step === "preview" && state.preview && state.file && (
          <div className="space-y-6">
            <PreviewTable preview={state.preview} fileName={state.file.name} />
            <div className="flex flex-wrap justify-end gap-3">
              <button
                onClick={reset}
                className="rounded-lg border border-slate-300 px-5 py-2.5 text-sm font-medium text-slate-600 transition hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
              >
                Cancel
              </button>
              <button
                onClick={confirmImport}
                disabled={state.isUploading}
                className="rounded-lg bg-brand-500 px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-brand-600 disabled:cursor-not-allowed disabled:opacity-60"
              >
                {state.isUploading ? "Uploading…" : "Confirm & Import with AI"}
              </button>
            </div>
          </div>
        )}

        {state.step === "processing" && state.progress && (
          <ProgressBar
            completedBatches={state.progress.completedBatches}
            totalBatches={state.progress.totalBatches}
            processedRows={state.progress.processedRows}
            totalRows={state.progress.totalRows}
            elapsedMs={state.progress.elapsedMs}
            estimatedRemainingMs={state.progress.estimatedRemainingMs}
          />
        )}

        {state.step === "results" && state.result && (
          <div className="space-y-6">
            <ResultsTable result={state.result} />
            <div className="flex justify-end">
              <button
                onClick={reset}
                className="rounded-lg bg-brand-500 px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-brand-600"
              >
                Import Another CSV
              </button>
            </div>
          </div>
        )}
      </section>
    </main>
  );
}
