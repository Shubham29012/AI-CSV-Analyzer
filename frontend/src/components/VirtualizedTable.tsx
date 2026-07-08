"use client";

import { useMemo, useRef, useState } from "react";

export interface TableColumn {
  key: string;
  label: string;
  width?: number;
}

interface VirtualizedTableProps {
  columns: TableColumn[];
  rows: Record<string, string>[];
  maxHeight?: number;
  rowHeight?: number;
  emptyMessage?: string;
}

const DEFAULT_ROW_HEIGHT = 44;
const OVERSCAN = 8;

export function VirtualizedTable({
  columns,
  rows,
  maxHeight = 480,
  rowHeight = DEFAULT_ROW_HEIGHT,
  emptyMessage = "No rows to display.",
}: VirtualizedTableProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [scrollTop, setScrollTop] = useState(0);
  const [viewportHeight, setViewportHeight] = useState(maxHeight);

  const totalWidth = useMemo(() => columns.reduce((sum, c) => sum + (c.width ?? 200), 0), [columns]);
  const totalHeight = rows.length * rowHeight;

  const startIndex = Math.max(0, Math.floor(scrollTop / rowHeight) - OVERSCAN);
  const visibleCount = Math.ceil(viewportHeight / rowHeight) + OVERSCAN * 2;
  const endIndex = Math.min(rows.length, startIndex + visibleCount);
  const visibleRows = rows.slice(startIndex, endIndex);

  return (
    <div
      ref={containerRef}
      onScroll={(e) => {
        setScrollTop(e.currentTarget.scrollTop);
        if (viewportHeight !== e.currentTarget.clientHeight) {
          setViewportHeight(e.currentTarget.clientHeight);
        }
      }}
      className="w-full overflow-auto rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900"
      style={{ maxHeight }}
    >
      <div style={{ minWidth: totalWidth }}>
        <div
          role="row"
          className="sticky top-0 z-10 flex border-b border-slate-200 bg-slate-100/95 backdrop-blur dark:border-slate-800 dark:bg-slate-800/95"
        >
          {columns.map((col) => (
            <div
              key={col.key}
              role="columnheader"
              className="shrink-0 truncate px-4 py-3 text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-300"
              style={{ width: col.width ?? 200 }}
              title={col.label}
            >
              {col.label}
            </div>
          ))}
        </div>

        {rows.length === 0 ? (
          <div className="px-4 py-10 text-center text-sm text-slate-400 dark:text-slate-500">{emptyMessage}</div>
        ) : (
          <div style={{ height: totalHeight, position: "relative" }}>
            {visibleRows.map((row, i) => {
              const index = startIndex + i;
              return (
                <div
                  key={index}
                  role="row"
                  className={`absolute left-0 flex w-full items-center border-b border-slate-100 text-sm text-slate-700 dark:border-slate-800/70 dark:text-slate-200 ${
                    index % 2 === 0 ? "bg-white dark:bg-slate-900" : "bg-slate-50/60 dark:bg-slate-900/40"
                  }`}
                  style={{ top: index * rowHeight, height: rowHeight }}
                >
                  {columns.map((col) => (
                    <div
                      key={col.key}
                      role="cell"
                      className="shrink-0 truncate px-4"
                      style={{ width: col.width ?? 200 }}
                      title={row[col.key] ?? ""}
                    >
                      {row[col.key] || <span className="text-slate-300 dark:text-slate-600">—</span>}
                    </div>
                  ))}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
