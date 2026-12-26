import { Hono } from "hono";
import { z } from "zod";
import type { AuthSessionResponse, InvitationPublicDTO, MeResponse } from "../../shared/api";
import {
  createAuthMiddleware,
  getAuth,
  meFromAuth,
  requireUserAccount,
  type AppEnv,
} from "../auth";
import type { Db } from "../db";
import type { Deps } from "../deps";
import {
  enqueueEmail,
  processOutboxSafely,
  resetPasswordTemplate,
  verifyEmailTemplate,
} from "../emails";
import { ApiError } from "../errors";
import {
  appLink,
  clientKey,
  createRateLimiter,
  emailField,
  nameField,
  parseJson,
  passwordField,
} from "../http";
import {
  hashPassword,
  randomToken,
  sha256Hex,
  validatePasswordStrength,
  verifyPassword,
} from "../security";

interface SessionUserRow {
  user_id: string;
  email: string;
  name: string;
  membership_id: string | null;
  is_admin: boolean | null;
  manager_id: string | null;
  role_ids: string[];
  role_names: string[];
  membership_status: string | null;
  org_id: string | null;
  org_name: string | null;
  is_demo: boolean | null;
}

export async function loadMeForUser(sql: Db, userId: string): Promise<MeResponse> {
  const rows = await sql<SessionUserRow[]>`
    select u.id as user_id, u.email, u.name,
           m.id as membership_id, m.is_admin, m.manager_id, m.status as membership_status,
           o.id as org_id, o.name as org_name, o.is_demo,
           coalesce(
             (select array_agg(r.id order by r.name)
              from public.membership_roles mr join public.roles r on r.id = mr.role_id
              where mr.membership_id = m.id and r.archived_at is null), '{}'
           ) as role_ids,
           coalesce(
             (select array_agg(r.name order by r.name)
              from public.membership_roles mr join public.roles r on r.id = mr.role_id
              where mr.membership_id = m.id and r.archived_at is null), '{}'
           ) as role_names
    from public.users u
    left join public.memberships m on m.user_id = u.id
    left join public.organizations o on o.id = m.organization_id
    where u.id = ${userId}
    order by m.created_at asc
    limit 1
  `;
  const row = rows[0];
  if (!row) throw new ApiError(404, "USER_NOT_FOUND", "Compte introuvable.");
  if (!row.membership_id || !row.org_id || !row.org_name) {
    throw new ApiError(403, "NO_WORKSPACE", "Aucun espace de travail n’est associé à ce compte.");
  }
  if (row.membership_status !== "active") {
    throw new ApiError(403, "ACCOUNT_DISABLED", "Votre accès à cet espace a été désactivé.");
  }
  return {
    user: { id: row.user_id, email: row.email, name: row.name },
    membership: {
      id: row.membership_id,
      organizationId: row.org_id,
      organizationName: row.org_name,
      isAdmin: row.is_admin === true,
      roleIds: row.role_ids ?? [],
      roleNames: row.role_names ?? [],
      managerId: row.manager_id,
      isDemo: row.is_demo === true,
      sandbox: false,
    },
    personas: [],
  };
}

async function issueSession(sql: Db, userId: string): Promise<AuthSessionResponse> {
  const me = await loadMeForUser(sql, userId);
  const token = randomToken(32);
  const tokenHash = await sha256Hex(token);
  const expiresAt = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);
  await sql`
    insert into public.sessions (token_hash, user_id, expires_at)
    values (${tokenHash}, ${userId}, ${expiresAt})
  `;
  return { token, ...me };
}

export function createAuthRoutes(deps: Deps): Hono<AppEnv> {
  const { sql, config } = deps;
  const routes = new Hono<AppEnv>();
  const requireAuth = createAuthMiddleware(sql);
  const limiter = createRateLimiter();

  routes.post("/signup", async (c) => {
    limiter.check(`signup:${clientKey(c)}`, 10, 10 * 60 * 1000);
    const body = await parseJson(
      c,
      z.object({
        name: nameField,
        email: emailField,
        password: passwordField,
        organizationName: nameField,
      }),
    );
    const strengthError = validatePasswordStrength(body.password);
    if (strengthError) {
      throw new ApiError(422, "VALIDATION_ERROR", strengthError, {
        fields: { password: strengthError },
      });
    }
    const passwordHash = await hashPassword(body.password);
    const rawToken = randomToken(32);
    const tokenHash = await sha256Hex(rawToken);
    try {
      await sql.begin(async (tx) => {
        const existing =
          await tx`select id from public.users where lower(email) = ${body.email} limit 1`;
        if (existing.length > 0) {
          throw new ApiError(
            409,
            "EMAIL_TAKEN",
            "Un compte existe déjà avec cette adresse e-mail. Connectez-vous.",
          );
        }
        const [user] = await tx<{ id: string }[]>`
          insert into public.users (email, name, password_hash)
          values (${body.email}, ${body.name}, ${passwordHash})
          returning id
        `;
        const [org] = await tx<{ id: string }[]>`
          insert into public.organizations (name) values (${body.organizationName}) returning id
        `;
        await tx`
          insert into public.memberships (organization_id, user_id, is_admin)
          values (${org!.id}, ${user!.id}, true)
        `;
        await tx`
          insert into public.email_tokens (user_id, type, token_hash, expires_at)
          values (${user!.id}, 'verify_email', ${tokenHash}, now() + interval '24 hours')
        `;
        const url = appLink(config, `/verifier-email?token=${rawToken}`);
        await enqueueEmail(tx, {
          organizationId: org!.id,
          to: body.email,
          toName: body.name,
          content: verifyEmailTemplate(body.name, url),
        });
      });
    } catch (error) {
      if (error instanceof ApiError) throw error;
      if ((error as { code?: string }).code === "23505") {
        throw new ApiError(
          409,
          "EMAIL_TAKEN",
          "Un compte existe déjà avec cette adresse e-mail. Connectez-vous.",
        );
      }
      throw error;
    }
    await processOutboxSafely(sql, config);
    return c.json(
      {
        message:
          "Compte créé. Consultez votre boîte e-mail pour confirmer votre adresse et activer votre espace.",
      },
      201,
    );
  });

  routes.post("/verify-email", async (c) => {
    const body = await parseJson(c, z.object({ token: z.string().min(10).max(200) }));
    const tokenHash = await sha256Hex(body.token);
    const rows = await sql<
      { id: string; user_id: string; expires_at: string | Date; used_at: string | Date | null }[]
    >`
      select id, user_id, expires_at, used_at
      from public.email_tokens
      where token_hash = ${tokenHash} and type = 'verify_email'
      limit 1
    `;
    const row = rows[0];
    if (!row || row.used_at || new Date(row.expires_at).getTime() <= Date.now()) {
      throw new ApiError(400, "INVALID_TOKEN", "Ce lien de confirmation est invalide ou expiré.");
    }
    await sql.begin(async (tx) => {
      const updated = await tx`
        update public.email_tokens set used_at = now()
        where id = ${row.id} and used_at is null
        returning id
      `;
      if (updated.length === 0) {
        throw new ApiError(400, "INVALID_TOKEN", "Ce lien de confirmation a déjà été utilisé.");
      }
      await tx`
        update public.users
        set email_verified_at = coalesce(email_verified_at, now()), updated_at = now()
        where id = ${row.user_id}
      `;
      await tx`
        update public.email_tokens set used_at = now()
        where user_id = ${row.user_id} and type = 'verify_email' and used_at is null
      `;
    });
    const payload = await issueSession(sql, row.user_id);
    return c.json(payload);
  });

  routes.post("/resend-verification", async (c) => {
    limiter.check(`resend:${clientKey(c)}`, 6, 10 * 60 * 1000);
    const body = await parseJson(c, z.object({ email: emailField }));
    const users = await sql<
      { id: string; name: string; email: string; email_verified_at: string | Date | null }[]
    >`
      select id, name, email, email_verified_at from public.users where lower(email) = ${body.email} limit 1
    `;
    const user = users[0];
    if (user && !user.email_verified_at) {
      const rawToken = randomToken(32);
      const tokenHash = await sha256Hex(rawToken);
      await sql.begin(async (tx) => {
        await tx`
          update public.email_tokens set used_at = now()
          where user_id = ${user.id} and type = 'verify_email' and used_at is null
        `;
        await tx`
          insert into public.email_tokens (user_id, type, token_hash, expires_at)
          values (${user.id}, 'verify_email', ${tokenHash}, now() + interval '24 hours')
        `;
        const url = appLink(config, `/verifier-email?token=${rawToken}`);
        await enqueueEmail(tx, {
          organizationId: null,
          to: user.email,
          toName: user.name,
          content: verifyEmailTemplate(user.name, url),
        });
      });
      await processOutboxSafely(sql, config);
    }
    return c.json({
      message:
        "Si un compte non confirmé existe avec cette adresse, un nouvel e-mail de vérification vient d’être envoyé.",
    });
  });

  routes.post("/login", async (c) => {
    limiter.check(`login:${clientKey(c)}`, 30, 10 * 60 * 1000);
    const body = await parseJson(
      c,
      z.object({ email: emailField, password: z.string().min(1).max(200) }),
    );
    limiter.check(`login-email:${body.email}`, 12, 10 * 60 * 1000);
    const users = await sql<
      {
        id: string;
        name: string;
        email: string;
        password_hash: string;
        email_verified_at: string | Date | null;
      }[]
    >`
      select id, name, email, password_hash, email_verified_at
      from public.users where lower(email) = ${body.email} limit 1
    `;
    const user = users[0];
    if (!user) {
      throw new ApiError(401, "INVALID_CREDENTIALS", "Adresse e-mail ou mot de passe incorrect.");
    }
    const valid = await verifyPassword(body.password, user.password_hash);
    if (!valid) {
      throw new ApiError(401, "INVALID_CREDENTIALS", "Adresse e-mail ou mot de passe incorrect.");
    }
    if (!user.email_verified_at) {
      throw new ApiError(
        403,
        "EMAIL_NOT_VERIFIED",
        "Confirmez votre adresse e-mail avant de vous connecter.",
        {
          fields: { email: user.email },
        },
      );
    }
    const payload = await issueSession(sql, user.id);
    return c.json(payload);
  });

  routes.get("/me", requireAuth, async (c) => {
    return c.json(meFromAuth(getAuth(c)));
  });

  routes.post("/logout", requireAuth, async (c) => {
    const auth = getAuth(c);
    if (auth.kind === "user") {
      await sql`delete from public.sessions where id = ${auth.sessionId}`;
    } else {
      await sql`delete from public.sandbox_sessions where id = ${auth.sessionId}`;
    }
    return c.body(null, 204);
  });

  routes.patch("/profile", requireAuth, async (c) => {
    const auth = getAuth(c);
    requireUserAccount(auth);
    const body = await parseJson(c, z.object({ name: nameField }));
    await sql`update public.users set name = ${body.name}, updated_at = now() where id = ${auth.user.id}`;
    return c.json(await loadMeForUser(sql, auth.user.id));
  });

  routes.post("/change-password", requireAuth, async (c) => {
    const auth = getAuth(c);
    requireUserAccount(auth);
    const body = await parseJson(
      c,
      z.object({ currentPassword: z.string().min(1).max(200), newPassword: passwordField }),
    );
    const strengthError = validatePasswordStrength(body.newPassword);
    if (strengthError) {
      throw new ApiError(422, "VALIDATION_ERROR", strengthError, {
        fields: { newPassword: strengthError },
      });
    }
    const rows = await sql<{ password_hash: string }[]>`
      select password_hash from public.users where id = ${auth.user.id}
    `;
    const valid = await verifyPassword(body.currentPassword, rows[0]?.password_hash ?? "");
    if (!valid) {
      throw new ApiError(422, "VALIDATION_ERROR", "Le mot de passe actuel est incorrect.", {
        fields: { currentPassword: "Mot de passe actuel incorrect." },
      });
    }
    const newHash = await hashPassword(body.newPassword);
    await sql.begin(async (tx) => {
      await tx`update public.users set password_hash = ${newHash}, updated_at = now() where id = ${auth.user.id}`;
      await tx`delete from public.sessions where user_id = ${auth.user.id} and id <> ${auth.sessionId}`;
    });
    return c.body(null, 204);
  });

  routes.post("/forgot-password", async (c) => {
    limiter.check(`forgot:${clientKey(c)}`, 8, 15 * 60 * 1000);
    const body = await parseJson(c, z.object({ email: emailField }));
    const users = await sql<{ id: string; name: string; email: string }[]>`
      select id, name, email from public.users where lower(email) = ${body.email} limit 1
    `;
    const user = users[0];
    if (user) {
      const rawToken = randomToken(32);
      const tokenHash = await sha256Hex(rawToken);
      await sql.begin(async (tx) => {
        await tx`
          update public.email_tokens set used_at = now()
          where user_id = ${user.id} and type = 'reset_password' and used_at is null
        `;
        await tx`
          insert into public.email_tokens (user_id, type, token_hash, expires_at)
          values (${user.id}, 'reset_password', ${tokenHash}, now() + interval '1 hour')
        `;
        const url = appLink(config, `/reinitialiser-mot-de-passe?token=${rawToken}`);
        await enqueueEmail(tx, {
          organizationId: null,
          to: user.email,
          toName: user.name,
          content: resetPasswordTemplate(user.name, url),
        });
      });
      await processOutboxSafely(sql, config);
    }
    return c.json({
      message:
        "Si un compte existe avec cette adresse, un e-mail de réinitialisation vient d’être envoyé.",
    });
  });

  routes.post("/reset-password", async (c) => {
    const body = await parseJson(
      c,
      z.object({ token: z.string().min(10).max(200), password: passwordField }),
    );
    const strengthError = validatePasswordStrength(body.password);
    if (strengthError) {
      throw new ApiError(422, "VALIDATION_ERROR", strengthError, {
        fields: { password: strengthError },
      });
    }
    const tokenHash = await sha256Hex(body.token);
    const rows = await sql<
      { id: string; user_id: string; expires_at: string | Date; used_at: string | Date | null }[]
    >`
      select id, user_id, expires_at, used_at
      from public.email_tokens
      where token_hash = ${tokenHash} and type = 'reset_password'
      limit 1
    `;
    const row = rows[0];
    if (!row || row.used_at || new Date(row.expires_at).getTime() <= Date.now()) {
      throw new ApiError(
        400,
        "INVALID_TOKEN",
        "Ce lien de réinitialisation est invalide ou expiré.",
      );
    }
    const passwordHash = await hashPassword(body.password);
    await sql.begin(async (tx) => {
      const updated = await tx`
        update public.email_tokens set used_at = now()
        where id = ${row.id} and used_at is null
        returning id
      `;
      if (updated.length === 0) {
        throw new ApiError(400, "INVALID_TOKEN", "Ce lien de réinitialisation a déjà été utilisé.");
      }
      await tx`
        update public.users set password_hash = ${passwordHash}, updated_at = now() where id = ${row.user_id}
      `;
      await tx`delete from public.sessions where user_id = ${row.user_id}`;
      await tx`
        update public.email_tokens set used_at = now()
        where user_id = ${row.user_id} and type = 'reset_password' and used_at is null
      `;
    });
    return c.json({ message: "Mot de passe mis à jour. Vous pouvez maintenant vous connecter." });
  });

  return routes;
}

interface InvitationRow {
  id: string;
  organization_id: string;
  email: string;
  name: string;
  role_ids: string[];
  is_admin: boolean;
  expires_at: string | Date;
  accepted_at: string | Date | null;
  revoked_at: string | Date | null;
  organization_name: string;
}

export function createInvitationPublicRoutes(deps: Deps): Hono<AppEnv> {
  const { sql } = deps;
  const routes = new Hono<AppEnv>();

  const loadInvitation = async (token: string): Promise<InvitationRow> => {
    const tokenHash = await sha256Hex(token);
    const rows = await sql<InvitationRow[]>`
      select i.id, i.organization_id, i.email, i.name, i.role_ids, i.is_admin, i.expires_at,
             i.accepted_at, i.revoked_at, o.name as organization_name
      from public.invitations i
      join public.organizations o on o.id = i.organization_id
      where i.token_hash = ${tokenHash}
      limit 1
    `;
    const row = rows[0];
    if (!row) throw new ApiError(404, "INVITATION_NOT_FOUND", "Cette invitation est introuvable.");
    return row;
  };

  routes.get("/:token", async (c) => {
    const row = await loadInvitation(c.req.param("token"));
    const payload: InvitationPublicDTO = {
      organizationName: row.organization_name,
      email: row.email,
      name: row.name,
      expired: new Date(row.expires_at).getTime() <= Date.now(),
      accepted: row.accepted_at !== null,
      revoked: row.revoked_at !== null,
    };
    return c.json(payload);
  });

  routes.post("/:token/accept", async (c) => {
    const row = await loadInvitation(c.req.param("token"));
    if (row.accepted_at) {
      throw new ApiError(409, "INVITATION_USED", "Cette invitation a déjà été acceptée.");
    }
    if (row.revoked_at) {
      throw new ApiError(409, "INVITATION_REVOKED", "Cette invitation a été annulée.");
    }
    if (new Date(row.expires_at).getTime() <= Date.now()) {
      throw new ApiError(
        409,
        "INVITATION_EXPIRED",
        "Cette invitation a expiré. Demandez-en une nouvelle.",
      );
    }
    const body = await parseJson(
      c,
      z.object({ name: nameField.optional(), password: passwordField }),
    );
    const strengthError = validatePasswordStrength(body.password);
    if (strengthError) {
      throw new ApiError(422, "VALIDATION_ERROR", strengthError, {
        fields: { password: strengthError },
      });
    }
    const existing =
      await sql`select id from public.users where lower(email) = lower(${row.email}) limit 1`;
    if (existing.length > 0) {
      throw new ApiError(
        409,
        "EMAIL_TAKEN",
        "Un compte existe déjà avec cette adresse. Connectez-vous pour accéder à votre espace.",
      );
    }
    const passwordHash = await hashPassword(body.password);
    const name = body.name ?? row.name;
    let userId: string;
    try {
      userId = await sql.begin(async (tx) => {
        const [user] = await tx<{ id: string }[]>`
          insert into public.users (email, name, password_hash, email_verified_at)
          values (${row.email.toLowerCase()}, ${name}, ${passwordHash}, now())
          returning id
        `;
        const validRoles = await tx<{ id: string }[]>`
          select id from public.roles
          where organization_id = ${row.organization_id} and archived_at is null
        `;
        const validRoleIds = new Set(validRoles.map((role) => role.id));
        const [membership] = await tx<{ id: string }[]>`
          insert into public.memberships (organization_id, user_id, is_admin)
          values (${row.organization_id}, ${user!.id}, ${row.is_admin})
          returning id
        `;
        for (const roleId of row.role_ids ?? []) {
          if (!validRoleIds.has(roleId)) continue;
          await tx`
            insert into public.membership_roles (membership_id, role_id)
            values (${membership!.id}, ${roleId})
          `;
        }
        const updated = await tx`
          update public.invitations set accepted_at = now()
          where id = ${row.id} and accepted_at is null and revoked_at is null
          returning id
        `;
        if (updated.length === 0) {
          throw new ApiError(409, "INVITATION_USED", "Cette invitation a déjà été traitée.");
        }
        return user!.id;
      });
    } catch (error) {
      if (error instanceof ApiError) throw error;
      if ((error as { code?: string }).code === "23505") {
        throw new ApiError(409, "EMAIL_TAKEN", "Un compte existe déjà avec cette adresse.");
      }
      throw error;
    }
    const payload = await issueSession(sql, userId);
    return c.json(payload, 201);
  });

  return routes;
}
