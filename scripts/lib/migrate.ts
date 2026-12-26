import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import postgres from "postgres";

const MIGRATIONS_DIR = join(process.cwd(), "supabase", "migrations");

export async function runMigrations(databaseUrl: string): Promise<string[]> {
  const sql = postgres(databaseUrl, { max: 1, onnotice: () => {}, prepare: false });
  try {
    await sql`
      create table if not exists public.schema_migrations (
        name text primary key,
        applied_at timestamptz not null default now()
      )
    `;
    const files = (await readdir(MIGRATIONS_DIR)).filter((file) => file.endsWith(".sql")).sort();
    const applied = new Set(
      (await sql<{ name: string }[]>`select name from public.schema_migrations`).map(
        (row) => row.name,
      ),
    );
    const newlyApplied: string[] = [];
    for (const file of files) {
      if (applied.has(file)) continue;
      const content = await readFile(join(MIGRATIONS_DIR, file), "utf8");
      await sql.begin(async (tx) => {
        await tx.unsafe(content);
        await tx`insert into public.schema_migrations (name) values (${file})`;
      });
      newlyApplied.push(file);
    }
    return newlyApplied;
  } finally {
    await sql.end({ timeout: 5 });
  }
}

export async function resetSchema(databaseUrl: string): Promise<void> {
  const sql = postgres(databaseUrl, { max: 1, onnotice: () => {}, prepare: false });
  try {
    await sql.unsafe("drop schema if exists public cascade; create schema public;");
  } finally {
    await sql.end({ timeout: 5 });
  }
}
