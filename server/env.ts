export interface AppConfig {
  databaseUrl: string;
  appUrl: string;
  apiPort: number;
  nodeEnv: string;
  emailDelivery: "capture" | "brevo";
  brevoApiKey: string;
  emailFromAddress: string;
  emailFromName: string;
  devMail: boolean;
  demoResetToken: string;
}

interface DenoLike {
  env?: { get(key: string): string | undefined };
}

function envValue(name: string): string | undefined {
  const deno = (globalThis as { Deno?: DenoLike }).Deno;
  if (deno?.env) {
    try {
      const value = deno.env.get(name);
      if (value !== undefined) return value;
    } catch {
      // Variables non autorisées dans ce contexte : on retombe sur process.env.
    }
  }
  const proc = (globalThis as { process?: { env?: Record<string, string | undefined> } }).process;
  return proc?.env?.[name];
}

export function loadConfig(overrides: Partial<AppConfig> = {}): AppConfig {
  const nodeEnv = envValue("NODE_ENV") ?? "development";
  const emailDeliveryValue = envValue("EMAIL_DELIVERY");
  const emailDelivery: "capture" | "brevo" =
    emailDeliveryValue === "brevo" ? "brevo" : "capture";
  const config: AppConfig = {
    databaseUrl:
      envValue("DATABASE_URL") ?? "postgres://flowdesk:flowdesk@127.0.0.1:55432/flowdesk",
    appUrl: envValue("APP_URL") ?? "http://localhost:5173",
    apiPort: Number(envValue("API_PORT") ?? "8787"),
    nodeEnv,
    emailDelivery,
    brevoApiKey: envValue("BREVO_API_KEY") ?? "",
    emailFromAddress: envValue("EMAIL_FROM_ADDRESS") ?? "no-reply@flowdesk.local",
    emailFromName: envValue("EMAIL_FROM_NAME") ?? "FlowDesk",
    devMail: envValue("DEV_MAIL") ? envValue("DEV_MAIL") === "true" : nodeEnv !== "production",
    demoResetToken: envValue("DEMO_RESET_TOKEN") ?? "",
    ...overrides,
  };
  return config;
}
