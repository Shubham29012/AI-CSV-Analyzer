"use client";

import { useMemo, useState } from "react";
import Papa from "papaparse";
import { CRM_FIELDS, ImportResult } from "@/lib/types";
import { VirtualizedTable } from "./VirtualizedTable";

type Tab = "imported" | "skipped";

const RECORD_COLUMNS = CRM_FIELDS.map((field) => ({
  key: field,
  label: field,
  width: field === "crm_note" || field === "description" ? 320 : 200,
}));

function downloadCsv(filename: string, rows: Record<string, string>[]) {
  const csv = Papa.unparse(rows);
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

export function ResultsTable({ result }: { result: ImportResult }) {
  const [tab, setTab] = useState<Tab>("imported");

  const skippedColumns = useMemo(() => {
    const keys = new Set<string>();
    result.skipped.forEach((s) => Object.keys(s.row).forEach((k) => keys.add(k)));
    return [
      { key: "reason", label: "Skip Reason", width: 280 },
      ...Array.from(keys).map((k) => ({ key: k, label: k, width: 200 })),
    ];
  }, [result.skipped]);

  const skippedRows = useMemo(
    () =>
      result.skipped.map((s) => {
        const row: Record<string, string> = { reason: s.reason };
        Object.entries(s.row).forEach(([k, v]) => {
          row[k] = v === null || v === undefined ? "" : String(v);
        });
        return row;
      }),
    [result.skipped]
  );

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-2">
        <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-5 dark:border-emerald-900/50 dark:bg-emerald-950/30">
          <p className="text-xs font-medium uppercase tracking-wide text-emerald-700 dark:text-emerald-400">
            Total Imported
          </p>
          <p className="mt-1 text-3xl font-bold text-emerald-700 dark:text-emerald-300">{result.totalImported}</p>
        </div>
        <div className="rounded-2xl border border-amber-200 bg-amber-50 p-5 dark:border-amber-900/50 dark:bg-amber-950/30">
          <p className="text-xs font-medium uppercase tracking-wide text-amber-700 dark:text-amber-400">
            Total Skipped
          </p>
          <p className="mt-1 text-3xl font-bold text-amber-700 dark:text-amber-300">{result.totalSkipped}</p>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex rounded-full bg-slate-100 p-1 dark:bg-slate-800">
          <button
            onClick={() => setTab("imported")}
            className={`rounded-full px-4 py-1.5 text-sm font-medium transition ${
              tab === "imported"
                ? "bg-white text-slate-900 shadow-sm dark:bg-slate-700 dark:text-white"
                : "text-slate-500 dark:text-slate-400"
            }`}
          >
            Imported ({result.totalImported})
          </button>
          <button
            onClick={() => setTab("skipped")}
            className={`rounded-full px-4 py-1.5 text-sm font-medium transition ${
              tab === "skipped"
                ? "bg-white text-slate-900 shadow-sm dark:bg-slate-700 dark:text-white"
                : "text-slate-500 dark:text-slate-400"
            }`}
          >
            Skipped ({result.totalSkipped})
          </button>
        </div>

        <button
          onClick={() =>
            tab === "imported"
              ? downloadCsv("groweasy-imported-leads.csv", result.records as unknown as Record<string, string>[])
              : downloadCsv("groweasy-skipped-rows.csv", skippedRows)
          }
          className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm font-medium text-slate-600 transition hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
        >
          Download {tab === "imported" ? "imported" : "skipped"} CSV
        </button>
      </div>

      {tab === "imported" ? (
        <VirtualizedTable
          columns={RECORD_COLUMNS}
          rows={result.records as unknown as Record<string, string>[]}
          maxHeight={520}
          emptyMessage="No records were successfully imported."
        />
      ) : (
        <VirtualizedTable
          columns={skippedColumns}
          rows={skippedRows}
          maxHeight={520}
          emptyMessage="No rows were skipped."
        />
      )}
    </div>
  );
}
