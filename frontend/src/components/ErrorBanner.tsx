"use client";

import { useEffect, useRef, useState } from "react";
import { formatDuration } from "@/lib/format";
import { JobErrorCode } from "@/lib/types";

export function ErrorBanner({
  message,
  errorCode,
  retryAfterMs,
}: {
  message: string;
  errorCode?: JobErrorCode | null;
  retryAfterMs?: number | null;
}) {
  const isQuotaExceeded = errorCode === "quota_exceeded";

  // Ticks the countdown down locally between renders instead of freezing at
  // whatever value the server last reported it at.
  const anchorRef = useRef({ retryAfterMs: retryAfterMs ?? null, receivedAt: Date.now() });
  const [, forceTick] = useState(0);

  useEffect(() => {
    anchorRef.current = { retryAfterMs: retryAfterMs ?? null, receivedAt: Date.now() };
  }, [retryAfterMs]);

  useEffect(() => {
    if (!isQuotaExceeded || anchorRef.current.retryAfterMs === null) return;
    const id = setInterval(() => forceTick((t) => t + 1), 1000);
    return () => clearInterval(id);
  }, [isQuotaExceeded]);

  if (!isQuotaExceeded) {
    return (
      <div
        role="alert"
        className="mb-6 flex items-start justify-between gap-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-900/50 dark:bg-red-950/30 dark:text-red-300"
      >
        <span>{message}</span>
      </div>
    );
  }

  const sinceUpdateMs = Date.now() - anchorRef.current.receivedAt;
  const liveRemainingMs =
    anchorRef.current.retryAfterMs === null ? null : Math.max(0, anchorRef.current.retryAfterMs - sinceUpdateMs);

  return (
    <div
      role="alert"
      className="mb-6 flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800 dark:border-amber-900/50 dark:bg-amber-900/20 dark:text-amber-200"
    >
      <svg
        xmlns="http://www.w3.org/2000/svg"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth={1.8}
        className="mt-0.5 h-5 w-5 shrink-0"
      >
        <path strokeLinecap="round" strokeLinejoin="round" d="M12 6v6l4 2m6-2a10 10 0 1 1-20 0 10 10 0 0 1 20 0Z" />
      </svg>
      <div>
        <p className="font-semibold">Free trial&apos;s daily AI quota is used up</p>
        <p className="mt-0.5 text-amber-700 dark:text-amber-300/90">
          {liveRemainingMs !== null && liveRemainingMs > 0 ? (
            <>
              Try again in <span className="font-semibold tabular-nums">{formatDuration(liveRemainingMs)}</span>.
            </>
          ) : (
            "You should be able to try again now."
          )}
        </p>
      </div>
    </div>
  );
}
