import { rmSync } from "node:fs";
import { join } from "node:path";
import { runMigrations } from "../../scripts/lib/migrate";
import { postgresUrl, startEmbeddedPostgres } from "../../scripts/lib/postgres";

export default async function globalSetup(): Promise<() => Promise<void>> {
  const dataDir = join(process.cwd(), ".data", "test-postgres");
  rmSync(dataDir, { recursive: true, force: true });
  const handle = await startEmbeddedPostgres({
    dataDir,
    port: 55433,
    database: "flowdesk_test",
    persistent: true,
  });
  await runMigrations(postgresUrl(55433, "flowdesk_test"));
  return async () => {
    await handle.stop();
    rmSync(dataDir, { recursive: true, force: true });
  };
}
