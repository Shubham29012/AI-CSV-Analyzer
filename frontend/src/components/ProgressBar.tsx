"use client";

import { useEffect, useRef, useState } from "react";
import { formatDuration, formatRate } from "@/lib/format";

export function ProgressBar({
  completedBatches,
  totalBatches,
  processedRows,
  totalRows,
  elapsedMs,
  estimatedRemainingMs,
}: {
  completedBatches: number;
  totalBatches: number;
  processedRows: number;
  totalRows: number;
  elapsedMs: number;
  estimatedRemainingMs: number | null;
}) {
  const percent = totalBatches > 0 ? Math.min(100, Math.round((completedBatches / totalBatches) * 100)) : 0;

  // The server only reports elapsed/remaining once per completed batch. Ticking
  // a local clock between updates keeps the numbers moving instead of looking frozen.
  const anchorRef = useRef({ elapsedMs, estimatedRemainingMs, receivedAt: Date.now() });
  const [, forceTick] = useState(0);

  useEffect(() => {
    anchorRef.current = { elapsedMs, estimatedRemainingMs, receivedAt: Date.now() };
  }, [elapsedMs, estimatedRemainingMs]);

  useEffect(() => {
    const id = setInterval(() => forceTick((t) => t + 1), 1000);
    return () => clearInterval(id);
  }, []);

  const sinceUpdateMs = Date.now() - anchorRef.current.receivedAt;
  const liveElapsedMs = anchorRef.current.elapsedMs + sinceUpdateMs;
  const liveRemainingMs =
    anchorRef.current.estimatedRemainingMs === null ? null : Math.max(0, anchorRef.current.estimatedRemainingMs - sinceUpdateMs);
  const rowsPerMinute = liveElapsedMs > 0 ? (processedRows / liveElapsedMs) * 60_000 : 0;

  return (
    <div className="w-full space-y-6 rounded-2xl border border-slate-200 bg-white p-8 shadow-sm dark:border-slate-800 dark:bg-slate-900">
      <div className="flex items-center gap-4">
        <div className="relative flex h-12 w-12 shrink-0 items-center justify-center">
          <span className="absolute inset-0 animate-pulse-ring rounded-full bg-brand-100 dark:bg-brand-900/40" />
          <div className="relative h-9 w-9 animate-spin rounded-full border-[3px] border-brand-200 border-t-brand-500 dark:border-slate-700 dark:border-t-brand-400" />
        </div>
        <div className="min-w-0 flex-1">
          <p className="truncate text-base font-semibold text-slate-800 dark:text-slate-100">
            AI is mapping your leads to the CRM format…
          </p>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Batch {Math.min(completedBatches + 1, totalBatches)} of {totalBatches} · {processedRows.toLocaleString()}{" "}
            / {totalRows.toLocaleString()} rows processed
          </p>
        </div>
        <div className="shrink-0 text-right">
          <p className="text-2xl font-bold tabular-nums text-slate-900 dark:text-white">{percent}%</p>
        </div>
      </div>

      <div className="relative h-2.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
        <div
          className="relative h-full overflow-hidden rounded-full bg-gradient-to-r from-brand-400 to-brand-600 transition-all duration-500 ease-out"
          style={{ width: `${percent}%` }}
        >
          <span className="absolute inset-y-0 left-0 w-1/3 animate-shimmer bg-gradient-to-r from-transparent via-white/40 to-transparent" />
        </div>
      </div>

      <div className="grid grid-cols-3 gap-3">
        <StatTile label="Elapsed" value={formatDuration(liveElapsedMs)} />
        <StatTile
          label="Est. time left"
          value={liveRemainingMs === null ? "Calculating…" : formatDuration(liveRemainingMs)}
          emphasize
        />
        <StatTile label="Speed" value={formatRate(rowsPerMinute)} />
      </div>
    </div>
  );
}

function StatTile({ label, value, emphasize }: { label: string; value: string; emphasize?: boolean }) {
  return (
    <div
      className={`rounded-xl border px-4 py-3 text-center ${
        emphasize
          ? "border-brand-200 bg-brand-50 dark:border-brand-900/50 dark:bg-brand-900/20"
          : "border-slate-200 bg-slate-50 dark:border-slate-800 dark:bg-slate-800/50"
      }`}
    >
      <p
        className={`text-sm font-semibold tabular-nums ${
          emphasize ? "text-brand-700 dark:text-brand-300" : "text-slate-800 dark:text-slate-100"
        }`}
      >
        {value}
      </p>
      <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">{label}</p>
    </div>
  );
}
