import { Hono } from "hono";
import { z } from "zod";
import type { InvitationDTO, MemberDTO, RoleDTO, TeamResponse } from "../../shared/api";
import {
  createAuthMiddleware,
  getAuth,
  requireAdmin,
  requireUserAccount,
  type AppEnv,
} from "../auth";
import type { Db, Tx } from "../db";
import type { Deps } from "../deps";
import { enqueueEmail, invitationTemplate, processOutboxSafely } from "../emails";
import { ApiError, conflict, notFound } from "../errors";
import { appLink, assertUuid, emailField, nameField, parseJson, toIso } from "../http";
import { randomToken, sha256Hex } from "../security";

interface MemberRow {
  id: string;
  user_id: string;
  name: string;
  email: string;
  is_admin: boolean;
  is_persona: boolean;
  manager_id: string | null;
  manager_name: string | null;
  status: "active" | "disabled";
  role_ids: string[] | null;
  created_at: string | Date;
}

interface RoleRow {
  id: string;
  name: string;
  description: string;
  archived_at: string | Date | null;
  member_count: number;
}

interface InvitationRow {
  id: string;
  email: string;
  name: string;
  role_ids: string[];
  is_admin: boolean;
  expires_at: string | Date;
  created_at: string | Date;
}

export async function getTeamData(
  sql: Db,
  orgId: string,
  currentMembershipId: string,
  canManage: boolean,
  isDemo: boolean,
): Promise<TeamResponse> {
  const memberRows = await sql<MemberRow[]>`
    select m.id, m.user_id, u.name, u.email, m.is_admin, m.is_persona, m.manager_id,
           mgr_user.name as manager_name, m.status, m.created_at,
           coalesce(
             (select array_agg(mr.role_id)
              from public.membership_roles mr join public.roles r on r.id = mr.role_id
              where mr.membership_id = m.id and r.archived_at is null), '{}'
           ) as role_ids
    from public.memberships m
    join public.users u on u.id = m.user_id
    left join public.memberships mgr on mgr.id = m.manager_id
    left join public.users mgr_user on mgr_user.id = mgr.user_id
    where m.organization_id = ${orgId}
    order by (m.status = 'active') desc, m.is_admin desc, u.name asc
  `;
  const members: MemberDTO[] = memberRows.map((row) => ({
    id: row.id,
    userId: row.user_id,
    name: row.name,
    email: row.email,
    isAdmin: row.is_admin,
    roleIds: row.role_ids ?? [],
    managerId: row.manager_id,
    managerName: row.manager_name,
    status: row.status,
    isSelf: row.id === currentMembershipId,
    isPersona: row.is_persona,
    createdAt: toIso(row.created_at)!,
  }));
  const roleRows = await sql<RoleRow[]>`
    select r.id, r.name, r.description, r.archived_at,
           (select count(*)::int from public.membership_roles mr
            join public.memberships m on m.id = mr.membership_id
            where mr.role_id = r.id and m.status = 'active') as member_count
    from public.roles r
    where r.organization_id = ${orgId} and r.archived_at is null
    order by lower(r.name) asc
  `;
  const roles: RoleDTO[] = roleRows.map((row) => ({
    id: row.id,
    name: row.name,
    description: row.description,
    archived: false,
    memberCount: row.member_count,
  }));
  let invitations: InvitationDTO[] = [];
  if (canManage) {
    const invitationRows = await sql<InvitationRow[]>`
      select id, email, name, role_ids, is_admin, expires_at, created_at
      from public.invitations
      where organization_id = ${orgId} and accepted_at is null and revoked_at is null and expires_at > now()
      order by created_at desc
    `;
    invitations = invitationRows.map((row) => ({
      id: row.id,
      email: row.email,
      name: row.name,
      roleIds: row.role_ids ?? [],
      isAdmin: row.is_admin,
      expiresAt: toIso(row.expires_at)!,
      createdAt: toIso(row.created_at)!,
    }));
  }
  return { members, roles, invitations, canManage, isDemo };
}

async function validateRoleIds(sql: Db, orgId: string, roleIds: string[]): Promise<void> {
  const unique = [...new Set(roleIds)];
  if (unique.length === 0) return;
  const rows = await sql<{ id: string }[]>`
    select id from public.roles where organization_id = ${orgId} and archived_at is null
  `;
  const valid = new Set(rows.map((row) => row.id));
  const invalid = unique.filter((id) => !valid.has(id));
  if (invalid.length > 0) {
    throw new ApiError(
      422,
      "VALIDATION_ERROR",
      "Un des rôles sélectionnés n’existe pas ou a été archivé.",
      {
        fields: { roleIds: "Rôle invalide." },
      },
    );
  }
}

const reassignOrphanTasks = async (tx: Tx, orgId: string): Promise<void> => {
  const orphans = await tx<
    {
      id: string;
      request_id: string;
      node_id: string;
      node_label: string;
      reference: string | null;
      title: string;
    }[]
  >`
    select t.id, t.request_id, t.node_id, t.node_label, req.reference, req.title
    from public.request_tasks t
    join public.requests req on req.id = t.request_id
    where t.organization_id = ${orgId} and t.status = 'pending' and t.assignment_type <> 'fallback_admin'
      and (
        (t.assignee_membership_id is not null and not exists (
          select 1 from public.memberships m
          where m.id = t.assignee_membership_id and m.status = 'active' and m.organization_id = ${orgId}
        ))
        or
        (t.assignee_role_id is not null and not exists (
          select 1 from public.membership_roles mr
          join public.memberships m on m.id = mr.membership_id
          where mr.role_id = t.assignee_role_id and m.status = 'active' and m.organization_id = ${orgId}
        ))
      )
  `;
  if (orphans.length === 0) return;
  const admins = await tx<{ id: string }[]>`
    select m.id from public.memberships m
    where m.organization_id = ${orgId} and m.status = 'active' and m.is_admin = true
  `;
  for (const task of orphans) {
    await tx`
      update public.request_tasks
      set assignment_type = 'fallback_admin', assignee_membership_id = null, assignee_role_id = null,
          fallback = true, updated_at = now()
      where id = ${task.id}
    `;
    await tx`
      insert into public.request_events (organization_id, request_id, type, node_id, label, payload)
      values (${orgId}, ${task.request_id}, 'fallback_assigned', ${task.node_id}, ${task.node_label ?? "Validation"}, '{"reason":"target_unavailable"}'::jsonb)
    `;
    for (const admin of admins) {
      await tx`
        insert into public.notifications (organization_id, recipient_membership_id, type, request_id, title, body)
        values (${orgId}, ${admin.id}, 'task_assigned', ${task.request_id}, 'Validation à reprendre',
                ${`Un responsable n’est plus disponible : l’étape « ${task.node_label} » de ${task.reference ?? "la demande"} vous est confiée en tant qu’administrateur.`})
      `;
    }
  }
};

export function createTeamRoutes(deps: Deps): Hono<AppEnv> {
  const { sql, config } = deps;
  const routes = new Hono<AppEnv>();
  const requireAuth = createAuthMiddleware(sql);

  routes.get("/", requireAuth, async (c) => {
    const auth = getAuth(c);
    const canManage = auth.membership.isAdmin;
    return c.json(
      await getTeamData(
        sql,
        auth.org.id,
        auth.membership.id,
        canManage && auth.kind === "user",
        auth.org.isDemo,
      ),
    );
  });

  routes.post("/roles", requireAuth, async (c) => {
    const auth = getAuth(c);
    requireAdmin(auth);
    requireUserAccount(auth);
    const body = await parseJson(
      c,
      z.object({
        name: z.string().trim().min(2, "Le nom du rôle est trop court").max(60),
        description: z.string().trim().max(200).optional(),
      }),
    );
    const existing = await sql`
      select id from public.roles
      where organization_id = ${auth.org.id} and archived_at is null and lower(name) = lower(${body.name})
    `;
    if (existing.length > 0) throw conflict("ROLE_NAME_TAKEN", "Un rôle porte déjà ce nom.");
    const count = await sql<{ count: number }[]>`
      select count(*)::int as count from public.roles where organization_id = ${auth.org.id} and archived_at is null
    `;
    if ((count[0]?.count ?? 0) >= 30) {
      throw conflict("ROLE_LIMIT", "Vous avez atteint la limite de 30 rôles.");
    }
    const [role] = await sql<{ id: string }[]>`
      insert into public.roles (organization_id, name, description)
      values (${auth.org.id}, ${body.name}, ${body.description ?? ""})
      returning id
    `;
    const dto: RoleDTO = {
      id: role!.id,
      name: body.name,
      description: body.description ?? "",
      archived: false,
      memberCount: 0,
    };
    return c.json(dto, 201);
  });

  routes.patch("/roles/:id", requireAuth, async (c) => {
    const auth = getAuth(c);
    requireAdmin(auth);
    requireUserAccount(auth);
    const roleId = assertUuid(c.req.param("id"));
    const body = await parseJson(
      c,
      z.object({
        name: z.string().trim().min(2, "Le nom du rôle est trop court").max(60),
        description: z.string().trim().max(200).optional(),
      }),
    );
    const rows = await sql<{ id: string; description: string }[]>`
      select id, description from public.roles
      where id = ${roleId} and organization_id = ${auth.org.id} and archived_at is null
    `;
    if (rows.length === 0) throw notFound("Rôle introuvable.");
    const duplicate = await sql`
      select id from public.roles
      where organization_id = ${auth.org.id} and archived_at is null
        and lower(name) = lower(${body.name}) and id <> ${roleId}
    `;
    if (duplicate.length > 0) throw conflict("ROLE_NAME_TAKEN", "Un rôle porte déjà ce nom.");
    const nextDescription =
      body.description !== undefined ? body.description : rows[0]!.description;
    await sql`
      update public.roles set name = ${body.name}, description = ${nextDescription}, updated_at = now()
      where id = ${roleId}
    `;
    const [updated] = await sql<RoleRow[]>`
      select r.id, r.name, r.description, r.archived_at,
             (select count(*)::int from public.membership_roles mr
              join public.memberships m on m.id = mr.membership_id
              where mr.role_id = r.id and m.status = 'active') as member_count
      from public.roles r where r.id = ${roleId}
    `;
    const dto: RoleDTO = {
      id: updated!.id,
      name: updated!.name,
      description: updated!.description,
      archived: false,
      memberCount: updated!.member_count,
    };
    return c.json(dto);
  });

  routes.post("/roles/:id/archive", requireAuth, async (c) => {
    const auth = getAuth(c);
    requireAdmin(auth);
    requireUserAccount(auth);
    const roleId = assertUuid(c.req.param("id"));
    const rows = await sql<{ id: string }[]>`
      select id from public.roles where id = ${roleId} and organization_id = ${auth.org.id} and archived_at is null
    `;
    if (rows.length === 0) throw notFound("Rôle introuvable.");
    const used = await sql<{ name: string }[]>`
      select distinct p.name
      from public.processes p
      join public.process_versions pv on pv.process_id = p.id
      where p.organization_id = ${auth.org.id} and p.archived_at is null
        and pv.status in ('draft', 'published')
        and exists (
          select 1 from jsonb_array_elements(pv.workflow -> 'nodes') n
          where n -> 'assignee' ->> 'roleId' = ${roleId}
        )
    `;
    if (used.length > 0) {
      throw conflict(
        "ROLE_IN_USE",
        `Ce rôle est utilisé dans le circuit de : ${used.map((row) => row.name).join(", ")}. Modifiez ces processus avant de l’archiver.`,
      );
    }
    await sql.begin(async (tx) => {
      await tx`update public.roles set archived_at = now(), updated_at = now() where id = ${roleId}`;
      await tx`delete from public.membership_roles where role_id = ${roleId}`;
      await reassignOrphanTasks(tx, auth.org.id);
    });
    return c.json({ ok: true });
  });

  routes.post("/invitations", requireAuth, async (c) => {
    const auth = getAuth(c);
    requireAdmin(auth);
    requireUserAccount(auth);
    const body = await parseJson(
      c,
      z.object({
        email: emailField,
        name: nameField,
        roleIds: z.array(z.uuid()).max(15).default([]),
        isAdmin: z.boolean().default(false),
      }),
    );
    const existingUser =
      await sql`select id from public.users where lower(email) = ${body.email} limit 1`;
    if (existingUser.length > 0) {
      throw conflict(
        "EMAIL_TAKEN",
        "Cette adresse est déjà rattachée à un compte FlowDesk. Un compte appartient à un seul espace.",
      );
    }
    await validateRoleIds(sql, auth.org.id, body.roleIds);
    const pendingCount = await sql<{ count: number }[]>`
      select count(*)::int as count from public.invitations
      where organization_id = ${auth.org.id} and accepted_at is null and revoked_at is null and expires_at > now()
    `;
    if ((pendingCount[0]?.count ?? 0) >= 50) {
      throw conflict(
        "INVITATION_LIMIT",
        "Trop d’invitations en attente. Annulez-en avant d’en créer de nouvelles.",
      );
    }
    const rawToken = randomToken(32);
    const tokenHash = await sha256Hex(rawToken);
    let invitationId = "";
    await sql.begin(async (tx) => {
      await tx`
        update public.invitations set revoked_at = now()
        where organization_id = ${auth.org.id} and lower(email) = ${body.email}
          and accepted_at is null and revoked_at is null
      `;
      const [invitation] = await tx<{ id: string }[]>`
        insert into public.invitations (organization_id, email, name, role_ids, is_admin, token_hash, invited_by, expires_at)
        values (${auth.org.id}, ${body.email}, ${body.name}, ${body.roleIds}, ${body.isAdmin}, ${tokenHash}, ${auth.user.id}, now() + interval '7 days')
        returning id
      `;
      invitationId = invitation!.id;
      const url = appLink(config, `/invitation/${rawToken}`);
      await enqueueEmail(tx, {
        organizationId: auth.org.id,
        to: body.email,
        toName: body.name,
        content: invitationTemplate({
          inviteeName: body.name,
          inviterName: auth.user.name,
          organizationName: auth.org.name,
          url,
        }),
      });
    });
    await processOutboxSafely(sql, config);
    const [row] = await sql<InvitationRow[]>`
      select id, email, name, role_ids, is_admin, expires_at, created_at
      from public.invitations where id = ${invitationId}
    `;
    const dto: InvitationDTO = {
      id: row!.id,
      email: row!.email,
      name: row!.name,
      roleIds: row!.role_ids ?? [],
      isAdmin: row!.is_admin,
      expiresAt: toIso(row!.expires_at)!,
      createdAt: toIso(row!.created_at)!,
    };
    return c.json(dto, 201);
  });

  routes.delete("/invitations/:id", requireAuth, async (c) => {
    const auth = getAuth(c);
    requireAdmin(auth);
    requireUserAccount(auth);
    const id = assertUuid(c.req.param("id"));
    const updated = await sql`
      update public.invitations set revoked_at = now()
      where id = ${id} and organization_id = ${auth.org.id} and accepted_at is null and revoked_at is null
      returning id
    `;
    if (updated.length === 0) throw notFound("Invitation introuvable ou déjà traitée.");
    return c.body(null, 204);
  });

  routes.patch("/members/:id", requireAuth, async (c) => {
    const auth = getAuth(c);
    requireAdmin(auth);
    requireUserAccount(auth);
    const targetId = assertUuid(c.req.param("id"));
    const body = await parseJson(
      c,
      z.object({
        isAdmin: z.boolean().optional(),
        roleIds: z.array(z.uuid()).max(15).optional(),
        managerId: z.uuid().nullable().optional(),
        status: z.enum(["active", "disabled"]).optional(),
      }),
    );
    const targetRows = await sql<
      {
        id: string;
        user_id: string;
        is_admin: boolean;
        status: "active" | "disabled";
        manager_id: string | null;
        organization_id: string;
      }[]
    >`
      select id, user_id, is_admin, status, manager_id, organization_id
      from public.memberships where id = ${targetId} and organization_id = ${auth.org.id}
    `;
    const target = targetRows[0];
    if (!target) throw notFound("Collaborateur introuvable.");
    if (
      target.id === auth.membership.id &&
      (body.status === "disabled" || body.isAdmin === false)
    ) {
      throw new ApiError(
        422,
        "SELF_ACTION_FORBIDDEN",
        "Vous ne pouvez pas retirer vos propres droits d’administration ni désactiver votre propre accès.",
      );
    }
    const nextIsAdmin = body.isAdmin ?? target.is_admin;
    const nextStatus = body.status ?? target.status;
    if (
      target.is_admin &&
      target.status === "active" &&
      (!nextIsAdmin || nextStatus !== "active")
    ) {
      const admins = await sql<{ count: number }[]>`
        select count(*)::int as count from public.memberships
        where organization_id = ${auth.org.id} and is_admin = true and status = 'active' and id <> ${target.id}
      `;
      if ((admins[0]?.count ?? 0) === 0) {
        throw conflict("LAST_ADMIN", "Un espace doit conserver au moins un administrateur actif.");
      }
    }
    if (body.roleIds !== undefined) {
      await validateRoleIds(sql, auth.org.id, body.roleIds);
    }
    if (body.managerId !== undefined && body.managerId !== null) {
      if (body.managerId === target.id) {
        throw new ApiError(
          422,
          "VALIDATION_ERROR",
          "Un collaborateur ne peut pas être son propre responsable.",
          {
            fields: { managerId: "Choisissez un autre collaborateur." },
          },
        );
      }
      const managerRows = await sql<{ id: string; status: string }[]>`
        select id, status from public.memberships where id = ${body.managerId} and organization_id = ${auth.org.id}
      `;
      if (!managerRows[0] || managerRows[0].status !== "active") {
        throw new ApiError(
          422,
          "VALIDATION_ERROR",
          "Le responsable choisi n’est pas un collaborateur actif.",
          {
            fields: { managerId: "Collaborateur invalide." },
          },
        );
      }
      const chain = await sql<{ id: string }[]>`
        with recursive ancestors as (
          select id, manager_id from public.memberships where id = ${body.managerId} and organization_id = ${auth.org.id}
          union all
          select m.id, m.manager_id from public.memberships m join ancestors a on m.id = a.manager_id
        )
        select id from ancestors
      `;
      if (chain.some((row) => row.id === target.id)) {
        throw new ApiError(
          422,
          "VALIDATION_ERROR",
          "Ce choix créerait une boucle de responsabilité.",
          {
            fields: { managerId: "Choisissez un autre collaborateur." },
          },
        );
      }
    }

    const nextManagerId = body.managerId === undefined ? target.manager_id : body.managerId;
    await sql.begin(async (tx) => {
      await tx`
        update public.memberships
        set is_admin = ${nextIsAdmin},
            status = ${nextStatus},
            manager_id = ${nextManagerId},
            updated_at = now()
        where id = ${target.id}
      `;
      if (body.roleIds !== undefined) {
        await tx`delete from public.membership_roles where membership_id = ${target.id}`;
        for (const roleId of [...new Set(body.roleIds)]) {
          await tx`
            insert into public.membership_roles (membership_id, role_id) values (${target.id}, ${roleId})
          `;
        }
      }
      if (nextStatus === "disabled") {
        await tx`delete from public.sessions where user_id = ${target.user_id}`;
      }
      if (body.roleIds !== undefined || nextStatus === "disabled") {
        await reassignOrphanTasks(tx, auth.org.id);
      }
    });

    const team = await getTeamData(sql, auth.org.id, auth.membership.id, true, auth.org.isDemo);
    const member = team.members.find((item) => item.id === target.id);
    if (!member) throw notFound("Collaborateur introuvable.");
    return c.json(member);
  });

  return routes;
}
