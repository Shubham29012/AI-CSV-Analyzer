import { CsvPreview } from "@/lib/csv";
import { VirtualizedTable } from "./VirtualizedTable";

export function PreviewTable({ preview, fileName }: { preview: CsvPreview; fileName: string }) {
  const columns = preview.headers.map((header) => ({ key: header, label: header, width: 220 }));

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-semibold text-slate-800 dark:text-slate-100">{fileName}</h3>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {preview.rows.length.toLocaleString()} rows detected · {preview.headers.length} columns
          </p>
        </div>
        <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-medium text-slate-600 dark:bg-slate-800 dark:text-slate-300">
          No AI processing yet
        </span>
      </div>
      <VirtualizedTable columns={columns} rows={preview.rows} maxHeight={480} />
    </div>
  );
}
