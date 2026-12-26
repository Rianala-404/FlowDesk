import { Hono } from "hono";
import { z } from "zod";
import type {
  ProcessDetailDTO,
  ProcessListItemDTO,
  VersionDetailDTO,
  VersionSummaryDTO,
} from "../../shared/api";
import {
  formSchemaSchema,
  workflowSchema,
  type FormSchema,
  type WorkflowDefinition,
  type WorkflowNode,
} from "../../shared/schemas";
import {
  hasWorkflowErrors,
  validateWorkflow,
  type WorkflowIssue,
} from "../../shared/workflow/validate";
import {
  createAuthMiddleware,
  getAuth,
  requireAdmin,
  type AppEnv,
  type AuthContext,
} from "../auth";
import type { Db } from "../db";
import type { Deps } from "../deps";
import { ApiError, conflict, notFound } from "../errors";
import { assertUuid, parseJson, toIso } from "../http";

interface ProcessRow {
  id: string;
  name: string;
  description: string;
  prefix: string;
  archived_at: string | Date | null;
  created_at: string | Date;
  updated_at: string | Date;
}

interface VersionRow {
  id: string;
  process_id: string;
  version_number: number;
  status: "draft" | "published" | "retired";
  form_schema: FormSchema;
  workflow: WorkflowDefinition;
  created_at: string | Date;
  updated_at: string | Date;
  published_at: string | Date | null;
  published_by_name: string | null;
  request_count: number;
}

function defaultWorkflow(): WorkflowDefinition {
  return {
    nodes: [
      { id: "start", type: "start", label: "Soumission" },
      {
        id: "approval_1",
        type: "approval",
        label: "Validation du responsable",
        assignee: { type: "requester_manager" },
      },
      { id: "end_approved", type: "end", outcome: "approved", label: "Demande approuvée" },
    ],
    edges: [
      { id: "edge_1", from: "start", to: "approval_1" },
      { id: "edge_2", from: "approval_1", to: "end_approved" },
    ],
  };
}

function normalizeLetters(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toUpperCase()
    .replace(/[^A-Z]/g, "");
}

function derivePrefix(name: string, existing: Set<string>): string {
  const letters = normalizeLetters(name);
  const base = (letters.slice(0, 4) || "PR").padEnd(2, "X");
  const candidates: string[] = [base];
  if (letters.length > 4) candidates.push(letters.slice(0, 5));
  if (letters.length > 5) candidates.push(letters.slice(0, 6));
  const stem = (letters.slice(0, 2) || "PR").padEnd(2, "P");
  for (const first of "ABCDEFGHIJKLMNOPQRSTUVWXYZ") {
    for (const second of "ABCDEFGHIJKLMNOPQRSTUVWXYZ") {
      candidates.push(`${stem}${first}${second}`);
    }
  }
  return candidates.find((candidate) => !existing.has(candidate)) ?? base;
}

function toSummary(row: VersionRow): VersionSummaryDTO {
  return {
    id: row.id,
    versionNumber: row.version_number,
    status: row.status,
    createdAt: toIso(row.created_at)!,
    updatedAt: toIso(row.updated_at)!,
    publishedAt: toIso(row.published_at),
    publishedByName: row.published_by_name,
    requestCount: row.request_count,
  };
}

function toVersionDetail(row: VersionRow): VersionDetailDTO {
  return {
    ...toSummary(row),
    formSchema: row.form_schema,
    workflow: row.workflow,
  };
}

async function loadVersionRows(sql: Db, processId: string): Promise<VersionRow[]> {
  return sql<VersionRow[]>`
    select v.id, v.process_id, v.version_number, v.status, v.form_schema, v.workflow,
           v.created_at, v.updated_at, v.published_at, pu.name as published_by_name,
           (select count(*)::int from public.requests r
            where r.version_id = v.id and r.status <> 'draft') as request_count
    from public.process_versions v
    left join public.memberships pm on pm.id = v.published_by
    left join public.users pu on pu.id = pm.user_id
    where v.process_id = ${processId}
    order by v.version_number desc
  `;
}

async function loadProcess(sql: Db, orgId: string, processId: string): Promise<ProcessRow> {
  const rows = await sql<ProcessRow[]>`
    select id, name, description, prefix, archived_at, created_at, updated_at
    from public.processes where id = ${processId} and organization_id = ${orgId}
  `;
  const row = rows[0];
  if (!row) throw notFound("Processus introuvable.");
  return row;
}

async function loadVersionWithPublisher(sql: Db, versionId: string): Promise<VersionRow> {
  const rows = await sql<VersionRow[]>`
    select v.id, v.process_id, v.version_number, v.status, v.form_schema, v.workflow,
           v.created_at, v.updated_at, v.published_at, pu.name as published_by_name,
           (select count(*)::int from public.requests r
            where r.version_id = v.id and r.status <> 'draft') as request_count
    from public.process_versions v
    left join public.memberships pm on pm.id = v.published_by
    left join public.users pu on pu.id = pm.user_id
    where v.id = ${versionId}
  `;
  const row = rows[0];
  if (!row) throw notFound("Version introuvable.");
  return row;
}

export async function getProcessDetail(
  sql: Db,
  auth: AuthContext,
  processId: string,
): Promise<ProcessDetailDTO> {
  const process = await loadProcess(sql, auth.org.id, processId);
  const isAdmin = auth.membership.isAdmin;
  const versionRows = await loadVersionRows(sql, processId);
  const publishedRow = versionRows.find((row) => row.status === "published") ?? null;
  const draftRow = versionRows.find((row) => row.status === "draft") ?? null;
  if (!isAdmin && (process.archived_at || !publishedRow)) {
    throw notFound("Processus introuvable.");
  }
  const visibleVersions = isAdmin
    ? versionRows
    : versionRows.filter((row) => row.status !== "draft");
  return {
    process: {
      id: process.id,
      name: process.name,
      description: process.description,
      prefix: process.prefix,
      archivedAt: toIso(process.archived_at),
      createdAt: toIso(process.created_at)!,
      updatedAt: toIso(process.updated_at)!,
    },
    published: publishedRow ? toVersionDetail(publishedRow) : null,
    draft: isAdmin && draftRow ? toVersionDetail(draftRow) : null,
    versions: visibleVersions.map(toSummary),
    canEdit: isAdmin,
    canCreateDraft: isAdmin && !draftRow && !process.archived_at,
  };
}

async function validatePublishTargets(
  sql: Db,
  orgId: string,
  workflow: WorkflowDefinition,
): Promise<WorkflowIssue[]> {
  const issues: WorkflowIssue[] = [];
  const approvals = workflow.nodes.filter(
    (node): node is Extract<WorkflowNode, { type: "approval" }> => node.type === "approval",
  );
  for (const node of approvals) {
    if (node.assignee.type === "member") {
      const rows = await sql`
        select id from public.memberships
        where id = ${node.assignee.membershipId} and organization_id = ${orgId} and status = 'active'
      `;
      if (rows.length === 0) {
        issues.push({
          level: "error",
          code: "target_member_unavailable",
          message: `Le collaborateur désigné pour « ${node.label} » n’est plus actif dans l’espace.`,
          nodeId: node.id,
        });
      }
    } else if (node.assignee.type === "role") {
      const rows = await sql`
        select id from public.roles
        where id = ${node.assignee.roleId} and organization_id = ${orgId} and archived_at is null
      `;
      if (rows.length === 0) {
        issues.push({
          level: "error",
          code: "target_role_unavailable",
          message: `Le rôle désigné pour « ${node.label} » n’existe plus ou a été archivé.`,
          nodeId: node.id,
        });
      }
    }
  }
  return issues;
}

export function createProcessRoutes(deps: Deps): Hono<AppEnv> {
  const { sql } = deps;
  const routes = new Hono<AppEnv>();
  const requireAuth = createAuthMiddleware(sql);

  routes.get("/", requireAuth, async (c) => {
    const auth = getAuth(c);
    const rows = await sql<
      {
        id: string;
        name: string;
        description: string;
        prefix: string;
        archived_at: string | Date | null;
        updated_at: string | Date;
        published_version_number: number | null;
        published_at: string | Date | null;
        draft_version_number: number | null;
        request_count: number;
      }[]
    >`
      select p.id, p.name, p.description, p.prefix, p.archived_at, p.updated_at,
             pub.version_number as published_version_number, pub.published_at,
             draft.version_number as draft_version_number,
             (select count(*)::int from public.requests r
              where r.process_id = p.id and r.status <> 'draft') as request_count
      from public.processes p
      left join public.process_versions pub on pub.process_id = p.id and pub.status = 'published'
      left join public.process_versions draft on draft.process_id = p.id and draft.status = 'draft'
      where p.organization_id = ${auth.org.id}
        and (${auth.membership.isAdmin} or (p.archived_at is null and pub.id is not null))
      order by (p.archived_at is not null) asc, lower(p.name) asc
    `;
    const processes: ProcessListItemDTO[] = rows.map((row) => ({
      id: row.id,
      name: row.name,
      description: row.description,
      prefix: row.prefix,
      archivedAt: toIso(row.archived_at),
      publishedVersionNumber: row.published_version_number,
      publishedAt: toIso(row.published_at),
      hasDraft: auth.membership.isAdmin && row.draft_version_number !== null,
      draftVersionNumber: auth.membership.isAdmin ? row.draft_version_number : null,
      requestCount: row.request_count,
      updatedAt: toIso(row.updated_at)!,
    }));
    return c.json({ processes });
  });

  routes.post("/", requireAuth, async (c) => {
    const auth = getAuth(c);
    requireAdmin(auth);
    const body = await parseJson(
      c,
      z.object({
        name: z.string().trim().min(2, "Le nom doit contenir au moins 2 caractères").max(120),
        description: z.string().trim().max(600).optional(),
        prefix: z
          .string()
          .trim()
          .toUpperCase()
          .regex(/^[A-Z]{2,6}$/, "Le préfixe doit contenir 2 à 6 lettres majuscules")
          .optional(),
      }),
    );
    const countRows = await sql<{ count: number }[]>`
      select count(*)::int as count from public.processes where organization_id = ${auth.org.id}
    `;
    if ((countRows[0]?.count ?? 0) >= 40) {
      throw conflict("PROCESS_LIMIT", "Vous avez atteint la limite de 40 processus.");
    }
    const existingRows = await sql<{ prefix: string }[]>`
      select prefix from public.processes where organization_id = ${auth.org.id}
    `;
    const existing = new Set(existingRows.map((row) => row.prefix));
    const prefix = body.prefix ?? derivePrefix(body.name, existing);
    if (existing.has(prefix)) {
      throw new ApiError(
        409,
        "PREFIX_TAKEN",
        "Ce préfixe de référence est déjà utilisé par un autre processus.",
        {
          fields: { prefix: "Préfixe déjà utilisé." },
        },
      );
    }
    const workflow = defaultWorkflow();
    let processId: string;
    try {
      processId = await sql.begin(async (tx) => {
        const [process] = await tx<{ id: string }[]>`
          insert into public.processes (organization_id, name, description, prefix, created_by)
          values (${auth.org.id}, ${body.name}, ${body.description ?? ""}, ${prefix}, ${auth.membership.id})
          returning id
        `;
        await tx`
          insert into public.process_versions (process_id, organization_id, version_number, status, form_schema, workflow, created_by)
          values (${process!.id}, ${auth.org.id}, 1, 'draft', ${tx.json({ fields: [] })}, ${tx.json(workflow)}, ${auth.membership.id})
        `;
        return process!.id;
      });
    } catch (error) {
      if ((error as { code?: string }).code === "23505") {
        throw new ApiError(
          409,
          "PREFIX_TAKEN",
          "Ce préfixe de référence est déjà utilisé par un autre processus.",
          {
            fields: { prefix: "Préfixe déjà utilisé." },
          },
        );
      }
      throw error;
    }
    return c.json({ id: processId, prefix }, 201);
  });

  routes.get("/:id", requireAuth, async (c) => {
    const auth = getAuth(c);
    const processId = assertUuid(c.req.param("id"));
    return c.json(await getProcessDetail(sql, auth, processId));
  });

  routes.patch("/:id", requireAuth, async (c) => {
    const auth = getAuth(c);
    requireAdmin(auth);
    const processId = assertUuid(c.req.param("id"));
    await loadProcess(sql, auth.org.id, processId);
    const body = await parseJson(
      c,
      z.object({
        name: z
          .string()
          .trim()
          .min(2, "Le nom doit contenir au moins 2 caractères")
          .max(120)
          .optional(),
        description: z.string().trim().max(600).optional(),
      }),
    );
    await sql`
      update public.processes
      set name = coalesce(${body.name ?? null}, name),
          description = coalesce(${body.description ?? null}, description),
          updated_at = now()
      where id = ${processId} and organization_id = ${auth.org.id}
    `;
    const process = await loadProcess(sql, auth.org.id, processId);
    return c.json({
      id: process.id,
      name: process.name,
      description: process.description,
      prefix: process.prefix,
    });
  });

  routes.post("/:id/archive", requireAuth, async (c) => {
    const auth = getAuth(c);
    requireAdmin(auth);
    const processId = assertUuid(c.req.param("id"));
    await loadProcess(sql, auth.org.id, processId);
    await sql`
      update public.processes set archived_at = coalesce(archived_at, now()), updated_at = now()
      where id = ${processId} and organization_id = ${auth.org.id}
    `;
    return c.json({ ok: true });
  });

  routes.post("/:id/restore", requireAuth, async (c) => {
    const auth = getAuth(c);
    requireAdmin(auth);
    const processId = assertUuid(c.req.param("id"));
    await loadProcess(sql, auth.org.id, processId);
    await sql`
      update public.processes set archived_at = null, updated_at = now()
      where id = ${processId} and organization_id = ${auth.org.id}
    `;
    return c.json({ ok: true });
  });

  routes.post("/:id/draft", requireAuth, async (c) => {
    const auth = getAuth(c);
    requireAdmin(auth);
    const processId = assertUuid(c.req.param("id"));
    const process = await loadProcess(sql, auth.org.id, processId);
    if (process.archived_at) {
      throw conflict("PROCESS_ARCHIVED", "Restaurez le processus avant de le modifier.");
    }
    const versionRows = await loadVersionRows(sql, processId);
    const existingDraft = versionRows.find((row) => row.status === "draft");
    if (existingDraft) return c.json({ versionId: existingDraft.id });
    const published = versionRows.find((row) => row.status === "published");
    const nextNumber = Math.max(0, ...versionRows.map((row) => row.version_number)) + 1;
    const formSchema = published?.form_schema ?? { fields: [] };
    const workflow = published?.workflow ?? defaultWorkflow();
    const [created] = await sql<{ id: string }[]>`
      insert into public.process_versions (process_id, organization_id, version_number, status, form_schema, workflow, created_by)
      values (${processId}, ${auth.org.id}, ${nextNumber}, 'draft', ${sql.json(formSchema)}, ${sql.json(workflow)}, ${auth.membership.id})
      returning id
    `;
    return c.json({ versionId: created!.id }, 201);
  });

  routes.put("/:id/draft", requireAuth, async (c) => {
    const auth = getAuth(c);
    requireAdmin(auth);
    const processId = assertUuid(c.req.param("id"));
    const process = await loadProcess(sql, auth.org.id, processId);
    if (process.archived_at) {
      throw conflict("PROCESS_ARCHIVED", "Restaurez le processus avant de le modifier.");
    }
    const body = await parseJson(
      c,
      z.object({
        formSchema: formSchemaSchema,
        workflow: workflowSchema,
      }),
    );
    const draftRows = await sql<{ id: string }[]>`
      select id from public.process_versions
      where process_id = ${processId} and organization_id = ${auth.org.id} and status = 'draft'
    `;
    const draft = draftRows[0];
    if (!draft) {
      throw conflict("NO_DRAFT", "Créez d’abord un brouillon de nouvelle version.");
    }
    await sql`
      update public.process_versions
      set form_schema = ${sql.json(body.formSchema)}, workflow = ${sql.json(body.workflow)}, updated_at = now()
      where id = ${draft.id}
    `;
    await sql`update public.processes set updated_at = now() where id = ${processId}`;
    return c.json({ ok: true });
  });

  routes.delete("/:id/draft", requireAuth, async (c) => {
    const auth = getAuth(c);
    requireAdmin(auth);
    const processId = assertUuid(c.req.param("id"));
    await loadProcess(sql, auth.org.id, processId);
    const deleted = await sql`
      delete from public.process_versions
      where process_id = ${processId} and organization_id = ${auth.org.id} and status = 'draft'
      returning id
    `;
    if (deleted.length === 0) throw notFound("Aucun brouillon à supprimer.");
    return c.body(null, 204);
  });

  routes.post("/:id/draft/publish", requireAuth, async (c) => {
    const auth = getAuth(c);
    requireAdmin(auth);
    const processId = assertUuid(c.req.param("id"));
    const process = await loadProcess(sql, auth.org.id, processId);
    if (process.archived_at) {
      throw conflict("PROCESS_ARCHIVED", "Restaurez le processus avant de le publier.");
    }
    const versionRows = await loadVersionRows(sql, processId);
    const draft = versionRows.find((row) => row.status === "draft");
    if (!draft) throw conflict("NO_DRAFT", "Aucun brouillon à publier.");
    const parsedForm = formSchemaSchema.safeParse(draft.form_schema);
    const parsedWorkflow = workflowSchema.safeParse(draft.workflow);
    if (!parsedForm.success || !parsedWorkflow.success) {
      throw new ApiError(422, "VALIDATION_FAILED", "Le brouillon contient des données invalides.");
    }
    const structuralIssues = validateWorkflow(parsedWorkflow.data, parsedForm.data);
    const targetIssues = await validatePublishTargets(sql, auth.org.id, parsedWorkflow.data);
    const issues = [...structuralIssues, ...targetIssues];
    if (hasWorkflowErrors(issues)) {
      throw new ApiError(
        422,
        "VALIDATION_FAILED",
        "Corrigez les erreurs du circuit avant de publier.",
        {
          issues,
        },
      );
    }
    let publishedId = "";
    await sql.begin(async (tx) => {
      await tx`
        update public.process_versions set status = 'retired', updated_at = now()
        where process_id = ${processId} and organization_id = ${auth.org.id} and status = 'published'
      `;
      const [updated] = await tx<{ id: string }[]>`
        update public.process_versions
        set status = 'published', published_at = now(), published_by = ${auth.membership.id},
            form_schema = ${tx.json(parsedForm.data)}, workflow = ${tx.json(parsedWorkflow.data)},
            updated_at = now()
        where id = ${draft.id} and status = 'draft'
        returning id
      `;
      if (!updated)
        throw conflict("PUBLISH_CONFLICT", "Le brouillon a été modifié entre-temps. Réessayez.");
      publishedId = updated.id;
      await tx`update public.processes set updated_at = now() where id = ${processId}`;
    });
    const row = await loadVersionWithPublisher(sql, publishedId);
    return c.json(toVersionDetail(row));
  });

  return routes;
}
