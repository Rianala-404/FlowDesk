import { Hono } from "hono";
import type {
  ActivityItemDTO,
  DashboardResponse,
  DashboardStatsDTO,
  DecisionItemDTO,
  NotificationDTO,
  NotificationsResponse,
  ProcessStatDTO,
  RequestStatus,
  TaskQueueItemDTO,
} from "../../shared/api";
import { createAuthMiddleware, getAuth, type AppEnv, type AuthContext } from "../auth";
import type { Sql } from "../db";
import type { Deps } from "../deps";
import { ApiError, notFound } from "../errors";
import { assertUuid, clientKey, createRateLimiter, toIso } from "../http";
import { processOutbox } from "../emails";
import { randomToken, sha256Hex } from "../security";
import { ensureDemoOrganization, resetDemoOrganization } from "../seed";
import { listRequests } from "../services/requests";

interface TaskQueueRow {
  task_id: string;
  request_id: string;
  reference: string | null;
  title: string;
  process_name: string;
  requester_name: string;
  node_label: string;
  fallback: boolean;
  role_name: string | null;
  member_name: string | null;
  created_at: string | Date;
  submitted_at: string | Date | null;
}

async function loadMyTasks(sql: Sql, auth: AuthContext): Promise<TaskQueueItemDTO[]> {
  const rows = await sql<TaskQueueRow[]>`
    select t.id as task_id, r.id as request_id, r.reference, r.title,
           p.name as process_name, ru.name as requester_name, t.node_label, t.fallback,
           rl.name as role_name, au.name as member_name, t.created_at, r.submitted_at
    from public.request_tasks t
    join public.requests r on r.id = t.request_id
    join public.processes p on p.id = r.process_id
    join public.memberships rm on rm.id = r.requester_membership_id
    join public.users ru on ru.id = rm.user_id
    left join public.roles rl on rl.id = t.assignee_role_id
    left join public.memberships am on am.id = t.assignee_membership_id
    left join public.users au on au.id = am.user_id
    where t.organization_id = ${auth.org.id} and t.status = 'pending'
      and r.status in ('pending', 'in_progress')
      and (
        t.assignee_membership_id = ${auth.membership.id}
        or (t.assignee_role_id is not null and exists (
          select 1 from public.membership_roles mr
          where mr.membership_id = ${auth.membership.id} and mr.role_id = t.assignee_role_id
        ))
        or (t.fallback = true and ${auth.membership.isAdmin}::boolean)
      )
    order by t.created_at asc
  `;
  return rows.map((row) => ({
    taskId: row.task_id,
    requestId: row.request_id,
    reference: row.reference,
    title: row.title,
    processName: row.process_name,
    requesterName: row.requester_name,
    nodeLabel: row.node_label,
    assigneeLabel: row.fallback
      ? "Administrateurs"
      : (row.role_name ?? row.member_name ?? "Collaborateur"),
    createdAt: toIso(row.created_at)!,
    submittedAt: toIso(row.submitted_at),
    fallback: row.fallback,
  }));
}

async function loadAdminStats(
  sql: Sql,
  orgId: string,
): Promise<{
  stats: DashboardStatsDTO;
  byProcess: ProcessStatDTO[];
  recentActivity: ActivityItemDTO[];
}> {
  const statRows = await sql<
    {
      submitted: number;
      pending: number;
      in_progress: number;
      approved: number;
      refused: number;
      avg_hours: string | number | null;
    }[]
  >`
    select count(*)::int as submitted,
           count(*) filter (where status = 'pending')::int as pending,
           count(*) filter (where status = 'in_progress')::int as in_progress,
           count(*) filter (where status = 'approved')::int as approved,
           count(*) filter (where status = 'refused')::int as refused,
           avg(extract(epoch from (decided_at - submitted_at)) / 3600.0)
             filter (where decided_at is not null and submitted_at is not null) as avg_hours
    from public.requests
    where organization_id = ${orgId} and status <> 'draft'
  `;
  const row = statRows[0];
  const approved = row?.approved ?? 0;
  const refused = row?.refused ?? 0;
  const decided = approved + refused;
  const avg =
    row?.avg_hours === null || row?.avg_hours === undefined ? null : Number(row.avg_hours);
  const stats: DashboardStatsDTO = {
    submitted: row?.submitted ?? 0,
    pending: row?.pending ?? 0,
    inProgress: row?.in_progress ?? 0,
    approved,
    refused,
    decided,
    approvalRate: decided > 0 ? approved / decided : null,
    avgProcessingHours: avg !== null && Number.isFinite(avg) ? avg : null,
  };

  const processRows = await sql<
    {
      process_id: string;
      name: string;
      prefix: string;
      submitted: number;
      pending: number;
      in_progress: number;
      approved: number;
      refused: number;
    }[]
  >`
    select p.id as process_id, p.name, p.prefix,
           count(r.id)::int as submitted,
           count(r.id) filter (where r.status = 'pending')::int as pending,
           count(r.id) filter (where r.status = 'in_progress')::int as in_progress,
           count(r.id) filter (where r.status = 'approved')::int as approved,
           count(r.id) filter (where r.status = 'refused')::int as refused
    from public.processes p
    join public.requests r on r.process_id = p.id
    where p.organization_id = ${orgId} and p.archived_at is null and r.status <> 'draft'
    group by p.id
    order by submitted desc, lower(p.name) asc
  `;
  const byProcess: ProcessStatDTO[] = processRows.map((item) => ({
    processId: item.process_id,
    name: item.name,
    prefix: item.prefix,
    submitted: item.submitted,
    pending: item.pending,
    inProgress: item.in_progress,
    approved: item.approved,
    refused: item.refused,
  }));

  const activityRows = await sql<
    {
      id: string;
      request_id: string;
      reference: string | null;
      title: string;
      type: string;
      label: string | null;
      comment: string | null;
      actor_name: string | null;
      created_at: string | Date;
    }[]
  >`
    select e.id::text as id, e.request_id, r.reference, r.title, e.type, e.label, e.comment,
           au.name as actor_name, e.created_at
    from public.request_events e
    join public.requests r on r.id = e.request_id
    left join public.memberships am on am.id = e.actor_membership_id
    left join public.users au on au.id = am.user_id
    where e.organization_id = ${orgId}
      and e.type in ('submitted', 'step_approved', 'step_refused', 'approved', 'refused')
    order by e.id desc
    limit 10
  `;
  const recentActivity: ActivityItemDTO[] = activityRows.map((item) => ({
    id: item.id,
    requestId: item.request_id,
    reference: item.reference,
    title: item.title,
    type: item.type,
    label: item.label,
    comment: item.comment,
    actorName: item.actor_name,
    createdAt: toIso(item.created_at)!,
  }));
  return { stats, byProcess, recentActivity };
}

export function createNotificationRoutes(deps: Deps): Hono<AppEnv> {
  const { sql } = deps;
  const routes = new Hono<AppEnv>();
  const requireAuth = createAuthMiddleware(sql);

  routes.get("/", requireAuth, async (c) => {
    const auth = getAuth(c);
    const limitParam = Number(c.req.query("limit") ?? "30");
    const limit = Number.isFinite(limitParam)
      ? Math.min(Math.max(Math.trunc(limitParam), 1), 60)
      : 30;
    const rows = await sql<
      {
        id: string;
        type: string;
        request_id: string | null;
        title: string;
        body: string;
        read_at: string | Date | null;
        created_at: string | Date;
      }[]
    >`
      select id, type, request_id, title, body, read_at, created_at
      from public.notifications
      where recipient_membership_id = ${auth.membership.id} and organization_id = ${auth.org.id}
      order by created_at desc, id desc
      limit ${limit}
    `;
    const [countRow] = await sql<{ count: number }[]>`
      select count(*)::int as count from public.notifications
      where recipient_membership_id = ${auth.membership.id} and organization_id = ${auth.org.id} and read_at is null
    `;
    const notifications: NotificationDTO[] = rows.map((row) => ({
      id: row.id,
      type: row.type,
      requestId: row.request_id,
      title: row.title,
      body: row.body,
      readAt: toIso(row.read_at),
      createdAt: toIso(row.created_at)!,
    }));
    const response: NotificationsResponse = {
      notifications,
      unreadCount: countRow?.count ?? 0,
    };
    return c.json(response);
  });

  routes.post("/:id/read", requireAuth, async (c) => {
    const auth = getAuth(c);
    const id = assertUuid(c.req.param("id"));
    const updated = await sql`
      update public.notifications set read_at = coalesce(read_at, now())
      where id = ${id} and recipient_membership_id = ${auth.membership.id} and organization_id = ${auth.org.id}
      returning id
    `;
    if (updated.length === 0) throw notFound("Notification introuvable.");
    return c.json({ ok: true });
  });

  routes.post("/read-all", requireAuth, async (c) => {
    const auth = getAuth(c);
    await sql`
      update public.notifications set read_at = now()
      where recipient_membership_id = ${auth.membership.id} and organization_id = ${auth.org.id} and read_at is null
    `;
    return c.json({ ok: true });
  });

  return routes;
}

export function createDashboardRoutes(deps: Deps): Hono<AppEnv> {
  const { sql } = deps;
  const routes = new Hono<AppEnv>();
  const requireAuth = createAuthMiddleware(sql);

  routes.get("/", requireAuth, async (c) => {
    const auth = getAuth(c);
    const myTasks = await loadMyTasks(sql, auth);
    const adminData = auth.membership.isAdmin ? await loadAdminStats(sql, auth.org.id) : null;

    const decisionRows = await sql<
      {
        id: string;
        request_id: string;
        reference: string | null;
        title: string;
        type: string;
        label: string | null;
        comment: string | null;
        created_at: string | Date;
      }[]
    >`
      select e.id::text as id, e.request_id, r.reference, r.title, e.type, e.label, e.comment, e.created_at
      from public.request_events e
      join public.requests r on r.id = e.request_id
      where e.organization_id = ${auth.org.id} and e.actor_membership_id = ${auth.membership.id}
        and e.type in ('step_approved', 'step_refused')
      order by e.id desc
      limit 5
    `;
    const myRecentDecisions: DecisionItemDTO[] = decisionRows.map((row) => ({
      eventId: row.id,
      requestId: row.request_id,
      reference: row.reference,
      title: row.title,
      decision: row.type === "step_approved" ? "approved" : "refused",
      nodeLabel: row.label,
      comment: row.comment,
      createdAt: toIso(row.created_at)!,
    }));

    const mine = await listRequests(sql, auth, { scope: "mine" });
    const open = mine.requests.filter((item) =>
      ["draft", "pending", "in_progress"].includes(item.status),
    );
    const recent = mine.requests
      .filter((item) => item.status === "approved" || item.status === "refused")
      .slice(0, 5);
    const counts: Record<RequestStatus, number> = {
      draft: 0,
      pending: 0,
      in_progress: 0,
      approved: 0,
      refused: 0,
    };
    const countRows = await sql<{ status: RequestStatus; count: number }[]>`
      select status, count(*)::int as count from public.requests
      where organization_id = ${auth.org.id} and requester_membership_id = ${auth.membership.id}
      group by status
    `;
    for (const row of countRows) counts[row.status] = row.count;

    const processRows = await sql<
      { id: string; name: string; description: string; prefix: string }[]
    >`
      select p.id, p.name, p.description, p.prefix
      from public.processes p
      join public.process_versions v on v.process_id = p.id and v.status = 'published'
      where p.organization_id = ${auth.org.id} and p.archived_at is null
      order by lower(p.name) asc
    `;

    const response: DashboardResponse = {
      isAdmin: auth.membership.isAdmin,
      stats: adminData?.stats ?? null,
      byProcess: adminData?.byProcess ?? [],
      recentActivity: adminData?.recentActivity ?? [],
      myTasks,
      myRecentDecisions,
      myRequests: { open, recent, counts },
      processesToStart: processRows,
    };
    return c.json(response);
  });

  return routes;
}

export function createSandboxRoutes(deps: Deps): Hono<AppEnv> {
  const { sql } = deps;
  const routes = new Hono<AppEnv>();
  const limiter = createRateLimiter();

  routes.post("/session", async (c) => {
    limiter.check(`sandbox-session:${clientKey(c)}`, 60, 10 * 60 * 1000);
    await ensureDemoOrganization(deps);
    const token = randomToken(32);
    const tokenHash = await sha256Hex(token);
    const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
    await sql`
      insert into public.sandbox_sessions (token_hash, expires_at) values (${tokenHash}, ${expiresAt})
    `;
    return c.json({ token }, 201);
  });

  return routes;
}

export function createInternalRoutes(deps: Deps): Hono<AppEnv> {
  const { sql, config } = deps;
  const routes = new Hono<AppEnv>();

  const assertInternalToken = (provided: string | undefined): void => {
    if (!config.demoResetToken || provided !== config.demoResetToken) {
      throw new ApiError(403, "FORBIDDEN", "Jeton interne invalide.");
    }
  };

  routes.post("/demo-reset", async (c) => {
    assertInternalToken(c.req.header("x-demo-reset-token") ?? "");
    await resetDemoOrganization(deps);
    return c.json({ ok: true });
  });

  routes.post("/process-outbox", async (c) => {
    assertInternalToken(c.req.header("x-demo-reset-token") ?? "");
    const processed = await processOutbox(sql, config);
    return c.json({ ok: true, processed });
  });

  return routes;
}

export function createMetaRoutes(deps: Deps): Hono<AppEnv> {
  const { sql, config } = deps;
  const routes = new Hono<AppEnv>();

  routes.get("/health", async (c) => {
    await sql`select 1`;
    return c.json({ ok: true });
  });

  routes.get("/meta", async (c) => {
    return c.json({
      devMail: config.devMail,
      emailDelivery: config.emailDelivery,
    });
  });

  routes.get("/dev/mail", async (c) => {
    if (!config.devMail) throw notFound();
    const to = c.req.query("to")?.trim().toLowerCase();
    const rows = await sql<
      {
        id: string;
        to_email: string;
        subject: string;
        html: string;
        text: string;
        status: string;
        created_at: string | Date;
      }[]
    >`
      select id, to_email, subject, html, text, status, created_at
      from public.email_outbox
      where (${to ?? null}::text is null or lower(to_email) = ${to ?? null})
      order by created_at desc
      limit 40
    `;
    return c.json({
      emails: rows.map((row) => ({
        id: row.id,
        to: row.to_email,
        subject: row.subject,
        html: row.html,
        text: row.text,
        status: row.status,
        createdAt: toIso(row.created_at)!,
      })),
    });
  });

  return routes;
}
