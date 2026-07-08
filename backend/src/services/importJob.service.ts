import { EventEmitter } from "events";
import { randomUUID } from "crypto";
import { chunkArray, runWithConcurrency, withRetry } from "../utils/batch";
import { extractCrmBatch, isDailyQuotaExceeded, parseRetryAfterMs, BatchExtractionOutcome } from "./ai.service";
import { sanitizeExtractedRecord } from "./validation.service";
import { CrmRecord, ImportResult, SkippedRecord } from "../types/crm";

export class QuotaExceededError extends Error {
  retryAfterMs: number | null;

  constructor(message: string, retryAfterMs: number | null) {
    super(message);
    this.retryAfterMs = retryAfterMs;
  }
}

export type JobStatus = "pending" | "processing" | "completed" | "failed";
export type JobErrorCode = "quota_exceeded";

export interface JobProgressEvent {
  type: "progress" | "done" | "error";
  completedBatches: number;
  totalBatches: number;
  processedRows: number;
  totalRows: number;
  elapsedMs: number;
  estimatedRemainingMs: number | null;
  result?: ImportResult;
  message?: string;
  errorCode?: JobErrorCode;
  retryAfterMs?: number | null;
}

export interface ImportJob {
  id: string;
  status: JobStatus;
  totalRows: number;
  totalBatches: number;
  completedBatches: number;
  result: ImportResult | null;
  error: string | null;
  errorCode: JobErrorCode | null;
  retryAfterMs: number | null;
  emitter: EventEmitter;
  createdAt: number;
  startedAt: number | null;
}

const BATCH_SIZE = Number(process.env.BATCH_SIZE || 20);
const BATCH_CONCURRENCY = Number(process.env.BATCH_CONCURRENCY || 3);
const MAX_RETRIES = Number(process.env.MAX_RETRIES || 3);
const JOB_TTL_MS = 30 * 60 * 1000;

const jobs = new Map<string, ImportJob>();

export function getJob(jobId: string): ImportJob | undefined {
  return jobs.get(jobId);
}

function scheduleCleanup(jobId: string) {
  setTimeout(() => jobs.delete(jobId), JOB_TTL_MS).unref();
}

export function startImportJob(rows: Record<string, string>[]): ImportJob {
  const batches = chunkArray(rows, BATCH_SIZE);

  const job: ImportJob = {
    id: randomUUID(),
    status: "pending",
    totalRows: rows.length,
    totalBatches: batches.length,
    completedBatches: 0,
    result: null,
    error: null,
    errorCode: null,
    retryAfterMs: null,
    emitter: new EventEmitter(),
    createdAt: Date.now(),
    startedAt: null,
  };
  jobs.set(job.id, job);
  scheduleCleanup(job.id);

  processJob(job, batches).catch((error) => {
    job.status = "failed";
    job.error = error instanceof Error ? error.message : "Unknown error during import";
    if (error instanceof QuotaExceededError) {
      job.errorCode = "quota_exceeded";
      job.retryAfterMs = error.retryAfterMs;
    }
    emitProgress(job, "error", job.error);
  });

  return job;
}

/**
 * ETA is derived from the job's own observed throughput so far (elapsed time
 * divided by batches completed), not a fixed per-batch guess - this
 * self-corrects for whatever concurrency/model latency is actually in play.
 */
export function computeProgressTiming(job: ImportJob): { elapsedMs: number; estimatedRemainingMs: number | null } {
  const elapsedMs = job.startedAt ? Date.now() - job.startedAt : 0;

  if (job.status === "completed" || job.status === "failed") {
    return { elapsedMs, estimatedRemainingMs: 0 };
  }

  if (job.completedBatches === 0) {
    return { elapsedMs, estimatedRemainingMs: null };
  }

  const avgMsPerBatch = elapsedMs / job.completedBatches;
  const remainingBatches = job.totalBatches - job.completedBatches;
  return { elapsedMs, estimatedRemainingMs: Math.round(avgMsPerBatch * remainingBatches) };
}

export function buildProgressEvent(job: ImportJob, type: JobProgressEvent["type"], message?: string): JobProgressEvent {
  const { elapsedMs, estimatedRemainingMs } = computeProgressTiming(job);
  return {
    type,
    completedBatches: job.completedBatches,
    totalBatches: job.totalBatches,
    processedRows: Math.min(job.completedBatches * BATCH_SIZE, job.totalRows),
    totalRows: job.totalRows,
    elapsedMs,
    estimatedRemainingMs,
    result: type === "done" ? job.result ?? undefined : undefined,
    message,
    errorCode: job.errorCode ?? undefined,
    retryAfterMs: job.errorCode ? job.retryAfterMs : undefined,
  };
}

function emitProgress(job: ImportJob, type: JobProgressEvent["type"], message?: string) {
  job.emitter.emit("event", buildProgressEvent(job, type, message));
}

interface IndexedRecord {
  record: CrmRecord;
  rowIndex: number;
  sourceRow: Record<string, string>;
}

/**
 * Merges one AI batch response back onto its input rows. The AI is told every
 * row index must appear exactly once, but that's never enforced on its output,
 * so a row can come back twice (double-counted) or not at all (silently lost)
 * without this reconciliation.
 */
function reconcileOutcome(
  batch: Record<string, string>[],
  startIndex: number,
  outcome: BatchExtractionOutcome,
  records: IndexedRecord[],
  skipped: SkippedRecord[]
): void {
  const seen = new Set<number>();

  for (const raw of outcome.records) {
    const sourceIndex = (raw as { __sourceRowIndex?: number }).__sourceRowIndex ?? -1;
    if (sourceIndex < 0 || seen.has(sourceIndex)) continue;
    seen.add(sourceIndex);

    const sourceRow = batch[sourceIndex - startIndex] ?? {};
    const { record, reason } = sanitizeExtractedRecord(raw);
    if (record) {
      records.push({ record, rowIndex: sourceIndex, sourceRow });
    } else {
      skipped.push({ row: sourceRow, reason: reason || "Failed CRM validation", rowIndex: sourceIndex });
    }
  }

  for (const skip of outcome.skipped) {
    if (seen.has(skip.rowIndex)) continue;
    seen.add(skip.rowIndex);
    skipped.push({ row: batch[skip.rowIndex - startIndex] || {}, reason: skip.reason, rowIndex: skip.rowIndex });
  }

  for (let i = 0; i < batch.length; i++) {
    const absoluteIndex = startIndex + i;
    if (!seen.has(absoluteIndex)) {
      skipped.push({ row: batch[i], reason: "AI did not return a result for this row", rowIndex: absoluteIndex });
    }
  }
}

/**
 * Extracts a batch, retrying the whole batch first. If it keeps failing, splits
 * it in half and retries each half independently rather than skipping every row
 * in the batch outright - a transient/rate-limit failure on 20 rows shouldn't
 * cost 20 good leads when most of them would succeed on their own.
 *
 * A daily-quota 429 is the one failure mode this doesn't apply to: it won't
 * clear up until Groq's reset window, so every row/half-batch would just fail
 * the same way after burning through its own retries. That's fatal for the
 * whole job, not this one batch.
 */
async function extractRowsWithFallback(
  batch: Record<string, string>[],
  startIndex: number,
  records: IndexedRecord[],
  skipped: SkippedRecord[]
): Promise<void> {
  try {
    const outcome = await withRetry(
      () => extractCrmBatch(batch, startIndex),
      MAX_RETRIES,
      undefined,
      (error) => !isDailyQuotaExceeded(error)
    );
    reconcileOutcome(batch, startIndex, outcome, records, skipped);
  } catch (error) {
    if (isDailyQuotaExceeded(error)) {
      const rawMessage = error instanceof Error ? error.message : "";
      const retryAfterMs = parseRetryAfterMs(rawMessage);
      console.error(`Daily Groq token quota exceeded: ${rawMessage}`);
      throw new QuotaExceededError(
        retryAfterMs !== null
          ? `Free trial's daily AI quota is used up for now. Try again in ${formatRetryDelay(retryAfterMs)}.`
          : "Free trial's daily AI quota is used up for now. Please try again later.",
        retryAfterMs
      );
    }

    if (batch.length > 1) {
      const mid = Math.ceil(batch.length / 2);
      await extractRowsWithFallback(batch.slice(0, mid), startIndex, records, skipped);
      await extractRowsWithFallback(batch.slice(mid), startIndex + mid, records, skipped);
      return;
    }

    const message = error instanceof Error ? error.message : "AI extraction failed";
    console.error(`Row ${startIndex} failed permanently: ${message}`);
    skipped.push({
      row: batch[0] ?? {},
      reason: "Could not process this row automatically after multiple attempts",
      rowIndex: startIndex,
    });
  }
}

function formatRetryDelay(ms: number): string {
  const totalMinutes = Math.max(1, Math.round(ms / 60_000));
  if (totalMinutes < 60) return `${totalMinutes} minute${totalMinutes === 1 ? "" : "s"}`;
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  return minutes === 0 ? `${hours}h` : `${hours}h ${minutes}m`;
}

function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

function normalizePhone(phone: string): string {
  return phone.replace(/\D/g, "");
}

/**
 * Flags leads that share an email or phone with an already-accepted lead so
 * the same person doesn't land in the CRM twice from one file.
 */
function dedupeRecords(indexed: IndexedRecord[], skipped: SkippedRecord[]): CrmRecord[] {
  const sorted = [...indexed].sort((a, b) => a.rowIndex - b.rowIndex);
  const seenByEmail = new Map<string, number>();
  const seenByPhone = new Map<string, number>();
  const finalRecords: CrmRecord[] = [];

  for (const { record, rowIndex, sourceRow } of sorted) {
    const emailKey = normalizeEmail(record.email);
    const phoneKey = normalizePhone(record.mobile_without_country_code);
    const dupByEmail = emailKey ? seenByEmail.get(emailKey) : undefined;
    const dupByPhone = phoneKey ? seenByPhone.get(phoneKey) : undefined;
    const dupRow = dupByEmail ?? dupByPhone;

    if (dupRow !== undefined) {
      skipped.push({
        row: sourceRow,
        reason: `Duplicate of row ${dupRow + 1} (matching ${dupByEmail !== undefined ? "email" : "phone number"})`,
        rowIndex,
      });
      continue;
    }

    if (emailKey) seenByEmail.set(emailKey, rowIndex);
    if (phoneKey) seenByPhone.set(phoneKey, rowIndex);
    finalRecords.push(record);
  }

  return finalRecords;
}

async function processJob(job: ImportJob, batches: Record<string, string>[][]): Promise<void> {
  job.status = "processing";
  job.startedAt = Date.now();

  if (job.totalRows === 0) {
    job.result = { records: [], skipped: [], totalImported: 0, totalSkipped: 0 };
    job.status = "completed";
    emitProgress(job, "done");
    return;
  }

  const records: IndexedRecord[] = [];
  const skipped: SkippedRecord[] = [];

  let rowOffset = 0;
  const offsets = batches.map((batch) => {
    const offset = rowOffset;
    rowOffset += batch.length;
    return offset;
  });

  await runWithConcurrency(batches, BATCH_CONCURRENCY, async (batch, batchIndex) => {
    const startIndex = offsets[batchIndex];
    await extractRowsWithFallback(batch, startIndex, records, skipped);
    job.completedBatches += 1;
    emitProgress(job, "progress");
  });

  const finalRecords = dedupeRecords(records, skipped);
  skipped.sort((a, b) => a.rowIndex - b.rowIndex);

  job.result = {
    records: finalRecords,
    skipped,
    totalImported: finalRecords.length,
    totalSkipped: skipped.length,
  };
  job.status = "completed";
  emitProgress(job, "done");
}
