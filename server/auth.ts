import type { Context, MiddlewareHandler } from "hono";
import type { MeResponse, SandboxPersona } from "../shared/api";
import type { Sql } from "./db";
import { ApiError } from "./errors";
import { sha256Hex } from "./security";

export interface AuthContext {
  kind: "user" | "sandbox";
  sessionId: string;
  tokenHash: string;
  user: { id: string; email: string; name: string };
  membership: {
    id: string;
    organizationId: string;
    isAdmin: boolean;
    managerId: string | null;
    roleIds: string[];
    roleNames: string[];
  };
  org: { id: string; name: string; isDemo: boolean };
  personas: SandboxPersona[];
}

export interface AppEnv {
  Variables: {
    auth: AuthContext;
  };
}

export type AppContext = Context<AppEnv>;
export type AppMiddleware = MiddlewareHandler<AppEnv>;

export function getAuth(c: AppContext): AuthContext {
  return c.get("auth");
}

export function meFromAuth(auth: AuthContext): MeResponse {
  return {
    user: { id: auth.user.id, email: auth.user.email, name: auth.user.name },
    membership: {
      id: auth.membership.id,
      organizationId: auth.org.id,
      organizationName: auth.org.name,
      isAdmin: auth.membership.isAdmin,
      roleIds: auth.membership.roleIds,
      roleNames: auth.membership.roleNames,
      managerId: auth.membership.managerId,
      isDemo: auth.org.isDemo,
      sandbox: auth.kind === "sandbox",
    },
    personas: auth.personas,
  };
}

export function requireAdmin(auth: AuthContext): void {
  if (!auth.membership.isAdmin) {
    throw new ApiError(
      403,
      "FORBIDDEN",
      "Cette action est réservée aux administrateurs de l’espace.",
    );
  }
}

export function requireUserAccount(auth: AuthContext): void {
  if (auth.kind !== "user") {
    throw new ApiError(
      403,
      "SANDBOX_FORBIDDEN",
      "Cette action n’est pas disponible dans la démonstration.",
    );
  }
}

interface SessionRow {
  session_id: string;
  expires_at: string | Date;
  user_id: string;
  email: string;
  name: string;
  email_verified_at: string | Date | null;
  membership_id: string | null;
  organization_id: string | null;
  is_admin: boolean | null;
  manager_id: string | null;
  membership_status: string | null;
  organization_name: string | null;
  is_demo: boolean | null;
}

async function loadRoles(
  sql: Sql,
  membershipId: string,
): Promise<{ ids: string[]; names: string[] }> {
  const rows = await sql<{ id: string; name: string }[]>`
    select r.id, r.name
    from public.membership_roles mr
    join public.roles r on r.id = mr.role_id
    where mr.membership_id = ${membershipId} and r.archived_at is null
    order by r.name asc
  `;
  return { ids: rows.map((row) => row.id), names: rows.map((row) => row.name) };
}

async function resolveSandbox(
  sql: Sql,
  tokenHash: string,
  sessionId: string,
  requestedPersona: string | null,
): Promise<AuthContext> {
  const orgs = await sql<{ id: string; name: string }[]>`
    select id, name from public.organizations where is_demo = true order by created_at asc limit 1
  `;
  const org = orgs[0];
  if (!org) {
    throw new ApiError(
      401,
      "SANDBOX_UNAVAILABLE",
      "La démonstration est en cours de préparation. Réessayez dans un instant.",
    );
  }
  const personaRows = await sql<
    {
      membership_id: string;
      user_id: string;
      name: string;
      email: string;
      is_admin: boolean;
      manager_id: string | null;
    }[]
  >`
    select m.id as membership_id, u.id as user_id, u.name, u.email, m.is_admin, m.manager_id
    from public.memberships m
    join public.users u on u.id = m.user_id
    where m.organization_id = ${org.id} and m.is_persona = true and m.status = 'active'
    order by m.is_admin desc, m.created_at asc
  `;
  if (personaRows.length === 0) {
    throw new ApiError(
      401,
      "SANDBOX_UNAVAILABLE",
      "La démonstration est en cours de préparation. Réessayez dans un instant.",
    );
  }
  const roleRows = await sql<{ membership_id: string; id: string; name: string }[]>`
    select mr.membership_id, r.id, r.name
    from public.membership_roles mr
    join public.roles r on r.id = mr.role_id
    where r.organization_id = ${org.id} and r.archived_at is null
    order by r.name asc
  `;
  const rolesByMembership = new Map<string, { ids: string[]; names: string[] }>();
  for (const row of roleRows) {
    const entry = rolesByMembership.get(row.membership_id) ?? { ids: [], names: [] };
    entry.ids.push(row.id);
    entry.names.push(row.name);
    rolesByMembership.set(row.membership_id, entry);
  }
  const personas: SandboxPersona[] = personaRows.map((row) => ({
    membershipId: row.membership_id,
    name: row.name,
    isAdmin: row.is_admin,
    roleNames: rolesByMembership.get(row.membership_id)?.names ?? [],
  }));
  const selected =
    personaRows.find((row) => row.membership_id === requestedPersona) ?? personaRows[0]!;
  const roles = rolesByMembership.get(selected.membership_id) ?? { ids: [], names: [] };
  await sql`update public.sandbox_sessions set last_seen_at = now() where id = ${sessionId}`;
  return {
    kind: "sandbox",
    sessionId,
    tokenHash,
    user: { id: selected.user_id, email: selected.email, name: selected.name },
    membership: {
      id: selected.membership_id,
      organizationId: org.id,
      isAdmin: selected.is_admin,
      managerId: selected.manager_id,
      roleIds: roles.ids,
      roleNames: roles.names,
    },
    org: { id: org.id, name: org.name, isDemo: true },
    personas,
  };
}

export function createAuthMiddleware(sql: Sql): AppMiddleware {
  return async (c, next) => {
    const header = c.req.header("authorization");
    if (!header || !header.toLowerCase().startsWith("bearer ")) {
      throw new ApiError(401, "UNAUTHENTICATED", "Connectez-vous pour continuer.");
    }
    const token = header.slice(7).trim();
    if (!token) throw new ApiError(401, "UNAUTHENTICATED", "Connectez-vous pour continuer.");
    const tokenHash = await sha256Hex(token);

    const rows = await sql<SessionRow[]>`
      select s.id as session_id, s.expires_at, u.id as user_id, u.email, u.name, u.email_verified_at,
             m.id as membership_id, m.organization_id, m.is_admin, m.manager_id,
             m.status as membership_status, o.name as organization_name, o.is_demo
      from public.sessions s
      join public.users u on u.id = s.user_id
      left join public.memberships m on m.user_id = u.id
      left join public.organizations o on o.id = m.organization_id
      where s.token_hash = ${tokenHash}
      limit 1
    `;
    const row = rows[0];
    if (row) {
      if (new Date(row.expires_at).getTime() <= Date.now()) {
        await sql`delete from public.sessions where id = ${row.session_id}`;
        throw new ApiError(401, "SESSION_EXPIRED", "Votre session a expiré. Reconnectez-vous.");
      }
      if (!row.email_verified_at) {
        throw new ApiError(
          403,
          "EMAIL_NOT_VERIFIED",
          "Confirmez votre adresse e-mail pour continuer.",
        );
      }
      if (!row.membership_id || !row.organization_id || !row.organization_name) {
        throw new ApiError(
          403,
          "NO_WORKSPACE",
          "Aucun espace de travail n’est associé à ce compte.",
        );
      }
      if (row.membership_status !== "active") {
        throw new ApiError(403, "ACCOUNT_DISABLED", "Votre accès à cet espace a été désactivé.");
      }
      const roles = await loadRoles(sql, row.membership_id);
      c.set("auth", {
        kind: "user",
        sessionId: row.session_id,
        tokenHash,
        user: { id: row.user_id, email: row.email, name: row.name },
        membership: {
          id: row.membership_id,
          organizationId: row.organization_id,
          isAdmin: row.is_admin === true,
          managerId: row.manager_id,
          roleIds: roles.ids,
          roleNames: roles.names,
        },
        org: { id: row.organization_id, name: row.organization_name, isDemo: row.is_demo === true },
        personas: [],
      });
      await next();
      return;
    }

    const sandboxRows = await sql<{ id: string; expires_at: string | Date }[]>`
      select id, expires_at from public.sandbox_sessions where token_hash = ${tokenHash} limit 1
    `;
    const sandbox = sandboxRows[0];
    if (!sandbox || new Date(sandbox.expires_at).getTime() <= Date.now()) {
      if (sandbox) await sql`delete from public.sandbox_sessions where id = ${sandbox.id}`;
      throw new ApiError(401, "UNAUTHENTICATED", "Session expirée. Rechargez la démonstration.");
    }
    const auth = await resolveSandbox(
      sql,
      tokenHash,
      sandbox.id,
      c.req.header("x-sandbox-persona") ?? null,
    );
    c.set("auth", auth);
    await next();
  };
}
