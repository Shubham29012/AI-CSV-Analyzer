import fs from "fs";
import path from "path";
import dotenv from "dotenv";

/**
 * Dev/prod file watchers (nodemon, ts-node-dev, tsx watch) ignore dotfiles by
 * default, so editing .env never triggers a restart - the server just keeps
 * running with whatever values it loaded at boot. Watching it ourselves means
 * a rotated key (or any other var) takes effect on the next request instead
 * of requiring someone to notice and manually restart the process.
 */
export function watchEnvFile(): void {
  const envPath = path.resolve(process.cwd(), ".env");
  if (!fs.existsSync(envPath)) return;

  let debounce: NodeJS.Timeout | null = null;

  fs.watch(envPath, () => {
    if (debounce) clearTimeout(debounce);
    debounce = setTimeout(() => {
      const result = dotenv.config({ path: envPath, override: true });
      if (result.error) {
        console.error("Failed to reload .env:", result.error.message);
      } else {
        console.log(".env changed - reloaded environment variables.");
      }
    }, 200);
  });
}
