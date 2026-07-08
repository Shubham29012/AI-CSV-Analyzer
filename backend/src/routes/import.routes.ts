import { Router } from "express";
import { csvUpload } from "../middleware/upload";
import { uploadRateLimiter } from "../middleware/rateLimiter";
import { getJobStatus, streamJobProgress, uploadCsv } from "../controllers/import.controller";

const router = Router();

router.post("/", uploadRateLimiter, csvUpload.single("file"), uploadCsv);
router.get("/:jobId", getJobStatus);
router.get("/:jobId/stream", streamJobProgress);

export default router;
