import { Request, Response } from "express";
import { parseCsvBuffer } from "../services/csvParser.service";
import { buildProgressEvent, computeProgressTiming, getJob, startImportJob } from "../services/importJob.service";
import { ApiError } from "../middleware/errorHandler";

export const MAX_ROWS_PER_UPLOAD = Number(process.env.MAX_ROWS_PER_UPLOAD || 70);

export function uploadCsv(req: Request, res: Response) {
  if (!req.file) {
    throw new ApiError(400, "No CSV file uploaded. Attach it under the 'file' field.");
  }

  const { rows } = parseCsvBuffer(req.file.buffer);

  if (rows.length === 0) {
    throw new ApiError(400, "The uploaded CSV has no data rows to import.");
  }

  if (rows.length > MAX_ROWS_PER_UPLOAD) {
    throw new ApiError(
      400,
      `This is a free trial - imports are limited to ${MAX_ROWS_PER_UPLOAD} rows per file. Your file has ${rows.length} rows.`
    );
  }

  const job = startImportJob(rows);

  res.status(202).json({
    jobId: job.id,
    totalRows: job.totalRows,
    totalBatches: job.totalBatches,
  });
}

export function getJobStatus(req: Request, res: Response) {
  const job = getJob(req.params.jobId);
  if (!job) {
    throw new ApiError(404, "Import job not found or has expired.");
  }

  const { elapsedMs, estimatedRemainingMs } = computeProgressTiming(job);

  res.json({
    jobId: job.id,
    status: job.status,
    totalRows: job.totalRows,
    totalBatches: job.totalBatches,
    completedBatches: job.completedBatches,
    elapsedMs,
    estimatedRemainingMs,
    result: job.result,
    error: job.error,
    errorCode: job.errorCode,
    retryAfterMs: job.errorCode ? job.retryAfterMs : null,
  });
}

export function streamJobProgress(req: Request, res: Response) {
  const job = getJob(req.params.jobId);
  if (!job) {
    throw new ApiError(404, "Import job not found or has expired.");
  }

  res.writeHead(200, {
    "Content-Type": "text/event-stream",
    "Cache-Control": "no-cache",
    Connection: "keep-alive",
  });

  const send = (event: unknown) => {
    res.write(`data: ${JSON.stringify(event)}\n\n`);
  };

  send(buildProgressEvent(job, "progress"));

  if (job.status === "completed" || job.status === "failed") {
    send(buildProgressEvent(job, job.status === "completed" ? "done" : "error", job.error ?? undefined));
    res.end();
    return;
  }

  const listener = (event: unknown) => {
    send(event);
    const typedEvent = event as { type: string };
    if (typedEvent.type === "done" || typedEvent.type === "error") {
      job.emitter.off("event", listener);
      res.end();
    }
  };

  job.emitter.on("event", listener);

  req.on("close", () => {
    job.emitter.off("event", listener);
  });
}
