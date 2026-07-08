import { ImportStep } from "@/lib/types";

const STEPS: { key: ImportStep; label: string }[] = [
  { key: "upload", label: "Upload CSV" },
  { key: "preview", label: "Preview" },
  { key: "processing", label: "AI Processing" },
  { key: "results", label: "Results" },
];

export function StepIndicator({ current }: { current: ImportStep }) {
  const currentIndex = STEPS.findIndex((s) => s.key === current);

  return (
    <ol className="flex flex-wrap items-center gap-2 sm:gap-4">
      {STEPS.map((step, index) => {
        const isDone = index < currentIndex;
        const isActive = index === currentIndex;
        return (
          <li key={step.key} className="flex items-center gap-2">
            <span
              className={`flex h-7 w-7 items-center justify-center rounded-full text-xs font-semibold transition ${
                isDone
                  ? "bg-brand-500 text-white"
                  : isActive
                    ? "bg-brand-100 text-brand-700 ring-2 ring-brand-500 dark:bg-brand-900/40 dark:text-brand-300"
                    : "bg-slate-200 text-slate-500 dark:bg-slate-800 dark:text-slate-400"
              }`}
            >
              {isDone ? "✓" : index + 1}
            </span>
            <span
              className={`text-sm font-medium ${
                isActive ? "text-slate-900 dark:text-slate-100" : "text-slate-500 dark:text-slate-400"
              }`}
            >
              {step.label}
            </span>
            {index < STEPS.length - 1 && (
              <span
                className={`ml-1 hidden h-px w-6 transition-colors sm:block ${
                  isDone ? "bg-brand-400 dark:bg-brand-500" : "bg-slate-300 dark:bg-slate-700"
                }`}
              />
            )}
          </li>
        );
      })}
    </ol>
  );
}
