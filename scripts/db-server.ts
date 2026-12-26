import net from "node:net";
import { join } from "node:path";
import { loadLocalEnv } from "./lib/env-file";
import { postgresUrl, startEmbeddedPostgres } from "./lib/postgres";

loadLocalEnv();

const port = Number(process.env.DEV_DB_PORT ?? 55432);
const dataDir = join(process.cwd(), ".data", "postgres");
const database = process.env.DEV_DB_NAME ?? "flowdesk";

function canConnect(): Promise<boolean> {
  return new Promise((resolve) => {
    const socket = net.connect({ host: "127.0.0.1", port }, () => {
      socket.end();
      resolve(true);
    });
    socket.on("error", () => resolve(false));
    socket.setTimeout(500, () => {
      socket.destroy();
      resolve(false);
    });
  });
}

function keepAlive(): void {
  setInterval(() => {}, 60_000);
}

async function main(): Promise<void> {
  if (await canConnect()) {
    console.log(`PostgreSQL local déjà disponible sur 127.0.0.1:${port}.`);
    keepAlive();
    return;
  }

  const handle = await startEmbeddedPostgres({ dataDir, port, database, persistent: true });
  console.log(`PostgreSQL local prêt : ${postgresUrl(port, database)}`);
  let stopping = false;
  const shutdown = async () => {
    if (stopping) return;
    stopping = true;
    try {
      await handle.stop();
    } finally {
      process.exit(0);
    }
  };
  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
  keepAlive();
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
