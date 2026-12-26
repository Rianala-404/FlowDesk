import { createApp } from "./app";
import { createSql, type Sql } from "./db";
import type { Deps } from "./deps";
import { processOutbox } from "./emails";
import { loadConfig } from "./env";
import { resetDemoOrganization } from "./seed";

interface WorkerEnv {
  DATABASE_URL?: string;
  APP_URL?: string;
  EMAIL_DELIVERY?: string;
  BREVO_API_KEY?: string;
  EMAIL_FROM_ADDRESS?: string;
  EMAIL_FROM_NAME?: string;
  DEMO_RESET_TOKEN?: string;
  [key: string]: unknown;
}

interface Runtime {
  signature: string;
  deps: Deps;
  sql: Sql;
  app: ReturnType<typeof createApp>;
}

let runtime: Runtime | null = null;

function readRuntime(env: WorkerEnv): Runtime {
  const signature = [
    env.DATABASE_URL,
    env.APP_URL,
    env.EMAIL_DELIVERY,
    env.BREVO_API_KEY,
    env.EMAIL_FROM_ADDRESS,
    env.EMAIL_FROM_NAME,
    env.DEMO_RESET_TOKEN,
  ].join("|");
  if (runtime && runtime.signature === signature) return runtime;
  if (!env.DATABASE_URL) {
    throw new Error("DATABASE_URL manquant dans la configuration du Worker.");
  }
  const config = loadConfig({
    databaseUrl: env.DATABASE_URL,
    appUrl: env.APP_URL ?? "https://flowdesk.pages.dev",
    nodeEnv: "production",
    emailDelivery: env.EMAIL_DELIVERY === "brevo" ? "brevo" : "capture",
    brevoApiKey: env.BREVO_API_KEY ?? "",
    emailFromAddress: env.EMAIL_FROM_ADDRESS ?? "no-reply@flowdesk.local",
    emailFromName: env.EMAIL_FROM_NAME ?? "FlowDesk",
    devMail: false,
    demoResetToken: env.DEMO_RESET_TOKEN ?? "",
  });
  const sql = createSql(config.databaseUrl, { max: 5 });
  const deps: Deps = { sql, config };
  runtime = { signature, deps, sql, app: createApp(deps) };
  return runtime;
}

export default {
  async fetch(request: Request, env: WorkerEnv): Promise<Response> {
    try {
      return await readRuntime(env).app.fetch(request);
    } catch (error) {
      console.error("Erreur Worker FlowDesk :", error);
      return Response.json(
        { error: { code: "SERVER_ERROR", message: "Le service est momentanément indisponible." } },
        { status: 500 },
      );
    }
  },

  async scheduled(event: { cron: string }, env: WorkerEnv): Promise<void> {
    const current = readRuntime(env);
    if (event.cron.startsWith("0 3 ")) {
      await resetDemoOrganization(current.deps);
    }
    await processOutbox(current.sql, current.deps.config);
  },
};
