import { loadLocalEnv } from "./lib/env-file";
import { resetSchema, runMigrations } from "./lib/migrate";

loadLocalEnv();

const command = process.argv[2];
const databaseUrl =
  process.env.DATABASE_URL ??
  `postgres://flowdesk:flowdesk@127.0.0.1:${process.env.DEV_DB_PORT ?? "55432"}/${process.env.DEV_DB_NAME ?? "flowdesk"}`;

async function main(): Promise<void> {
  switch (command) {
    case "migrate": {
      const applied = await runMigrations(databaseUrl);
      if (applied.length === 0) console.log("Base déjà à jour.");
      else console.log(`Migrations appliquées : ${applied.join(", ")}`);
      break;
    }
    case "reset": {
      await resetSchema(databaseUrl);
      const applied = await runMigrations(databaseUrl);
      console.log(`Schéma réinitialisé (${applied.length} migration(s)).`);
      break;
    }
    case "seed": {
      const { seedDemoOrganization } = await import("../server/seed");
      const result = await seedDemoOrganization(databaseUrl);
      console.log(
        `Démo prête : espace « ${result.organizationName} », ${result.requests} demandes.`,
      );
      break;
    }
    default: {
      console.error("Usage : tsx scripts/db.ts <migrate|reset|seed>");
      process.exitCode = 1;
    }
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
