import { Hono } from "hono";
import { z } from "zod";
import { LIMITS, formSchemaSchema, type FormSchema } from "../../shared/schemas";
import { validateAnswers } from "../../shared/form/validate";
import type { AttachmentDTO, NewRequestFormDTO, RequestDetailDTO } from "../../shared/api";
import { createAuthMiddleware, getAuth, type AppEnv, type AuthContext } from "../auth";
import type { Db } from "../db";
import type { Deps } from "../deps";
import { ApiError, conflict, forbidden, notFound } from "../errors";
import { assertUuid, parseJson, toIso } from "../http";
import {
  addComment,
  computeRequestTitle,
  decideRequest,
  getRequestDetail,
  listRequests,
  submitRequest,
} from "../services/requests";

const ALLOWED_MIME = new Set([
  "application/pdf",
  "image/png",
  "image/jpeg",
  "image/webp",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  "text/csv",
  "text/plain",
]);

function startsWith(bytes: Uint8Array, signature: number[], offset = 0): boolean {
  if (bytes.length < offset + signature.length) return false;
  return signature.every((value, index) => bytes[offset + index] === value);
}

function matchesMagic(mime: string, bytes: Uint8Array): boolean {
  switch (mime) {
    case "application/pdf":
      return startsWith(bytes, [0x25, 0x50, 0x44, 0x46]);
    case "image/png":
      return startsWith(bytes, [0x89, 0x50, 0x4e, 0x47]);
    case "image/jpeg":
      return startsWith(bytes, [0xff, 0xd8, 0xff]);
    case "image/webp":
      return (
        startsWith(bytes, [0x52, 0x49, 0x46, 0x46]) &&
        startsWith(bytes, [0x57, 0x45, 0x42, 0x50], 8)
      );
    case "application/vnd.openxmlformats-officedocument.wordprocessingml.document":
    case "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet":
      return startsWith(bytes, [0x50, 0x4b, 0x03, 0x04]);
    case "text/csv":
    case "text/plain":
      return !bytes.includes(0);
    default:
      return false;
  }
}

function sanitizeFileName(name: string): string {
  const base = name.split(/[\\/]/).pop() ?? "fichier";
  const cleaned = Array.from(base)
    .filter((character) => {
      const code = character.charCodeAt(0);
      return code >= 32 && code !== 127 && !'"<>|:*?'.includes(character);
    })
    .join("")
    .trim()
    .slice(0, 180);
  return cleaned || "fichier";
}

interface DraftRow {
  id: string;
  requester_membership_id: string;
  status: string;
  form_schema: FormSchema;
  process_name: string;
}

async function loadOwnedDraft(sql: Db, auth: AuthContext, requestId: string): Promise<DraftRow> {
  const rows = await sql<DraftRow[]>`
    select r.id, r.requester_membership_id, r.status, v.form_schema, p.name as process_name
    from public.requests r
    join public.process_versions v on v.id = r.version_id
    join public.processes p on p.id = r.process_id
    where r.id = ${requestId} and r.organization_id = ${auth.org.id}
  `;
  const row = rows[0];
  if (!row) throw notFound("Demande introuvable.");
  if (row.requester_membership_id !== auth.membership.id) {
    throw forbidden("Seul le demandeur peut modifier ce brouillon.");
  }
  if (row.status !== "draft") {
    throw conflict("NOT_DRAFT", "Cette demande a déjà été soumise : elle n’est plus modifiable.");
  }
  return row;
}

async function findVisibleAttachment(
  sql: Db,
  auth: AuthContext,
  requestId: string,
  attachmentId: string,
): Promise<{ file_name: string; mime_type: string; size_bytes: number; content: Uint8Array }> {
  // La lecture passe par le contrôle d’accès complet de la demande.
  await getRequestDetail(sql, auth, requestId);
  const rows = await sql<
    {
      file_name: string;
      mime_type: string;
      size_bytes: number;
      content: Uint8Array;
    }[]
  >`
    select file_name, mime_type, size_bytes, content
    from public.attachments
    where id = ${attachmentId} and request_id = ${requestId} and organization_id = ${auth.org.id}
  `;
  const row = rows[0];
  if (!row) throw notFound("Pièce jointe introuvable.");
  return row;
}

export function createRequestRoutes(deps: Deps): Hono<AppEnv> {
  const { sql } = deps;
  const routes = new Hono<AppEnv>();
  const requireAuth = createAuthMiddleware(sql);

  routes.get("/processes", requireAuth, async (c) => {
    const auth = getAuth(c);
    const rows = await sql<{ id: string; name: string; description: string; prefix: string }[]>`
      select p.id, p.name, p.description, p.prefix
      from public.processes p
      join public.process_versions v on v.process_id = p.id and v.status = 'published'
      where p.organization_id = ${auth.org.id} and p.archived_at is null
      order by lower(p.name) asc
    `;
    return c.json({ processes: rows });
  });

  routes.get("/new/:processId", requireAuth, async (c) => {
    const auth = getAuth(c);
    const processId = assertUuid(c.req.param("processId"));
    const rows = await sql<
      {
        process_id: string;
        name: string;
        description: string;
        prefix: string;
        version_id: string;
        version_number: number;
        form_schema: FormSchema;
      }[]
    >`
      select p.id as process_id, p.name, p.description, p.prefix,
             v.id as version_id, v.version_number, v.form_schema
      from public.processes p
      join public.process_versions v on v.process_id = p.id and v.status = 'published'
      where p.id = ${processId} and p.organization_id = ${auth.org.id} and p.archived_at is null
    `;
    const row = rows[0];
    if (!row) throw notFound("Ce processus n’est pas publié ou n’existe pas.");
    const payload: NewRequestFormDTO = {
      process: {
        id: row.process_id,
        name: row.name,
        description: row.description,
        prefix: row.prefix,
      },
      versionId: row.version_id,
      versionNumber: row.version_number,
      formSchema: formSchemaSchema.parse(row.form_schema),
    };
    return c.json(payload);
  });

  routes.get("/", requireAuth, async (c) => {
    const auth = getAuth(c);
    const scope = c.req.query("scope") ?? "mine";
    const status = c.req.query("status") || undefined;
    const search = c.req.query("search") || undefined;
    const processIdRaw = c.req.query("processId") || undefined;
    const processId = processIdRaw ? assertUuid(processIdRaw) : undefined;
    const result = await listRequests(sql, auth, { scope, status, processId, search });
    return c.json(result);
  });

  routes.post("/", requireAuth, async (c) => {
    const auth = getAuth(c);
    const body = await parseJson(c, z.object({ processId: z.uuid() }));
    const rows = await sql<{ version_id: string }[]>`
      select v.id as version_id
      from public.processes p
      join public.process_versions v on v.process_id = p.id and v.status = 'published'
      where p.id = ${body.processId} and p.organization_id = ${auth.org.id} and p.archived_at is null
    `;
    const row = rows[0];
    if (!row) throw notFound("Ce processus n’est pas publié ou n’existe pas.");
    const [created] = await sql<{ id: string }[]>`
      insert into public.requests (organization_id, process_id, version_id, requester_membership_id)
      values (${auth.org.id}, ${body.processId}, ${row.version_id}, ${auth.membership.id})
      returning id
    `;
    return c.json({ id: created!.id }, 201);
  });

  routes.get("/:id", requireAuth, async (c) => {
    const auth = getAuth(c);
    const requestId = assertUuid(c.req.param("id"));
    const detail: RequestDetailDTO = await getRequestDetail(sql, auth, requestId);
    return c.json(detail);
  });

  routes.patch("/:id", requireAuth, async (c) => {
    const auth = getAuth(c);
    const requestId = assertUuid(c.req.param("id"));
    const body = await parseJson(c, z.object({ data: z.unknown() }));
    const draft = await loadOwnedDraft(sql, auth, requestId);
    const form = formSchemaSchema.parse(draft.form_schema);
    const validation = validateAnswers(form, body.data, { mode: "draft" });
    if (!validation.ok) {
      throw new ApiError(422, "VALIDATION_ERROR", "Certaines réponses sont invalides.", {
        fields: validation.errors,
      });
    }
    const title = computeRequestTitle(form, validation.data, draft.process_name);
    await sql`
      update public.requests
      set data = ${sql.json(validation.data)}, title = ${title},
          revision = revision + 1, updated_at = now()
      where id = ${requestId} and requester_membership_id = ${auth.membership.id} and status = 'draft'
    `;
    return c.json({ ok: true, data: validation.data, title });
  });

  routes.post("/:id/attachments", requireAuth, async (c) => {
    const auth = getAuth(c);
    const requestId = assertUuid(c.req.param("id"));
    const draft = await loadOwnedDraft(sql, auth, requestId);
    let formData: Record<string, unknown>;
    try {
      formData = await c.req.parseBody();
    } catch {
      throw new ApiError(400, "INVALID_FORM_DATA", "Envoi de fichier invalide.");
    }
    const fieldId = formData.fieldId;
    const file = formData.file;
    if (typeof fieldId !== "string" || !fieldId) {
      throw new ApiError(422, "VALIDATION_ERROR", "Champ de pièce jointe manquant.", {
        fields: { fieldId: "Champ manquant." },
      });
    }
    if (!(file instanceof File)) {
      throw new ApiError(422, "VALIDATION_ERROR", "Aucun fichier reçu.", {
        fields: { file: "Choisissez un fichier." },
      });
    }
    const form = formSchemaSchema.parse(draft.form_schema);
    const field = form.fields.find((item) => item.id === fieldId);
    if (!field || field.type !== "file") {
      throw new ApiError(422, "VALIDATION_ERROR", "Ce champ n’accepte pas de pièce jointe.");
    }
    if (file.size <= 0) {
      throw new ApiError(422, "VALIDATION_ERROR", "Le fichier est vide.");
    }
    if (file.size > LIMITS.attachmentBytes) {
      throw new ApiError(413, "FILE_TOO_LARGE", "Chaque fichier est limité à 5 Mo.");
    }
    const mime = file.type || "application/octet-stream";
    if (!ALLOWED_MIME.has(mime)) {
      throw new ApiError(
        415,
        "UNSUPPORTED_FILE_TYPE",
        "Format non accepté. Formats autorisés : PDF, PNG, JPEG, WebP, Word, Excel, CSV, TXT.",
      );
    }
    const countRows = await sql<{ count: number }[]>`
      select count(*)::int as count from public.attachments where request_id = ${requestId}
    `;
    if ((countRows[0]?.count ?? 0) >= LIMITS.attachmentsPerRequest) {
      throw conflict(
        "ATTACHMENT_LIMIT",
        `Cette demande contient déjà ${LIMITS.attachmentsPerRequest} pièces jointes.`,
      );
    }
    const bytes = new Uint8Array(await file.arrayBuffer());
    if (!matchesMagic(mime, bytes)) {
      throw new ApiError(
        415,
        "UNSUPPORTED_FILE_TYPE",
        "Le contenu du fichier ne correspond pas à son format.",
      );
    }
    const quotaRows = await sql<{ total: number }[]>`
      select coalesce(sum(size_bytes), 0)::bigint as total
      from public.attachments where organization_id = ${auth.org.id}
    `;
    const used = Number(quotaRows[0]?.total ?? 0);
    if (used + bytes.length > LIMITS.orgStorageBytes) {
      throw new ApiError(
        413,
        "STORAGE_QUOTA",
        "L’espace de stockage de l’espace de travail est saturé (50 Mo).",
      );
    }
    const fileName = sanitizeFileName(file.name);
    const [created] = await sql<{ id: string; created_at: string | Date }[]>`
      insert into public.attachments (organization_id, request_id, field_id, file_name, mime_type, size_bytes, content, uploaded_by)
      values (${auth.org.id}, ${requestId}, ${fieldId}, ${fileName}, ${mime}, ${bytes.length}, ${bytes}, ${auth.membership.id})
      returning id, created_at
    `;
    const dto: AttachmentDTO = {
      id: created!.id,
      fieldId,
      fileName,
      mimeType: mime,
      sizeBytes: bytes.length,
      createdAt: toIso(created!.created_at)!,
    };
    return c.json(dto, 201);
  });

  routes.delete("/:id/attachments/:attachmentId", requireAuth, async (c) => {
    const auth = getAuth(c);
    const requestId = assertUuid(c.req.param("id"));
    const attachmentId = assertUuid(c.req.param("attachmentId"));
    await loadOwnedDraft(sql, auth, requestId);
    const deleted = await sql`
      delete from public.attachments
      where id = ${attachmentId} and request_id = ${requestId} and organization_id = ${auth.org.id}
      returning id
    `;
    if (deleted.length === 0) throw notFound("Pièce jointe introuvable.");
    return c.body(null, 204);
  });

  routes.get("/:id/attachments/:attachmentId/download", requireAuth, async (c) => {
    const auth = getAuth(c);
    const requestId = assertUuid(c.req.param("id"));
    const attachmentId = assertUuid(c.req.param("attachmentId"));
    const row = await findVisibleAttachment(sql, auth, requestId, attachmentId);
    const bytes = row.content instanceof Uint8Array ? row.content : new Uint8Array(row.content);
    const body = new Uint8Array(bytes);
    return new Response(body, {
      status: 200,
      headers: {
        "Content-Type": row.mime_type,
        "Content-Length": String(row.size_bytes),
        "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(row.file_name)}`,
        "X-Content-Type-Options": "nosniff",
        "Cache-Control": "private, no-store",
      },
    });
  });

  routes.post("/:id/submit", requireAuth, async (c) => {
    const auth = getAuth(c);
    const requestId = assertUuid(c.req.param("id"));
    await submitRequest(deps, auth, requestId);
    return c.json({ ok: true });
  });

  routes.delete("/:id", requireAuth, async (c) => {
    const auth = getAuth(c);
    const requestId = assertUuid(c.req.param("id"));
    await loadOwnedDraft(sql, auth, requestId);
    await sql`
      delete from public.requests
      where id = ${requestId} and requester_membership_id = ${auth.membership.id} and status = 'draft'
    `;
    return c.body(null, 204);
  });

  routes.post("/:id/decision", requireAuth, async (c) => {
    const auth = getAuth(c);
    const requestId = assertUuid(c.req.param("id"));
    const body = await parseJson(
      c,
      z.object({
        taskId: z.uuid(),
        decision: z.enum(["approved", "refused"]),
        comment: z.string().max(1500).optional(),
      }),
    );
    await decideRequest(deps, auth, requestId, body);
    return c.json({ ok: true });
  });

  routes.post("/:id/comments", requireAuth, async (c) => {
    const auth = getAuth(c);
    const requestId = assertUuid(c.req.param("id"));
    const body = await parseJson(c, z.object({ comment: z.string().min(1).max(1500) }));
    await addComment(deps, auth, requestId, body.comment);
    return c.json({ ok: true }, 201);
  });

  return routes;
}
