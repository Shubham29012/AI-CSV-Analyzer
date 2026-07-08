export function formatDuration(ms: number): string {
  const totalSeconds = Math.max(0, Math.round(ms / 1000));
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;

  if (hours > 0) return `${hours}h ${minutes.toString().padStart(2, "0")}m`;
  if (minutes === 0) return `${seconds}s`;
  return `${minutes}m ${seconds.toString().padStart(2, "0")}s`;
}

export function formatRate(rowsPerMinute: number): string {
  if (!Number.isFinite(rowsPerMinute) || rowsPerMinute <= 0) return "–";
  return `${Math.round(rowsPerMinute).toLocaleString()} rows/min`;
}
