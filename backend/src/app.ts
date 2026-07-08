import express from "express";
import cors from "cors";
import importRoutes from "./routes/import.routes";
import { errorHandler, notFoundHandler } from "./middleware/errorHandler";
import { MAX_ROWS_PER_UPLOAD } from "./controllers/import.controller";

const app = express();

const allowedOrigins = (process.env.CORS_ORIGIN || "http://localhost:3000")
  .split(",")
  .map((origin) => origin.trim());

app.use(cors({ origin: allowedOrigins }));
app.use(express.json());

app.get("/health", (_req, res) => {
  res.json({ status: "ok", limits: { maxRowsPerUpload: MAX_ROWS_PER_UPLOAD } });
});

app.use("/api/import", importRoutes);

app.use(notFoundHandler);
app.use(errorHandler);

export default app;
