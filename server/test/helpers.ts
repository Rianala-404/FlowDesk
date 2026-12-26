import type { Hono } from "hono";
import type { AuthSessionResponse, MeResponse } from "../../shared/api";
import { createApp } from "../app";
import type { AppEnv } from "../auth";
import { createSql, type Sql } from "../db";
import type { Deps } from "../deps";
import { loadConfig, type AppConfig } from "../env";

export const TEST_DATABASE_URL = "postgres://flowdesk:flowdesk@127.0.0.1:55433/flowdesk_test";

export interface TestContext {
  deps: Deps;
  app: Hono<AppEnv>;
  sql: Sql;
}

export function createTestContext(overrides: Partial<AppConfig> = {}): TestContext {
  const config = loadConfig({
    databaseUrl: TEST_DATABASE_URL,
    appUrl: "http://localhost:5173",
    nodeEnv: "test",
    emailDelivery: "capture",
    devMail: true,
    demoResetToken: "test-reset-token",
    brevoApiKey: "",
    ...overrides,
  });
  const sql = createSql(TEST_DATABASE_URL, { max: 4 });
  const deps: Deps = { sql, config };
  return { deps, app: createApp(deps), sql };
}

export async function resetTestDb(sql: Sql): Promise<void> {
  await sql.unsafe(`
    truncate table
      public.request_events, public.notifications, public.attachments, public.request_tasks,
      public.requests, public.reference_counters, public.process_versions, public.processes,
      public.invitations, public.email_tokens, public.roles, public.membership_roles,
      public.memberships, public.sessions, public.sandbox_sessions, public.users,
      public.organizations, public.email_outbox
    restart identity cascade
  `);
}

export interface ApiResponse<T = any> {
  status: number;
  data: T;
  headers: Headers;
}

export interface RequestOptions {
  token?: string;
  body?: unknown;
  headers?: Record<string, string>;
  formData?: FormData;
}

export async function api<T = any>(
  app: Hono<AppEnv>,
  method: string,
  path: string,
  options: RequestOptions = {},
): Promise<ApiResponse<T>> {
  const headers: Record<string, string> = { ...(options.headers ?? {}) };
  if (options.token) headers.authorization = `Bearer ${options.token}`;
  let body: BodyInit | undefined;
  if (options.formData) {
    body = options.formData;
  } else if (options.body !== undefined) {
    headers["content-type"] = "application/json";
    body = JSON.stringify(options.body);
  }
  const response = await app.request(path, { method, headers, body });
  const text = await response.text();
  let data: unknown = null;
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = text;
    }
  }
  return { status: response.status, data: data as T, headers: response.headers };
}

export function extractTokenFromLatestEmail(sql: Sql, email: string): Promise<string> {
  return (async () => {
    const rows = await sql<{ text: string }[]>`
      select text from public.email_outbox
      where lower(to_email) = lower(${email})
      order by created_at desc, id desc
      limit 1
    `;
    const text = rows[0]?.text ?? "";
    const match = /(?:[?&]token=|\/invitation\/)([A-Za-z0-9_-]+)/.exec(text);
    if (!match) throw new Error(`Aucun jeton trouvé dans l’e-mail pour ${email}`);
    return match[1]!;
  })();
}

export interface SignedUp extends AuthSessionResponse {
  email: string;
  password: string;
}

export async function signupVerified(
  ctx: TestContext,
  input: { name: string; email: string; password?: string; organizationName: string },
): Promise<SignedUp> {
  const password = input.password ?? "MotDePasse123";
  const signup = await api(ctx.app, "POST", "/api/auth/signup", {
    body: {
      name: input.name,
      email: input.email,
      password,
      organizationName: input.organizationName,
    },
  });
  if (signup.status !== 201) {
    throw new Error(`Inscription échouée : ${signup.status} ${JSON.stringify(signup.data)}`);
  }
  const token = await extractTokenFromLatestEmail(ctx.sql, input.email);
  const verified = await api<AuthSessionResponse>(ctx.app, "POST", "/api/auth/verify-email", {
    body: { token },
  });
  if (verified.status !== 200) {
    throw new Error(`Vérification échouée : ${verified.status} ${JSON.stringify(verified.data)}`);
  }
  return { ...verified.data, email: input.email, password };
}

export interface SandboxSession {
  token: string;
  me: MeResponse;
  personas: Record<"aina" | "rado" | "fanja" | "hery", string>;
}

export async function openSandbox(ctx: TestContext): Promise<SandboxSession> {
  const session = await api<{ token: string }>(ctx.app, "POST", "/api/sandbox/session");
  if (session.status !== 201) {
    throw new Error(`Sandbox indisponible : ${session.status} ${JSON.stringify(session.data)}`);
  }
  const me = await api<MeResponse>(ctx.app, "GET", "/api/auth/me", { token: session.data.token });
  if (me.status !== 200) throw new Error(`Me sandbox échoué : ${JSON.stringify(me.data)}`);
  const personas = Object.fromEntries(
    me.data.personas.map((persona) => [
      persona.name.split(" ")[0]!.toLowerCase(),
      persona.membershipId,
    ]),
  ) as SandboxSession["personas"];
  return { token: session.data.token, me: me.data, personas };
}

export function personaHeaders(
  sandbox: SandboxSession,
  persona: keyof SandboxSession["personas"],
): {
  token: string;
  headers: Record<string, string>;
} {
  return { token: sandbox.token, headers: { "x-sandbox-persona": sandbox.personas[persona] } };
}

export const SAMPLE_PDF_BYTES = new TextEncoder().encode(
  "%PDF-1.4\n1 0 obj << /Type /Catalog >> endobj\ntrailer << /Root 1 0 R >>\n%%EOF\n",
);

export function pdfFile(name = "justificatif.pdf"): File {
  return new File([SAMPLE_PDF_BYTES], name, { type: "application/pdf" });
}
