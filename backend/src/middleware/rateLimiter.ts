import rateLimit from "express-rate-limit";

const WINDOW_MS = Number(process.env.UPLOAD_RATE_LIMIT_WINDOW_MS || 60 * 60 * 1000);
const MAX_UPLOADS = Number(process.env.UPLOAD_RATE_LIMIT_MAX || 5);
const WINDOW_MINUTES = Math.round(WINDOW_MS / 60_000);

export const uploadRateLimiter = rateLimit({
  windowMs: WINDOW_MS,
  max: MAX_UPLOADS,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    error: `Too many imports from this device. Free trial is limited to ${MAX_UPLOADS} uploads per ${WINDOW_MINUTES} minutes - please try again later.`,
  },
});
