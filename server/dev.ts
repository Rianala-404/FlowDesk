import { serve } from "@hono/node-server";
import { loadLocalEnv } from "../scripts/lib/env-file";
import { createApp } from "./app";
import { createSql } from "./db";
import { loadConfig } from "./env";
import { processOutboxSafely } from "./emails";

loadLocalEnv();

const config = loadConfig();
const sql = createSql(config.databaseUrl);
const app = createApp({ sql, config });

const server = serve(
  {
    fetch: app.fetch,
    port: config.apiPort,
    hostname: "127.0.0.1",
  },
  (info) => {
    console.log(`API FlowDesk prête sur http://127.0.0.1:${info.port}`);
  },
);

const outboxTimer = setInterval(() => {
  void processOutboxSafely(sql, config);
}, 30_000);

async function shutdown(): Promise<void> {
  clearInterval(outboxTimer);
  server.close();
  await sql.end({ timeout: 5 });
  process.exit(0);
}

process.on("SIGINT", () => void shutdown());
process.on("SIGTERM", () => void shutdown());
