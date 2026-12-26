import type {
  AttachmentDTO,
  PendingTaskSummaryDTO,
  RequestDetailDTO,
  RequestEventDTO,
  RequestListItemDTO,
  RequestListResponse,
  RequestStatus,
  TaskDTO,
} from "../../shared/api";
import type { FormAnswers, FormSchema, WorkflowDefinition } from "../../shared/schemas";
import { formSchemaSchema, workflowSchema } from "../../shared/schemas";
import { validateAnswers } from "../../shared/form/validate";
import {
  EngineError,
  applyApprovalDecision,
  createRequestState,
  type EngineActivation,
  type EngineEvent,
  type EngineState,
} from "../../shared/workflow/engine";
import type { AuthContext } from "../auth";
import type { Db, Tx } from "../db";
import type { Deps } from "../deps";
import {
  enqueueEmail,
  processOutboxSafely,
  requestApprovedTemplate,
  requestRefusedTemplate,
  taskAssignedTemplate,
} from "../emails";
import { ApiError, conflict, forbidden, notFound } from "../errors";
import { appLink, toIso } from "../http";

export function computeRequestTitle(form: FormSchema, data: FormAnswers, fallback: string): string {
  for (const field of form.fields) {
    if (field.type === "short_text" || field.type === "long_text") {
      const value = data[field.id];
      if (typeof value === "string" && value.trim()) {
        const normalized = value.trim().replace(/\s+/g, " ");
        return normalized.length > 90 ? `${normalized.slice(0, 87)}…` : normalized;
      }
    }
  }
  return fallback;
}

interface EventInput {
  orgId: string;
  requestId: string;
  type: string;
  actorMembershipId?: string | null;
  nodeId?: string | null;
  label?: string | null;
  comment?: string | null;
  payload?: Record<string, unknown>;
}

export async function insertEvent(tx: Db, input: EventInput): Promise<void> {
  await tx`
    insert into public.request_events (organization_id, request_id, actor_membership_id, type, node_id, label, comment, payload)
    values (
      ${input.orgId}, ${input.requestId}, ${input.actorMembershipId ?? null}, ${input.type},
      ${input.nodeId ?? null}, ${input.label ?? null}, ${input.comment ?? null},
      ${tx.json(input.payload ?? {})}
    )
  `;
}

interface NotifyInput {
  orgId: string;
  membershipId: string;
  type: string;
  requestId: string;
  title: string;
  body: string;
}

export async function insertNotification(tx: Db, input: NotifyInput): Promise<void> {
  await tx`
    insert into public.notifications (organization_id, recipient_membership_id, type, request_id, title, body)
    values (${input.orgId}, ${input.membershipId}, ${input.type}, ${input.requestId}, ${input.title}, ${input.body})
  `;
}

async function activeAdminIds(tx: Db, orgId: string): Promise<string[]> {
  const rows = await tx<{ id: string }[]>`
    select id from public.memberships
    where organization_id = ${orgId} and is_admin = true and status = 'active'
  `;
  return rows.map((row) => row.id);
}

export async function recordEngineEvents(
  tx: Db,
  orgId: string,
  requestId: string,
  workflow: WorkflowDefinition,
  events: EngineEvent[],
): Promise<void> {
  for (const event of events) {
    if (event.type === "condition_taken") {
      const node = workflow.nodes.find((item) => item.id === event.nodeId);
      await insertEvent(tx, {
        orgId,
        requestId,
        type: "condition_taken",
        nodeId: event.nodeId,
        label: node?.label || "Condition",
        payload: { branch: event.branch, summary: event.summary },
      });
    } else if (event.type === "parallel_started") {
      const node = workflow.nodes.find((item) => item.id === event.nodeId);
      await insertEvent(tx, {
        orgId,
        requestId,
        type: "parallel_started",
        nodeId: event.nodeId,
        label: node?.label || "Validations parallèles",
        payload: { branches: event.branches },
      });
    } else if (event.type === "parallel_joined") {
      const node = workflow.nodes.find((item) => item.id === event.nodeId);
      await insertEvent(tx, {
        orgId,
        requestId,
        type: "parallel_joined",
        nodeId: event.nodeId,
        label: node?.label || "Regroupement",
      });
    }
  }
}

export interface ActivationContext {
  tx: Tx;
  deps: Deps;
  org: { id: string; name: string; isDemo: boolean };
  requestId: string;
  reference: string;
  requestTitle: string;
  requesterMembershipId: string;
  requesterName: string;
  processName: string;
}

interface ResolvedTarget {
  assignmentType: "member" | "role" | "requester_manager" | "fallback_admin";
  membershipId: string | null;
  roleId: string | null;
  fallback: boolean;
  targetUnavailable: boolean;
}

async function resolveTarget(
  tx: Db,
  orgId: string,
  activation: EngineActivation,
  requesterMembershipId: string,
): Promise<ResolvedTarget> {
  const rule = activation.assignee;
  if (rule.type === "member") {
    const rows = await tx<{ id: string }[]>`
      select id from public.memberships
      where id = ${rule.membershipId} and organization_id = ${orgId} and status = 'active'
    `;
    if (rows[0]) {
      return {
        assignmentType: "member",
        membershipId: rows[0].id,
        roleId: null,
        fallback: false,
        targetUnavailable: false,
      };
    }
  } else if (rule.type === "role") {
    const roleRows = await tx<{ id: string }[]>`
      select id from public.roles
      where id = ${rule.roleId} and organization_id = ${orgId} and archived_at is null
    `;
    if (roleRows[0]) {
      const members = await tx<{ id: string }[]>`
        select m.id from public.membership_roles mr
        join public.memberships m on m.id = mr.membership_id
        where mr.role_id = ${rule.roleId} and m.organization_id = ${orgId} and m.status = 'active'
        limit 1
      `;
      if (members[0]) {
        return {
          assignmentType: "role",
          membershipId: null,
          roleId: rule.roleId,
          fallback: false,
          targetUnavailable: false,
        };
      }
    }
  } else {
    const managerRows = await tx<{ id: string }[]>`
      select manager.id
      from public.memberships requester
      join public.memberships manager on manager.id = requester.manager_id
      where requester.id = ${requesterMembershipId}
        and requester.organization_id = ${orgId}
        and manager.organization_id = ${orgId}
        and manager.status = 'active'
    `;
    if (managerRows[0]) {
      return {
        assignmentType: "requester_manager",
        membershipId: managerRows[0].id,
        roleId: null,
        fallback: false,
        targetUnavailable: false,
      };
    }
  }
  return {
    assignmentType: "fallback_admin",
    membershipId: null,
    roleId: null,
    fallback: true,
    targetUnavailable: true,
  };
}

async function recipientsForTarget(
  tx: Db,
  orgId: string,
  target: ResolvedTarget,
): Promise<string[]> {
  if (target.assignmentType === "member" || target.assignmentType === "requester_manager") {
    return target.membershipId ? [target.membershipId] : [];
  }
  if (target.assignmentType === "role" && target.roleId) {
    const rows = await tx<{ id: string }[]>`
      select m.id from public.membership_roles mr
      join public.memberships m on m.id = mr.membership_id
      where mr.role_id = ${target.roleId} and m.organization_id = ${orgId} and m.status = 'active'
      order by m.created_at asc
    `;
    return rows.map((row) => row.id);
  }
  return activeAdminIds(tx, orgId);
}

export async function applyActivations(
  context: ActivationContext,
  activations: EngineActivation[],
): Promise<void> {
  const { tx, deps, org } = context;
  for (const activation of activations) {
    const target = await resolveTarget(tx, org.id, activation, context.requesterMembershipId);
    const [task] = await tx<{ id: string }[]>`
      insert into public.request_tasks (
        organization_id, request_id, node_id, node_label, assignment_type,
        assignee_membership_id, assignee_role_id, fallback
      )
      values (
        ${org.id}, ${context.requestId}, ${activation.nodeId}, ${activation.label},
        ${target.assignmentType}, ${target.membershipId}, ${target.roleId}, ${target.fallback}
      )
      returning id
    `;
    void task;
    if (target.targetUnavailable) {
      await insertEvent(tx, {
        orgId: org.id,
        requestId: context.requestId,
        type: "fallback_assigned",
        nodeId: activation.nodeId,
        label: activation.label,
        payload: { reason: "target_unavailable", requestedType: activation.assignee.type },
      });
    }
    const recipients = await recipientsForTarget(tx, org.id, target);
    for (const membershipId of recipients) {
      await insertNotification(tx, {
        orgId: org.id,
        membershipId,
        type: "task_assigned",
        requestId: context.requestId,
        title: target.fallback ? "Validation à reprendre" : "Nouvelle validation à traiter",
        body: target.fallback
          ? `Responsable indisponible : l’étape « ${activation.label} » de « ${context.requestTitle} » (${context.reference}) vous est confiée en tant qu’administrateur.`
          : `${context.requesterName} a soumis « ${context.requestTitle} » (${context.reference}) : ${activation.label}.`,
      });
      if (!org.isDemo) {
        const userRows = await tx<{ name: string; email: string }[]>`
          select u.name, u.email from public.memberships m
          join public.users u on u.id = m.user_id
          where m.id = ${membershipId}
        `;
        const user = userRows[0];
        if (user) {
          await enqueueEmail(tx, {
            organizationId: org.id,
            to: user.email,
            toName: user.name,
            content: taskAssignedTemplate({
              assigneeName: user.name,
              requesterName: context.requesterName,
              processName: context.processName,
              requestTitle: context.requestTitle,
              reference: context.reference,
              stepLabel: activation.label,
              url: appLink(deps.config, `/app/demandes/${context.requestId}`),
            }),
          });
        }
      }
    }
  }
}

export function canActOnTask(
  auth: AuthContext,
  task: {
    status: string;
    assignee_membership_id: string | null;
    assignee_role_id: string | null;
    fallback: boolean;
  },
): boolean {
  if (task.status !== "pending") return false;
  if (task.assignee_membership_id && task.assignee_membership_id === auth.membership.id)
    return true;
  if (task.assignee_role_id && auth.membership.roleIds.includes(task.assignee_role_id)) return true;
  if (task.fallback && auth.membership.isAdmin) return true;
  return false;
}

interface RequestJoinRow {
  id: string;
  organization_id: string;
  process_id: string;
  version_id: string;
  reference: string | null;
  requester_membership_id: string;
  title: string;
  data: FormAnswers;
  status: RequestStatus;
  engine_state: EngineState;
  revision: number;
  submitted_at: string | Date | null;
  decided_at: string | Date | null;
  created_at: string | Date;
  updated_at: string | Date;
  process_name: string;
  process_prefix: string;
  form_schema: FormSchema;
  workflow: WorkflowDefinition;
  version_number: number;
  version_published_at: string | Date | null;
  requester_name: string;
}

const REQUEST_JOIN_SELECT = `
  r.id, r.organization_id, r.process_id, r.version_id, r.reference, r.requester_membership_id,
  r.title, r.data, r.status, r.engine_state, r.revision, r.submitted_at, r.decided_at,
  r.created_at, r.updated_at,
  p.name as process_name, p.prefix as process_prefix,
  v.form_schema, v.workflow, v.version_number, v.published_at as version_published_at,
  ru.name as requester_name
`;

export async function submitRequest(
  deps: Deps,
  auth: AuthContext,
  requestId: string,
): Promise<void> {
  const { sql, config } = deps;
  await sql.begin(async (tx) => {
    const rows = await tx<RequestJoinRow[]>`
      select ${tx.unsafe(REQUEST_JOIN_SELECT)}
      from public.requests r
      join public.processes p on p.id = r.process_id
      join public.process_versions v on v.id = r.version_id
      join public.memberships rm on rm.id = r.requester_membership_id
      join public.users ru on ru.id = rm.user_id
      where r.id = ${requestId} and r.organization_id = ${auth.org.id}
      for update of r
    `;
    const row = rows[0];
    if (!row) throw notFound("Demande introuvable.");
    if (row.requester_membership_id !== auth.membership.id) {
      throw forbidden("Seul le demandeur peut soumettre cette demande.");
    }
    if (row.status !== "draft") {
      throw conflict("ALREADY_SUBMITTED", "Cette demande a déjà été soumise.");
    }
    const archived = await tx<{ archived_at: string | Date | null }[]>`
      select archived_at from public.processes where id = ${row.process_id}
    `;
    if (archived[0]?.archived_at) {
      throw conflict(
        "PROCESS_ARCHIVED",
        "Ce processus est archivé et n’accepte plus de nouvelles demandes.",
      );
    }
    const form = formSchemaSchema.parse(row.form_schema);
    const workflow = workflowSchema.parse(row.workflow);
    const attachmentFields = await tx<{ field_id: string }[]>`
      select distinct field_id from public.attachments where request_id = ${requestId}
    `;
    const validation = validateAnswers(form, row.data ?? {}, {
      mode: "submit",
      fileFieldIds: attachmentFields.map((item) => item.field_id),
    });
    if (!validation.ok) {
      throw new ApiError(
        422,
        "VALIDATION_ERROR",
        "Certaines réponses sont incomplètes ou invalides.",
        {
          fields: validation.errors,
        },
      );
    }
    const state = createRequestState(workflow, form, validation.data);
    const title = computeRequestTitle(form, validation.data, row.process_name);
    const year = new Date().getUTCFullYear();
    const [counter] = await tx<{ last_value: number }[]>`
      insert into public.reference_counters (organization_id, prefix, year, last_value)
      values (${auth.org.id}, ${row.process_prefix}, ${year}, 1)
      on conflict (organization_id, prefix, year)
      do update set last_value = public.reference_counters.last_value + 1
      returning last_value
    `;
    const reference = `${row.process_prefix}-${year}-${String(counter!.last_value).padStart(6, "0")}`;
    const final = state.outcome !== "pending";
    const nextStatus: RequestStatus =
      state.outcome === "approved"
        ? "approved"
        : state.outcome === "refused"
          ? "refused"
          : "pending";
    await tx`
      update public.requests
      set reference = ${reference}, title = ${title}, data = ${tx.json(validation.data)},
          status = ${nextStatus}, engine_state = ${tx.json(state.state)}, revision = revision + 1,
          submitted_at = now(), decided_at = ${final ? tx`now()` : null}, updated_at = now()
      where id = ${requestId}
    `;
    await insertEvent(tx, {
      orgId: auth.org.id,
      requestId,
      actorMembershipId: auth.membership.id,
      type: "submitted",
      label: "Demande soumise",
    });
    await recordEngineEvents(tx, auth.org.id, requestId, workflow, state.events);
    await applyActivations(
      {
        tx,
        deps,
        org: auth.org,
        requestId,
        reference,
        requestTitle: title,
        requesterMembershipId: auth.membership.id,
        requesterName: auth.user.name,
        processName: row.process_name,
      },
      state.activations,
    );
    if (final) {
      await insertEvent(tx, {
        orgId: auth.org.id,
        requestId,
        type: nextStatus,
        label: nextStatus === "approved" ? "Demande approuvée" : "Demande refusée",
      });
      if (nextStatus === "approved") {
        await insertNotification(tx, {
          orgId: auth.org.id,
          membershipId: auth.membership.id,
          type: "request_approved",
          requestId,
          title: "Demande approuvée",
          body: `Votre demande « ${title} » (${reference}) a été approuvée.`,
        });
        await enqueueEmail(tx, {
          organizationId: auth.org.id,
          skip: auth.org.isDemo,
          to: auth.user.email,
          toName: auth.user.name,
          content: requestApprovedTemplate({
            requesterName: auth.user.name,
            requestTitle: title,
            reference,
            processName: row.process_name,
            url: appLink(config, `/app/demandes/${requestId}`),
          }),
        });
      } else {
        await insertNotification(tx, {
          orgId: auth.org.id,
          membershipId: auth.membership.id,
          type: "request_refused",
          requestId,
          title: "Demande refusée",
          body: `Votre demande « ${title} » (${reference}) a été refusée.`,
        });
        await enqueueEmail(tx, {
          organizationId: auth.org.id,
          skip: auth.org.isDemo,
          to: auth.user.email,
          toName: auth.user.name,
          content: requestRefusedTemplate({
            requesterName: auth.user.name,
            requestTitle: title,
            reference,
            processName: row.process_name,
            comment: "",
            url: appLink(config, `/app/demandes/${requestId}`),
          }),
        });
      }
    }
  });
  await processOutboxSafely(sql, config);
}

async function cancelPendingTasks(
  tx: Tx,
  auth: AuthContext,
  requestId: string,
  reference: string,
  excludeTaskId: string,
  actorName: string,
): Promise<void> {
  const pending = await tx<
    {
      id: string;
      assignee_membership_id: string | null;
      assignee_role_id: string | null;
      fallback: boolean;
    }[]
  >`
    select id, assignee_membership_id, assignee_role_id, fallback
    from public.request_tasks
    where request_id = ${requestId} and status = 'pending' and id <> ${excludeTaskId}
    for update
  `;
  if (pending.length === 0) return;
  await tx`
    update public.request_tasks set status = 'cancelled', updated_at = now()
    where request_id = ${requestId} and status = 'pending' and id <> ${excludeTaskId}
  `;
  const notified = new Set<string>();
  for (const task of pending) {
    const recipients = await recipientsForTarget(tx, auth.org.id, {
      assignmentType: task.fallback ? "fallback_admin" : task.assignee_role_id ? "role" : "member",
      membershipId: task.assignee_membership_id,
      roleId: task.assignee_role_id,
      fallback: task.fallback,
      targetUnavailable: false,
    });
    for (const membershipId of recipients) {
      if (membershipId === auth.membership.id || notified.has(membershipId)) continue;
      notified.add(membershipId);
      await insertNotification(tx, {
        orgId: auth.org.id,
        membershipId,
        type: "task_cancelled",
        requestId,
        title: "Demande clôturée",
        body: `La demande ${reference} a été refusée par ${actorName} : votre validation n’est plus nécessaire.`,
      });
    }
  }
}

async function finalizeRefused(
  tx: Tx,
  deps: Deps,
  auth: AuthContext,
  context: {
    requestId: string;
    reference: string;
    requestTitle: string;
    processName: string;
    requesterMembershipId: string;
    requesterName: string;
    requesterEmail: string;
    comment: string;
    actorTaskId?: string;
  },
): Promise<void> {
  const { config } = deps;
  if (context.actorTaskId) {
    await cancelPendingTasks(
      tx,
      auth,
      context.requestId,
      context.reference,
      context.actorTaskId,
      auth.user.name,
    );
  } else {
    await tx`
      update public.request_tasks set status = 'cancelled', updated_at = now()
      where request_id = ${context.requestId} and status = 'pending'
    `;
  }
  await tx`
    update public.requests
    set status = 'refused', engine_state = '{"tokens":[]}'::jsonb, decided_at = now(),
        revision = revision + 1, updated_at = now()
    where id = ${context.requestId}
  `;
  await insertEvent(tx, {
    orgId: auth.org.id,
    requestId: context.requestId,
    type: "refused",
    label: "Demande refusée",
  });
  const selfRefusal = context.requesterMembershipId === auth.membership.id;
  if (!selfRefusal) {
    await insertNotification(tx, {
      orgId: auth.org.id,
      membershipId: context.requesterMembershipId,
      type: "request_refused",
      requestId: context.requestId,
      title: "Demande refusée",
      body: `« ${context.requestTitle} » (${context.reference}) a été refusée par ${auth.user.name}.`,
    });
    await enqueueEmail(tx, {
      organizationId: auth.org.id,
      skip: auth.org.isDemo,
      to: context.requesterEmail,
      toName: context.requesterName,
      content: requestRefusedTemplate({
        requesterName: context.requesterName,
        requestTitle: context.requestTitle,
        reference: context.reference,
        processName: context.processName,
        comment: context.comment,
        url: appLink(config, `/app/demandes/${context.requestId}`),
      }),
    });
  }
}

export interface DecideInput {
  taskId: string;
  decision: "approved" | "refused";
  comment?: string;
}

export async function decideRequest(
  deps: Deps,
  auth: AuthContext,
  requestId: string,
  input: DecideInput,
): Promise<void> {
  const { sql, config } = deps;
  const comment = (input.comment ?? "").trim().slice(0, 1500);
  if (input.decision === "refused" && comment.length === 0) {
    throw new ApiError(422, "VALIDATION_ERROR", "Indiquez le motif du refus.", {
      fields: { comment: "Le motif est obligatoire pour un refus." },
    });
  }
  await sql.begin(async (tx) => {
    const rows = await tx<(RequestJoinRow & { requester_email: string })[]>`
      select ${tx.unsafe(REQUEST_JOIN_SELECT)}, ru.email as requester_email
      from public.requests r
      join public.processes p on p.id = r.process_id
      join public.process_versions v on v.id = r.version_id
      join public.memberships rm on rm.id = r.requester_membership_id
      join public.users ru on ru.id = rm.user_id
      where r.id = ${requestId} and r.organization_id = ${auth.org.id}
      for update of r
    `;
    const row = rows[0];
    if (!row) throw notFound("Demande introuvable.");
    if (row.status === "draft")
      throw conflict("REQUEST_NOT_SUBMITTED", "Cette demande n’a pas encore été soumise.");
    if (row.status === "approved" || row.status === "refused") {
      throw conflict("REQUEST_CLOSED", "Cette demande est déjà clôturée.");
    }
    const tasks = await tx<
      {
        id: string;
        node_id: string;
        node_label: string;
        status: string;
        assignee_membership_id: string | null;
        assignee_role_id: string | null;
        fallback: boolean;
      }[]
    >`
      select id, node_id, node_label, status, assignee_membership_id, assignee_role_id, fallback
      from public.request_tasks
      where id = ${input.taskId} and request_id = ${requestId}
      for update
    `;
    const task = tasks[0];
    if (!task) throw notFound("Tâche introuvable.");
    if (task.status !== "pending") {
      throw conflict("TASK_ALREADY_HANDLED", "Cette validation a déjà été traitée ou annulée.");
    }
    if (!canActOnTask(auth, task)) {
      throw forbidden("Cette validation ne vous est pas attribuée.");
    }
    const form = formSchemaSchema.parse(row.form_schema);
    const workflow = workflowSchema.parse(row.workflow);
    let result;
    try {
      result = applyApprovalDecision(
        workflow,
        form,
        row.engine_state ?? { tokens: [] },
        row.data ?? {},
        { nodeId: task.node_id, decision: input.decision },
      );
    } catch (error) {
      if (error instanceof EngineError) {
        throw conflict("ENGINE_STATE", "Le circuit a changé d’état. Rechargez la demande.");
      }
      throw error;
    }
    await tx`
      update public.request_tasks
      set status = ${input.decision}, resolved_by = ${auth.membership.id}, resolved_at = now(),
          comment = ${comment || null}, updated_at = now()
      where id = ${task.id}
    `;
    await insertEvent(tx, {
      orgId: auth.org.id,
      requestId,
      actorMembershipId: auth.membership.id,
      type: input.decision === "approved" ? "step_approved" : "step_refused",
      nodeId: task.node_id,
      label: task.node_label,
      comment: comment || null,
    });

    const context = {
      requestId,
      reference: row.reference ?? "",
      requestTitle: row.title,
      processName: row.process_name,
      requesterMembershipId: row.requester_membership_id,
      requesterName: row.requester_name,
      requesterEmail: row.requester_email,
    };

    if (input.decision === "refused" || result.outcome === "refused") {
      await finalizeRefused(tx, deps, auth, {
        ...context,
        comment,
        actorTaskId: task.id,
      });
      return;
    }

    const finalApproved = result.outcome === "approved";
    await tx`
      update public.requests
      set status = ${finalApproved ? "approved" : "in_progress"},
          engine_state = ${tx.json(result.state)},
          decided_at = ${finalApproved ? tx`now()` : null},
          revision = revision + 1, updated_at = now()
      where id = ${requestId}
    `;
    await recordEngineEvents(tx, auth.org.id, requestId, workflow, result.events);
    await applyActivations(
      {
        tx,
        deps,
        org: auth.org,
        requestId,
        reference: context.reference,
        requestTitle: context.requestTitle,
        requesterMembershipId: context.requesterMembershipId,
        requesterName: context.requesterName,
        processName: context.processName,
      },
      result.activations,
    );
    if (finalApproved) {
      await insertEvent(tx, {
        orgId: auth.org.id,
        requestId,
        type: "approved",
        label: "Demande approuvée",
      });
      if (context.requesterMembershipId !== auth.membership.id) {
        await insertNotification(tx, {
          orgId: auth.org.id,
          membershipId: context.requesterMembershipId,
          type: "request_approved",
          requestId,
          title: "Demande approuvée",
          body: `Votre demande « ${context.requestTitle} » (${context.reference}) a été approuvée.`,
        });
        await enqueueEmail(tx, {
          organizationId: auth.org.id,
          skip: auth.org.isDemo,
          to: context.requesterEmail,
          toName: context.requesterName,
          content: requestApprovedTemplate({
            requesterName: context.requesterName,
            requestTitle: context.requestTitle,
            reference: context.reference,
            processName: context.processName,
            url: appLink(config, `/app/demandes/${requestId}`),
          }),
        });
      }
    } else if (context.requesterMembershipId !== auth.membership.id) {
      await insertNotification(tx, {
        orgId: auth.org.id,
        membershipId: context.requesterMembershipId,
        type: "step_approved",
        requestId,
        title: "Votre demande avance",
        body: `« ${task.node_label} » a été approuvée par ${auth.user.name} pour « ${context.requestTitle} » (${context.reference}).`,
      });
    }
  });
  await processOutboxSafely(sql, config);
}

export async function addComment(
  deps: Deps,
  auth: AuthContext,
  requestId: string,
  rawComment: string,
): Promise<void> {
  const { sql } = deps;
  const comment = rawComment.trim();
  if (comment.length < 1 || comment.length > 1500) {
    throw new ApiError(
      422,
      "VALIDATION_ERROR",
      "Le commentaire doit contenir entre 1 et 1500 caractères.",
      {
        fields: { comment: "1 à 1500 caractères." },
      },
    );
  }
  await sql.begin(async (tx) => {
    const rows = await tx<
      {
        id: string;
        reference: string | null;
        requester_membership_id: string;
        status: RequestStatus;
      }[]
    >`
      select id, reference, requester_membership_id, status from public.requests
      where id = ${requestId} and organization_id = ${auth.org.id}
      for update
    `;
    const row = rows[0];
    if (!row) throw notFound("Demande introuvable.");
    if (row.status === "draft") throw notFound("Demande introuvable.");
    const taskRows = await tx<
      {
        status: string;
        assignee_membership_id: string | null;
        assignee_role_id: string | null;
        fallback: boolean;
      }[]
    >`
      select status, assignee_membership_id, assignee_role_id, fallback
      from public.request_tasks where request_id = ${requestId}
    `;
    const isRequester = row.requester_membership_id === auth.membership.id;
    const hasTask = taskRows.some(
      (task) =>
        task.assignee_membership_id === auth.membership.id ||
        (task.assignee_role_id !== null &&
          auth.membership.roleIds.includes(task.assignee_role_id)) ||
        (task.fallback && auth.membership.isAdmin),
    );
    if (!isRequester && !auth.membership.isAdmin && !hasTask)
      throw notFound("Demande introuvable.");
    await insertEvent(tx, {
      orgId: auth.org.id,
      requestId,
      actorMembershipId: auth.membership.id,
      type: "comment_added",
      comment,
    });
    const recipients = new Set<string>();
    if (!isRequester) recipients.add(row.requester_membership_id);
    for (const task of taskRows) {
      if (task.status !== "pending") continue;
      if (task.assignee_membership_id) recipients.add(task.assignee_membership_id);
      if (task.assignee_role_id) {
        const members = await tx<{ id: string }[]>`
          select m.id from public.membership_roles mr
          join public.memberships m on m.id = mr.membership_id
          where mr.role_id = ${task.assignee_role_id} and m.organization_id = ${auth.org.id} and m.status = 'active'
        `;
        for (const member of members) recipients.add(member.id);
      }
      if (task.fallback) {
        for (const adminId of await activeAdminIds(tx, auth.org.id)) recipients.add(adminId);
      }
    }
    recipients.delete(auth.membership.id);
    const excerpt = comment.length > 140 ? `${comment.slice(0, 137)}…` : comment;
    for (const membershipId of recipients) {
      await insertNotification(tx, {
        orgId: auth.org.id,
        membershipId,
        type: "comment_added",
        requestId,
        title: "Nouveau commentaire",
        body: `${auth.user.name} a commenté ${row.reference ?? "une demande"} : ${excerpt}`,
      });
    }
  });
}

interface TaskRow {
  id: string;
  node_id: string;
  node_label: string;
  assignment_type: "member" | "role" | "requester_manager" | "fallback_admin";
  assignee_membership_id: string | null;
  assignee_role_id: string | null;
  fallback: boolean;
  status: "pending" | "approved" | "refused" | "cancelled";
  resolved_by: string | null;
  resolved_at: string | Date | null;
  comment: string | null;
  created_at: string | Date;
  updated_at: string | Date;
  role_name: string | null;
  assignee_name: string | null;
  resolver_name: string | null;
}

function taskAssigneeLabel(row: {
  fallback: boolean;
  assignee_role_id: string | null;
  role_name?: string | null;
  assignee_name?: string | null;
}): string {
  if (row.fallback) return "Administrateurs";
  if (row.assignee_role_id) return row.role_name ?? "Rôle";
  return row.assignee_name ?? "Collaborateur indisponible";
}

async function loadTasksForRequests(
  sql: Db,
  requestIds: string[],
): Promise<Map<string, TaskRow[]>> {
  const map = new Map<string, TaskRow[]>();
  if (requestIds.length === 0) return map;
  const rows = await sql<(TaskRow & { request_id: string })[]>`
    select t.id, t.request_id, t.node_id, t.node_label, t.assignment_type,
           t.assignee_membership_id, t.assignee_role_id, t.fallback, t.status,
           t.resolved_by, t.resolved_at, t.comment, t.created_at, t.updated_at,
           r.name as role_name, au.name as assignee_name, rsu.name as resolver_name
    from public.request_tasks t
    left join public.roles r on r.id = t.assignee_role_id
    left join public.memberships am on am.id = t.assignee_membership_id
    left join public.users au on au.id = am.user_id
    left join public.memberships rsm on rsm.id = t.resolved_by
    left join public.users rsu on rsu.id = rsm.user_id
    where t.request_id in ${sql(requestIds)}
    order by t.created_at asc, t.id asc
  `;
  for (const row of rows) {
    const list = map.get(row.request_id) ?? [];
    list.push(row);
    map.set(row.request_id, list);
  }
  return map;
}

interface ListQueryFilters {
  scope?: string;
  status?: string;
  processId?: string;
  search?: string;
}

export async function listRequests(
  sql: Db,
  auth: AuthContext,
  filters: ListQueryFilters,
): Promise<RequestListResponse> {
  const scope = filters.scope ?? "mine";
  if (scope === "all" && !auth.membership.isAdmin) {
    throw forbidden("Seuls les administrateurs peuvent consulter toutes les demandes.");
  }
  if (!["mine", "assigned", "all"].includes(scope)) {
    throw new ApiError(400, "INVALID_SCOPE", "Vue de demandes inconnue.");
  }
  if (
    filters.status &&
    !["draft", "pending", "in_progress", "approved", "refused"].includes(filters.status)
  ) {
    throw new ApiError(400, "INVALID_STATUS", "Statut inconnu.");
  }

  const conditions = [sql`r.organization_id = ${auth.org.id}`];
  if (scope === "mine") {
    conditions.push(sql`r.requester_membership_id = ${auth.membership.id}`);
  } else if (scope === "assigned") {
    conditions.push(sql`r.status not in ('draft', 'approved', 'refused')`);
    if (auth.membership.isAdmin) {
      conditions.push(sql`exists (
        select 1 from public.request_tasks t
        where t.request_id = r.id and t.status = 'pending' and (
          t.assignee_membership_id = ${auth.membership.id}
          or (t.assignee_role_id is not null and exists (
            select 1 from public.membership_roles mr
            where mr.membership_id = ${auth.membership.id} and mr.role_id = t.assignee_role_id))
          or t.fallback = true
        )
      )`);
    } else {
      conditions.push(sql`exists (
        select 1 from public.request_tasks t
        where t.request_id = r.id and t.status = 'pending' and (
          t.assignee_membership_id = ${auth.membership.id}
          or (t.assignee_role_id is not null and exists (
            select 1 from public.membership_roles mr
            where mr.membership_id = ${auth.membership.id} and mr.role_id = t.assignee_role_id))
        )
      )`);
    }
  } else {
    conditions.push(sql`r.status <> 'draft'`);
  }
  if (filters.status) conditions.push(sql`r.status = ${filters.status}`);
  if (filters.processId) conditions.push(sql`r.process_id = ${filters.processId}`);
  const search = filters.search?.trim();
  if (search) {
    const pattern = `%${search.replace(/[%_]/g, (match) => `\\${match}`)}%`;
    conditions.push(sql`(
      coalesce(r.reference, '') ilike ${pattern}
      or r.title ilike ${pattern}
      or ru.name ilike ${pattern}
    )`);
  }
  const where = conditions.reduce((acc, part) => sql`${acc} and ${part}`);
  const orderBy =
    scope === "assigned"
      ? sql`r.submitted_at asc nulls last, r.id asc`
      : sql`r.updated_at desc, r.id desc`;

  const rows = await sql<
    {
      id: string;
      reference: string | null;
      title: string;
      status: RequestStatus;
      process_id: string;
      process_name: string;
      process_prefix: string;
      requester_membership_id: string;
      requester_name: string;
      created_at: string | Date;
      submitted_at: string | Date | null;
      decided_at: string | Date | null;
      updated_at: string | Date;
    }[]
  >`
    select r.id, r.reference, r.title, r.status, r.process_id,
           p.name as process_name, p.prefix as process_prefix,
           r.requester_membership_id, ru.name as requester_name,
           r.created_at, r.submitted_at, r.decided_at, r.updated_at
    from public.requests r
    join public.processes p on p.id = r.process_id
    join public.memberships rm on rm.id = r.requester_membership_id
    join public.users ru on ru.id = rm.user_id
    where ${where}
    order by ${orderBy}
    limit 100
  `;
  const taskMap = await loadTasksForRequests(
    sql,
    rows.map((row) => row.id),
  );
  const requests: RequestListItemDTO[] = rows.map((row) => {
    const pendingTasks: PendingTaskSummaryDTO[] = (taskMap.get(row.id) ?? [])
      .filter((task) => task.status === "pending")
      .map((task) => ({
        id: task.id,
        nodeId: task.node_id,
        nodeLabel: task.node_label,
        assigneeLabel: taskAssigneeLabel(task),
        mine: canActOnTask(auth, task),
      }));
    return {
      id: row.id,
      reference: row.reference,
      title: row.title,
      status: row.status,
      processId: row.process_id,
      processName: row.process_name,
      processPrefix: row.process_prefix,
      requesterMembershipId: row.requester_membership_id,
      requesterName: row.requester_name,
      createdAt: toIso(row.created_at)!,
      submittedAt: toIso(row.submitted_at),
      decidedAt: toIso(row.decided_at),
      updatedAt: toIso(row.updated_at)!,
      pendingTasks,
      myPendingTaskId: pendingTasks.find((task) => task.mine)?.id ?? null,
      isMine: row.requester_membership_id === auth.membership.id,
    };
  });

  const [assignedCount] = await sql<{ count: number }[]>`
    select count(distinct r.id)::int as count
    from public.requests r
    where r.organization_id = ${auth.org.id}
      and r.status in ('pending', 'in_progress')
      and exists (
        select 1 from public.request_tasks t
        where t.request_id = r.id and t.status = 'pending' and (
          t.assignee_membership_id = ${auth.membership.id}
          or (t.assignee_role_id is not null and exists (
            select 1 from public.membership_roles mr
            where mr.membership_id = ${auth.membership.id} and mr.role_id = t.assignee_role_id))
          or (t.fallback = true and ${auth.membership.isAdmin}::boolean)
        )
      )
  `;
  const [mineOpenCount] = await sql<{ count: number }[]>`
    select count(*)::int as count from public.requests
    where organization_id = ${auth.org.id}
      and requester_membership_id = ${auth.membership.id}
      and status in ('draft', 'pending', 'in_progress')
  `;
  return {
    requests,
    summary: { toTreat: assignedCount?.count ?? 0, mineOpen: mineOpenCount?.count ?? 0 },
  };
}

export async function getRequestDetail(
  sql: Db,
  auth: AuthContext,
  requestId: string,
): Promise<RequestDetailDTO> {
  const rows = await sql<RequestJoinRow[]>`
    select ${sql.unsafe(REQUEST_JOIN_SELECT)}
    from public.requests r
    join public.processes p on p.id = r.process_id
    join public.process_versions v on v.id = r.version_id
    join public.memberships rm on rm.id = r.requester_membership_id
    join public.users ru on ru.id = rm.user_id
    where r.id = ${requestId} and r.organization_id = ${auth.org.id}
  `;
  const row = rows[0];
  if (!row) throw notFound("Demande introuvable.");
  const isRequester = row.requester_membership_id === auth.membership.id;
  const isDraft = row.status === "draft";
  const taskMap = await loadTasksForRequests(sql, [requestId]);
  const taskRows = taskMap.get(requestId) ?? [];
  const hasSubmittedTask = taskRows.some(
    (task) =>
      task.assignee_membership_id === auth.membership.id ||
      (task.assignee_role_id !== null && auth.membership.roleIds.includes(task.assignee_role_id)) ||
      (task.fallback && auth.membership.isAdmin),
  );
  if (isDraft) {
    if (!isRequester) throw notFound("Demande introuvable.");
  } else if (!isRequester && !auth.membership.isAdmin && !hasSubmittedTask) {
    throw notFound("Demande introuvable.");
  }

  const tasks: TaskDTO[] = taskRows.map((task) => ({
    id: task.id,
    nodeId: task.node_id,
    nodeLabel: task.node_label,
    assignmentType: task.assignment_type,
    assigneeLabel: taskAssigneeLabel(task),
    status: task.status,
    fallback: task.fallback,
    resolvedByMembershipId: task.resolved_by,
    resolvedByName: task.resolver_name,
    resolvedAt: toIso(task.resolved_at),
    comment: task.comment,
    createdAt: toIso(task.created_at)!,
    canAct:
      !isDraft && row.status !== "approved" && row.status !== "refused" && canActOnTask(auth, task),
  }));

  const eventRows = await sql<
    {
      id: string;
      type: string;
      node_id: string | null;
      label: string | null;
      comment: string | null;
      actor_membership_id: string | null;
      actor_name: string | null;
      payload: Record<string, unknown>;
      created_at: string | Date;
    }[]
  >`
    select e.id::text as id, e.type, e.node_id, e.label, e.comment, e.actor_membership_id,
           au.name as actor_name, e.payload, e.created_at
    from public.request_events e
    left join public.memberships am on am.id = e.actor_membership_id
    left join public.users au on au.id = am.user_id
    where e.request_id = ${requestId}
    order by e.id asc
  `;
  const events: RequestEventDTO[] = eventRows.map((event) => ({
    id: event.id,
    type: event.type,
    nodeId: event.node_id,
    label: event.label,
    comment: event.comment,
    actorMembershipId: event.actor_membership_id,
    actorName: event.actor_name,
    payload: event.payload ?? {},
    createdAt: toIso(event.created_at)!,
  }));

  const attachmentRows = await sql<
    {
      id: string;
      field_id: string;
      file_name: string;
      mime_type: string;
      size_bytes: number;
      created_at: string | Date;
    }[]
  >`
    select id, field_id, file_name, mime_type, size_bytes, created_at
    from public.attachments where request_id = ${requestId} order by created_at asc
  `;
  const attachments: AttachmentDTO[] = attachmentRows.map((item) => ({
    id: item.id,
    fieldId: item.field_id,
    fileName: item.file_name,
    mimeType: item.mime_type,
    sizeBytes: item.size_bytes,
    createdAt: toIso(item.created_at)!,
  }));

  const myPendingTask = tasks.find((task) => task.canAct) ?? null;
  return {
    request: {
      id: row.id,
      reference: row.reference,
      title: row.title || row.process_name,
      status: row.status,
      data: row.data ?? {},
      submittedAt: toIso(row.submitted_at),
      decidedAt: toIso(row.decided_at),
      createdAt: toIso(row.created_at)!,
      updatedAt: toIso(row.updated_at)!,
      process: { id: row.process_id, name: row.process_name, prefix: row.process_prefix },
      version: {
        id: row.version_id,
        versionNumber: row.version_number,
        publishedAt: toIso(row.version_published_at),
      },
      requester: { membershipId: row.requester_membership_id, name: row.requester_name },
    },
    formSchema: formSchemaSchema.parse(row.form_schema),
    workflow: workflowSchema.parse(row.workflow),
    tasks,
    events,
    attachments,
    myPendingTaskId: myPendingTask?.id ?? null,
    permissions: {
      canEditDraft: isDraft && isRequester,
      canSubmit: isDraft && isRequester,
      canDecide: tasks.some((task) => task.canAct),
      canComment: !isDraft && (isRequester || auth.membership.isAdmin || hasSubmittedTask),
      canManageAttachments: isDraft && isRequester,
    },
  };
}
