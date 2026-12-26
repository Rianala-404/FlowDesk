import { existsSync, mkdirSync } from "node:fs";
import { dirname } from "node:path";
import EmbeddedPostgres from "embedded-postgres";

export interface EmbeddedPostgresHandle {
  pg: EmbeddedPostgres;
  stop: () => Promise<void>;
}

export interface StartOptions {
  dataDir: string;
  port: number;
  database: string;
  persistent?: boolean;
}

export async function startEmbeddedPostgres(
  options: StartOptions,
): Promise<EmbeddedPostgresHandle> {
  const { dataDir, port, database } = options;
  const persistent = options.persistent ?? true;
  if (!existsSync(dataDir)) mkdirSync(dataDir, { recursive: true });
  mkdirSync(dirname(dataDir), { recursive: true });

  const pg = new EmbeddedPostgres({
    databaseDir: dataDir,
    user: "flowdesk",
    password: "flowdesk",
    port,
    persistent,
    autoRehydrateSymlinks: true,
  });

  if (!existsSync(`${dataDir}/PG_VERSION`)) {
    await pg.initialise();
  }
  await pg.start();

  const client = pg.getPgClient("postgres");
  await client.connect();
  try {
    const existing = await client.query("select 1 from pg_database where datname = $1", [database]);
    if (existing.rowCount === 0) {
      await pg.createDatabase(database);
    }
  } finally {
    await client.end();
  }

  return {
    pg,
    stop: async () => {
      await pg.stop();
    },
  };
}

export function postgresUrl(port: number, database: string): string {
  return `postgres://flowdesk:flowdesk@127.0.0.1:${port}/${database}`;
}
