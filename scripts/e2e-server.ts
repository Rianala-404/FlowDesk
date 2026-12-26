import { spawn } from "node:child_process";
import { rmSync } from "node:fs";
import { join } from "node:path";
import { resetSchema, runMigrations } from "./lib/migrate";
import { postgresUrl, startEmbeddedPostgres } from "./lib/postgres";
import { seedDemoOrganization } from "../server/seed";

const DB_PORT = 55435;
const API_PORT = 8788;
const WEB_PORT = 5173;
const databaseUrl = postgresUrl(DB_PORT, "flowdesk_e2e");

async function waitFor(url: string, attempts = 120): Promise<void> {
  for (let index = 0; index < attempts; index += 1) {
    try {
      const response = await fetch(url);
      if (response.ok) return;
    } catch {
      // Le service n'écoute pas encore.
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  throw new Error(`Service indisponible : ${url}`);
}

async function main(): Promise<void> {
  const dataDir = join(process.cwd(), ".data", "e2e-postgres");
  rmSync(dataDir, { recursive: true, force: true });
  const postgres = await startEmbeddedPostgres({
    dataDir,
    port: DB_PORT,
    database: "flowdesk_e2e",
    persistent: true,
  });
  await resetSchema(databaseUrl);
  await runMigrations(databaseUrl);
  await seedDemoOrganization(databaseUrl);

  const env = {
    ...process.env,
    DATABASE_URL: databaseUrl,
    API_PORT: String(API_PORT),
    APP_URL: `http://localhost:${WEB_PORT}`,
    DEV_MAIL: "true",
    EMAIL_DELIVERY: "capture",
    DEMO_RESET_TOKEN: "e2e-reset-token",
    NODE_ENV: "test",
    API_PROXY_TARGET: `http://127.0.0.1:${API_PORT}`,
  };

  const api = spawn("pnpm", ["exec", "tsx", "server/dev.ts"], { env, stdio: "inherit" });
  await waitFor(`http://127.0.0.1:${API_PORT}/api/health`);

  const web = spawn("pnpm", ["exec", "vite", "--port", String(WEB_PORT), "--strictPort"], {
    env,
    stdio: "inherit",
  });
  await waitFor(`http://localhost:${WEB_PORT}/`);
  console.log("Stack E2E prête.");

  let stopping = false;
  const shutdown = async (): Promise<void> => {
    if (stopping) return;
    stopping = true;
    api.kill("SIGTERM");
    web.kill("SIGTERM");
    try {
      await postgres.stop();
    } finally {
      process.exit(0);
    }
  };
  process.on("SIGINT", () => void shutdown());
  process.on("SIGTERM", () => void shutdown());
  setInterval(() => {}, 60_000);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
