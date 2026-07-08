import "dotenv/config";
import app from "./app";
import { watchEnvFile } from "./utils/envReload";

watchEnvFile();

const PORT = Number(process.env.PORT) || 4000;

const server = app.listen(PORT, () => {
  console.log(`GrowEasy CSV importer backend listening on port ${PORT}`);
});

function shutdown(signal: string) {
  console.log(`${signal} received, shutting down...`);
  server.close(() => process.exit(0));
  // Force-exit if something (e.g. an open SSE connection) keeps the event loop alive.
  setTimeout(() => process.exit(1), 3000).unref();
}

process.on("SIGINT", () => shutdown("SIGINT"));
process.on("SIGTERM", () => shutdown("SIGTERM"));
