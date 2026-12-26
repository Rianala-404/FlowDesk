import type { FormAnswers, FormSchema, WorkflowDefinition, WorkflowNode } from "../shared/schemas";
import { formSchemaSchema, workflowSchema } from "../shared/schemas";
import { validateAnswers } from "../shared/form/validate";
import {
  applyApprovalDecision,
  createRequestState,
  type EngineActivation,
  type EngineEvent,
  type EngineState,
} from "../shared/workflow/engine";
import type { Deps } from "./deps";
import type { Sql, Tx } from "./db";
import { createSql } from "./db";
import { loadConfig } from "./env";
import { hashPassword, randomToken } from "./security";

const DEMO_ORG_NAME = "Miaraka Distribution";
const DEMO_EMAIL_DOMAIN = "miaraka.demo";

type UserKey = "aina" | "rado" | "fanja" | "hery";
type RoleKey = "direction" | "responsable" | "technicien" | "rh" | "compta";

interface SeedUser {
  userId: string;
  membershipId: string;
  name: string;
  email: string;
  managerId: string | null;
}

interface SeedRole {
  id: string;
  name: string;
}

interface SeedProcess {
  id: string;
  processId: string;
  name: string;
  prefix: string;
  form: FormSchema;
  workflow: WorkflowDefinition;
  versionId: string;
  versionNumber: number;
}

interface SeedStep {
  nodeId: string;
  decision: "approved" | "refused";
  by: UserKey;
  at: Date;
  comment?: string;
}

interface SeedTaskRecord {
  id: string;
  nodeId: string;
  nodeLabel: string;
  status: "pending" | "approved" | "refused" | "cancelled";
  assigneeMembershipId: string | null;
  assigneeRoleId: string | null;
  fallback: boolean;
  recipients: string[];
}

const SAMPLE_PDF = new TextEncoder().encode(
  "%PDF-1.4\n1 0 obj << /Type /Catalog >> endobj\ntrailer << /Root 1 0 R >>\n%%EOF\n",
);

function approvalNode(
  id: string,
  label: string,
  assignee: Extract<WorkflowNode, { type: "approval" }>["assignee"],
  description?: string,
): WorkflowNode {
  return { id, type: "approval", label, assignee, ...(description ? { description } : {}) };
}

function buildProcessDefinitions(roles: Record<RoleKey, SeedRole>) {
  const achatForm: FormSchema = {
    fields: [
      {
        id: "intitule",
        type: "short_text",
        label: "Intitulé de l’achat",
        description: "Résumez le besoin en une phrase.",
        required: true,
        placeholder: "Ex. Ordinateur portable pour le studio",
      },
      {
        id: "description",
        type: "long_text",
        label: "Description du besoin",
        required: true,
        placeholder: "Expliquez l’usage prévu et pourquoi cet achat est nécessaire.",
      },
      {
        id: "montant",
        type: "amount",
        label: "Montant estimé",
        required: true,
        validation: { min: 0 },
      },
      {
        id: "categorie",
        type: "select",
        label: "Catégorie",
        required: true,
        options: ["Informatique", "Mobilier", "Fournitures", "Prestations", "Autre"],
      },
      { id: "date_souhaitee", type: "date", label: "Date souhaitée", required: false },
      {
        id: "devis",
        type: "file",
        label: "Devis",
        description: "PDF, image ou document, 5 Mo maximum.",
        required: false,
      },
    ],
  };
  const achatWorkflow = (threshold: number): WorkflowDefinition => ({
    nodes: [
      { id: "start", type: "start", label: "Soumission de la demande" },
      approvalNode("validation_responsable", "Validation du responsable", {
        type: "requester_manager",
      }),
      {
        id: "condition_montant",
        type: "condition",
        label: `Montant supérieur à ${new Intl.NumberFormat("fr-FR").format(threshold)} Ar ?`,
        rules: [{ id: "regle_montant", fieldId: "montant", operator: "gt", value: threshold }],
      },
      approvalNode("validation_direction", "Validation de la direction", {
        type: "role",
        roleId: roles.direction.id,
      }),
      { id: "fin_approuvee", type: "end", outcome: "approved", label: "Demande approuvée" },
    ],
    edges: [
      { id: "e1", from: "start", to: "validation_responsable" },
      { id: "e2", from: "validation_responsable", to: "condition_montant" },
      { id: "e3", from: "condition_montant", to: "validation_direction", branch: "yes" },
      { id: "e4", from: "condition_montant", to: "fin_approuvee", branch: "no" },
      { id: "e5", from: "validation_direction", to: "fin_approuvee" },
    ],
  });

  const congeForm: FormSchema = {
    fields: [
      {
        id: "type_conge",
        type: "select",
        label: "Type de congé",
        required: true,
        options: ["Congé annuel", "Congé maladie", "Congé sans solde", "Autre"],
      },
      { id: "date_debut", type: "date", label: "Date de début", required: true },
      { id: "date_fin", type: "date", label: "Date de fin", required: true },
      {
        id: "precisions",
        type: "long_text",
        label: "Précisions",
        description: "Facultatif : informations utiles pour l’équipe.",
        required: false,
      },
      {
        id: "justificatif",
        type: "file",
        label: "Justificatif",
        description: "Arrêt de travail ou document utile, 5 Mo maximum.",
        required: false,
      },
    ],
  };
  const congeWorkflow: WorkflowDefinition = {
    nodes: [
      { id: "start", type: "start", label: "Soumission de la demande" },
      approvalNode("validation_responsable", "Validation du responsable", {
        type: "requester_manager",
      }),
      approvalNode("validation_rh", "Validation RH", { type: "role", roleId: roles.rh.id }),
      { id: "fin_approuvee", type: "end", outcome: "approved", label: "Demande approuvée" },
    ],
    edges: [
      { id: "e1", from: "start", to: "validation_responsable" },
      { id: "e2", from: "validation_responsable", to: "validation_rh" },
      { id: "e3", from: "validation_rh", to: "fin_approuvee" },
    ],
  };

  const fraisForm: FormSchema = {
    fields: [
      { id: "objet", type: "short_text", label: "Objet de la dépense", required: true },
      {
        id: "montant",
        type: "amount",
        label: "Montant total",
        required: true,
        validation: { min: 0 },
      },
      { id: "date_depense", type: "date", label: "Date de la dépense", required: true },
      {
        id: "categorie",
        type: "select",
        label: "Catégorie",
        required: true,
        options: ["Transport", "Hébergement", "Repas", "Fournitures", "Autre"],
      },
      {
        id: "justificatif",
        type: "file",
        label: "Justificatif",
        description: "Reçu ou facture, 5 Mo maximum.",
        required: true,
      },
    ],
  };
  const fraisWorkflow: WorkflowDefinition = {
    nodes: [
      { id: "start", type: "start", label: "Soumission de la note de frais" },
      approvalNode("validation_responsable", "Validation du responsable", {
        type: "requester_manager",
      }),
      {
        id: "condition_montant",
        type: "condition",
        label: "Montant supérieur à 500 000 Ar ?",
        rules: [{ id: "regle_montant", fieldId: "montant", operator: "gt", value: 500000 }],
      },
      { id: "fork", type: "fork", label: "Validations en parallèle" },
      approvalNode("validation_comptabilite", "Validation comptabilité", {
        type: "role",
        roleId: roles.compta.id,
      }),
      approvalNode("validation_direction", "Validation direction", {
        type: "role",
        roleId: roles.direction.id,
      }),
      { id: "join", type: "join", label: "Attente des validations" },
      approvalNode("validation_comptabilite_simple", "Validation comptabilité", {
        type: "role",
        roleId: roles.compta.id,
      }),
      { id: "fin_approuvee", type: "end", outcome: "approved", label: "Demande approuvée" },
    ],
    edges: [
      { id: "e1", from: "start", to: "validation_responsable" },
      { id: "e2", from: "validation_responsable", to: "condition_montant" },
      { id: "e3", from: "condition_montant", to: "fork", branch: "yes" },
      { id: "e4", from: "condition_montant", to: "validation_comptabilite_simple", branch: "no" },
      { id: "e5", from: "fork", to: "validation_comptabilite" },
      { id: "e6", from: "fork", to: "validation_direction" },
      { id: "e7", from: "validation_comptabilite", to: "join" },
      { id: "e8", from: "validation_direction", to: "join" },
      { id: "e9", from: "join", to: "fin_approuvee" },
      { id: "e10", from: "validation_comptabilite_simple", to: "fin_approuvee" },
    ],
  };

  const interventionForm: FormSchema = {
    fields: [
      {
        id: "nature",
        type: "select",
        label: "Nature du problème",
        required: true,
        options: ["Matériel", "Réseau", "Logiciel", "Accès", "Autre"],
      },
      { id: "description", type: "long_text", label: "Description du problème", required: true },
      {
        id: "priorite",
        type: "select",
        label: "Priorité",
        required: true,
        options: ["Basse", "Normale", "Haute", "Urgente"],
        defaultValue: "Normale",
      },
      { id: "site", type: "short_text", label: "Site ou poste concerné", required: false },
      {
        id: "capture",
        type: "file",
        label: "Capture ou document",
        description: "Facultatif, 5 Mo maximum.",
        required: false,
      },
    ],
  };
  const interventionWorkflow: WorkflowDefinition = {
    nodes: [
      { id: "start", type: "start", label: "Déclaration de l’incident" },
      approvalNode("validation_responsable", "Validation responsable technique", {
        type: "role",
        roleId: roles.responsable.id,
      }),
      approvalNode("validation_technicien", "Validation technicien", {
        type: "role",
        roleId: roles.technicien.id,
      }),
      { id: "fin_approuvee", type: "end", outcome: "approved", label: "Intervention validée" },
    ],
    edges: [
      { id: "e1", from: "start", to: "validation_responsable" },
      { id: "e2", from: "validation_responsable", to: "validation_technicien" },
      { id: "e3", from: "validation_technicien", to: "fin_approuvee" },
    ],
  };

  return {
    achatForm,
    achatV1: achatWorkflow(1_000_000),
    achatV2: achatWorkflow(500_000),
    congeForm,
    congeWorkflow,
    fraisForm,
    fraisWorkflow,
    interventionForm,
    interventionWorkflow,
  };
}

async function seedEvent(
  tx: Tx,
  orgId: string,
  requestId: string,
  input: {
    type: string;
    actorMembershipId?: string | null;
    nodeId?: string | null;
    label?: string | null;
    comment?: string | null;
    payload?: Record<string, unknown>;
    createdAt: Date;
  },
): Promise<void> {
  await tx`
    insert into public.request_events (
      organization_id, request_id, actor_membership_id, type, node_id, label, comment, payload, created_at
    ) values (
      ${orgId}, ${requestId}, ${input.actorMembershipId ?? null}, ${input.type},
      ${input.nodeId ?? null}, ${input.label ?? null}, ${input.comment ?? null},
      ${tx.json(input.payload ?? {})}, ${input.createdAt}
    )
  `;
}

async function seedEngineEvents(
  tx: Tx,
  orgId: string,
  requestId: string,
  workflow: WorkflowDefinition,
  events: EngineEvent[],
  createdAt: Date,
): Promise<void> {
  for (const event of events) {
    if (event.type === "condition_taken") {
      const node = workflow.nodes.find((item) => item.id === event.nodeId);
      await seedEvent(tx, orgId, requestId, {
        type: "condition_taken",
        nodeId: event.nodeId,
        label: node?.label || "Condition",
        payload: { branch: event.branch, summary: event.summary },
        createdAt,
      });
    } else if (event.type === "parallel_started") {
      const node = workflow.nodes.find((item) => item.id === event.nodeId);
      await seedEvent(tx, orgId, requestId, {
        type: "parallel_started",
        nodeId: event.nodeId,
        label: node?.label || "Validations parallèles",
        payload: { branches: event.branches },
        createdAt,
      });
    } else if (event.type === "parallel_joined") {
      const node = workflow.nodes.find((item) => item.id === event.nodeId);
      await seedEvent(tx, orgId, requestId, {
        type: "parallel_joined",
        nodeId: event.nodeId,
        label: node?.label || "Regroupement",
        createdAt,
      });
    }
  }
}

async function seedNotification(
  tx: Tx,
  orgId: string,
  input: {
    membershipId: string;
    type: string;
    requestId: string;
    title: string;
    body: string;
    createdAt: Date;
    now: Date;
  },
): Promise<void> {
  const twoDaysAgo = input.now.getTime() - 2 * 24 * 60 * 60 * 1000;
  const readAt =
    input.createdAt.getTime() < twoDaysAgo
      ? new Date(input.createdAt.getTime() + 3 * 60 * 60 * 1000)
      : null;
  await tx`
    insert into public.notifications (
      organization_id, recipient_membership_id, type, request_id, title, body, read_at, created_at
    ) values (
      ${orgId}, ${input.membershipId}, ${input.type}, ${input.requestId},
      ${input.title}, ${input.body}, ${readAt}, ${input.createdAt}
    )
  `;
}

function stepsFor(
  nodeId: string,
  decision: "approved" | "refused",
  by: UserKey,
  at: Date,
  comment?: string,
): SeedStep {
  return { nodeId, decision, by, at, comment };
}

async function seedDemoInTx(tx: Tx): Promise<void> {
  const now = new Date();
  const ago = (days: number, hours = 0, minutes = 0): Date =>
    new Date(now.getTime() - ((days * 24 + hours) * 60 + minutes) * 60 * 1000);
  const future = (days: number): string => {
    const date = new Date(now.getTime() + days * 24 * 60 * 60 * 1000);
    return date.toISOString().slice(0, 10);
  };

  const [org] = await tx<{ id: string }[]>`
    insert into public.organizations (name, is_demo) values (${DEMO_ORG_NAME}, true) returning id
  `;
  const orgId = org!.id;

  const passwordHash = await hashPassword(randomToken(24));
  const userDefs: Array<{ key: UserKey; name: string; email: string }> = [
    { key: "aina", name: "Aina Rakoto", email: `aina.rakoto@${DEMO_EMAIL_DOMAIN}` },
    { key: "rado", name: "Rado Andrianina", email: `rado.andrianina@${DEMO_EMAIL_DOMAIN}` },
    { key: "fanja", name: "Fanja Rasoanaivo", email: `fanja.rasoanaivo@${DEMO_EMAIL_DOMAIN}` },
    { key: "hery", name: "Hery Randria", email: `hery.randria@${DEMO_EMAIL_DOMAIN}` },
  ];
  const baseTime = ago(60).toISOString();
  const users = {} as Record<UserKey, SeedUser>;
  for (const def of userDefs) {
    const [user] = await tx<{ id: string }[]>`
      insert into public.users (email, name, password_hash, email_verified_at, created_at, updated_at)
      values (${def.email}, ${def.name}, ${passwordHash}, ${ago(60)}, ${baseTime}, ${baseTime})
      returning id
    `;
    const [membership] = await tx<{ id: string }[]>`
      insert into public.memberships (organization_id, user_id, is_admin, is_persona, created_at, updated_at)
      values (${orgId}, ${user!.id}, ${def.key === "aina"}, true, ${baseTime}, ${baseTime})
      returning id
    `;
    users[def.key] = {
      userId: user!.id,
      membershipId: membership!.id,
      name: def.name,
      email: def.email,
      managerId: null,
    };
  }
  users.rado.managerId = users.aina.membershipId;
  users.fanja.managerId = users.aina.membershipId;
  users.hery.managerId = users.rado.membershipId;
  for (const key of ["rado", "fanja", "hery"] as UserKey[]) {
    await tx`update public.memberships set manager_id = ${users[key].managerId} where id = ${users[key].membershipId}`;
  }

  const roleDefs: Array<{ key: RoleKey; name: string; description: string }> = [
    {
      key: "direction",
      name: "Direction",
      description: "Valide les dépenses stratégiques et les engagements importants.",
    },
    {
      key: "responsable",
      name: "Responsable technique",
      description: "Encadre l’équipe technique et les interventions.",
    },
    {
      key: "technicien",
      name: "Technicien",
      description: "Traite les incidents matériel, réseau et logiciel.",
    },
    { key: "rh", name: "RH", description: "Suit les congés et les demandes du personnel." },
    {
      key: "compta",
      name: "Comptabilité",
      description: "Contrôle les notes de frais et les justificatifs.",
    },
  ];
  const roles = {} as Record<RoleKey, SeedRole>;
  for (const def of roleDefs) {
    const [role] = await tx<{ id: string }[]>`
      insert into public.roles (organization_id, name, description, created_at, updated_at)
      values (${orgId}, ${def.name}, ${def.description}, ${baseTime}, ${baseTime})
      returning id
    `;
    roles[def.key] = { id: role!.id, name: def.name };
  }
  const roleAssignments: Array<[UserKey, RoleKey[]]> = [
    ["aina", ["direction"]],
    ["rado", ["responsable", "technicien"]],
    ["fanja", ["rh", "compta"]],
    ["hery", []],
  ];
  for (const [userKey, roleKeys] of roleAssignments) {
    for (const roleKey of roleKeys) {
      await tx`
        insert into public.membership_roles (membership_id, role_id)
        values (${users[userKey].membershipId}, ${roles[roleKey].id})
      `;
    }
  }
  const roleMembers = new Map<string, string[]>([
    [roles.direction.id, [users.aina.membershipId]],
    [roles.responsable.id, [users.rado.membershipId]],
    [roles.technicien.id, [users.rado.membershipId]],
    [roles.rh.id, [users.fanja.membershipId]],
    [roles.compta.id, [users.fanja.membershipId]],
  ]);

  const defs = buildProcessDefinitions(roles);

  const createProcess = async (input: {
    name: string;
    description: string;
    prefix: string;
    versions: Array<{
      number: number;
      status: "draft" | "published" | "retired";
      form: FormSchema;
      workflow: WorkflowDefinition;
      createdAt: Date;
      publishedAt: Date | null;
    }>;
  }): Promise<{ processId: string; versions: SeedProcess[] }> => {
    const [process] = await tx<{ id: string }[]>`
      insert into public.processes (organization_id, name, description, prefix, created_by, created_at, updated_at)
      values (${orgId}, ${input.name}, ${input.description}, ${input.prefix}, ${users.aina.membershipId}, ${baseTime}, ${baseTime})
      returning id
    `;
    const versions: SeedProcess[] = [];
    for (const version of input.versions) {
      const parsedForm = formSchemaSchema.parse(version.form);
      const parsedWorkflow = workflowSchema.parse(version.workflow);
      const [row] = await tx<{ id: string }[]>`
        insert into public.process_versions (
          process_id, organization_id, version_number, status, form_schema, workflow,
          created_by, published_by, published_at, created_at, updated_at
        ) values (
          ${process!.id}, ${orgId}, ${version.number}, ${version.status},
          ${tx.json(parsedForm)}, ${tx.json(parsedWorkflow)},
          ${users.aina.membershipId},
          ${version.publishedAt ? users.aina.membershipId : null},
          ${version.publishedAt}, ${version.createdAt}, ${version.publishedAt ?? version.createdAt}
        )
        returning id
      `;
      versions.push({
        id: row!.id,
        processId: process!.id,
        name: input.name,
        prefix: input.prefix,
        form: parsedForm,
        workflow: parsedWorkflow,
        versionId: row!.id,
        versionNumber: version.number,
      });
    }
    return { processId: process!.id, versions };
  };

  const achat = await createProcess({
    name: "Demande d’achat",
    description:
      "Toute demande de matériel, de fournitures ou de prestation passe par le responsable, puis par la direction au-delà de 500 000 Ar.",
    prefix: "ACH",
    versions: [
      {
        number: 1,
        status: "retired",
        form: defs.achatForm,
        workflow: defs.achatV1,
        createdAt: ago(55),
        publishedAt: ago(54),
      },
      {
        number: 2,
        status: "published",
        form: defs.achatForm,
        workflow: defs.achatV2,
        createdAt: ago(20),
        publishedAt: ago(16),
      },
    ],
  });
  const achatV1 = achat.versions[0]!;
  const achatV2 = achat.versions[1]!;

  const conge = await createProcess({
    name: "Demande de congé",
    description:
      "Les congés sont validés par le responsable direct puis par les ressources humaines.",
    prefix: "CON",
    versions: [
      {
        number: 1,
        status: "published",
        form: defs.congeForm,
        workflow: defs.congeWorkflow,
        createdAt: ago(50),
        publishedAt: ago(49),
      },
    ],
  });
  const congeV1 = conge.versions[0]!;

  const frais = await createProcess({
    name: "Note de frais",
    description:
      "Remboursement des dépenses engagées : validation du responsable, puis contrôle comptable. Au-delà de 500 000 Ar, la comptabilité et la direction valident en parallèle.",
    prefix: "FRA",
    versions: [
      {
        number: 1,
        status: "published",
        form: defs.fraisForm,
        workflow: defs.fraisWorkflow,
        createdAt: ago(48),
        publishedAt: ago(47),
      },
    ],
  });
  const fraisV1 = frais.versions[0]!;

  const intervention = await createProcess({
    name: "Intervention technique",
    description:
      "Déclaration d’un incident informatique ou technique : le responsable technique qualifie la demande, puis un technicien la valide.",
    prefix: "INT",
    versions: [
      {
        number: 1,
        status: "published",
        form: defs.interventionForm,
        workflow: defs.interventionWorkflow,
        createdAt: ago(46),
        publishedAt: ago(45),
      },
    ],
  });
  const interventionV1 = intervention.versions[0]!;

  const resolveTarget = (
    activation: EngineActivation,
    requesterMembershipId: string,
  ): {
    assignmentType: "member" | "role" | "requester_manager" | "fallback_admin";
    membershipId: string | null;
    roleId: string | null;
    recipients: string[];
  } => {
    const assignee = activation.assignee;
    if (assignee.type === "role") {
      const members = roleMembers.get(assignee.roleId) ?? [];
      if (members.length > 0) {
        return {
          assignmentType: "role",
          membershipId: null,
          roleId: assignee.roleId,
          recipients: members,
        };
      }
    } else if (assignee.type === "member") {
      const all = Object.values(users);
      const target = all.find((user) => user.membershipId === assignee.membershipId);
      if (target) {
        return {
          assignmentType: "member",
          membershipId: target.membershipId,
          roleId: null,
          recipients: [target.membershipId],
        };
      }
    } else {
      const requester = Object.values(users).find(
        (user) => user.membershipId === requesterMembershipId,
      );
      if (requester?.managerId) {
        return {
          assignmentType: "requester_manager",
          membershipId: requester.managerId,
          roleId: null,
          recipients: [requester.managerId],
        };
      }
    }
    return {
      assignmentType: "fallback_admin",
      membershipId: null,
      roleId: null,
      recipients: [users.aina.membershipId],
    };
  };

  const createRequest = async (input: {
    process: SeedProcess;
    requester: UserKey;
    answers: FormAnswers;
    submittedAt: Date;
    steps: SeedStep[];
    attachments?: Array<{ fieldId: string; fileName: string; mimeType: string }>;
  }): Promise<string> => {
    const form = input.process.form;
    const workflow = input.process.workflow;
    const requester = users[input.requester];
    const validation = validateAnswers(form, input.answers, {
      mode: "submit",
      fileFieldIds: (input.attachments ?? []).map((item) => item.fieldId),
    });
    if (!validation.ok) {
      throw new Error(
        `Données de démo invalides (${input.process.name}) : ${JSON.stringify(validation.errors)}`,
      );
    }
    const data = validation.data;
    let title = input.process.name;
    for (const field of form.fields) {
      if (field.type === "short_text" || field.type === "long_text") {
        const value = data[field.id];
        if (typeof value === "string" && value.trim()) {
          title = value.trim().slice(0, 90);
          break;
        }
      }
    }
    const year = input.submittedAt.getUTCFullYear();
    const [counter] = await tx<{ last_value: number }[]>`
      insert into public.reference_counters (organization_id, prefix, year, last_value)
      values (${orgId}, ${input.process.prefix}, ${year}, 1)
      on conflict (organization_id, prefix, year)
      do update set last_value = public.reference_counters.last_value + 1
      returning last_value
    `;
    const reference = `${input.process.prefix}-${year}-${String(counter!.last_value).padStart(6, "0")}`;

    const initial = createRequestState(workflow, form, data, () => randomToken(9));
    const [requestRow] = await tx<{ id: string }[]>`
      insert into public.requests (
        organization_id, process_id, version_id, reference, requester_membership_id, title, data,
        status, engine_state, revision, submitted_at, created_at, updated_at
      ) values (
        ${orgId}, ${input.process.processId}, ${input.process.versionId},
        ${reference}, ${requester.membershipId}, ${title}, ${tx.json(data)},
        'pending', ${tx.json(initial.state)}, 1, ${input.submittedAt}, ${input.submittedAt}, ${input.submittedAt}
      )
      returning id
    `;
    const requestId = requestRow!.id;

    for (const attachment of input.attachments ?? []) {
      await tx`
        insert into public.attachments (
          organization_id, request_id, field_id, file_name, mime_type, size_bytes, content, uploaded_by, created_at
        ) values (
          ${orgId}, ${requestId}, ${attachment.fieldId}, ${attachment.fileName}, ${attachment.mimeType},
          ${SAMPLE_PDF.length}, ${SAMPLE_PDF}, ${requester.membershipId}, ${input.submittedAt}
        )
      `;
    }

    await seedEvent(tx, orgId, requestId, {
      type: "submitted",
      actorMembershipId: requester.membershipId,
      label: "Demande soumise",
      createdAt: input.submittedAt,
    });
    await seedEngineEvents(tx, orgId, requestId, workflow, initial.events, input.submittedAt);

    const tasks: SeedTaskRecord[] = [];
    const activate = async (activations: EngineActivation[], at: Date): Promise<void> => {
      for (const activation of activations) {
        const target = resolveTarget(activation, requester.membershipId);
        const [taskRow] = await tx<{ id: string }[]>`
          insert into public.request_tasks (
            organization_id, request_id, node_id, node_label, assignment_type,
            assignee_membership_id, assignee_role_id, fallback, status, created_at, updated_at
          ) values (
            ${orgId}, ${requestId}, ${activation.nodeId}, ${activation.label}, ${target.assignmentType},
            ${target.membershipId}, ${target.roleId}, ${target.assignmentType === "fallback_admin"},
            'pending', ${at}, ${at}
          )
          returning id
        `;
        tasks.push({
          id: taskRow!.id,
          nodeId: activation.nodeId,
          nodeLabel: activation.label,
          status: "pending",
          assigneeMembershipId: target.membershipId,
          assigneeRoleId: target.roleId,
          fallback: target.assignmentType === "fallback_admin",
          recipients: target.recipients,
        });
        for (const recipient of target.recipients) {
          await seedNotification(tx, orgId, {
            membershipId: recipient,
            type: "task_assigned",
            requestId,
            title:
              target.assignmentType === "fallback_admin"
                ? "Validation à reprendre"
                : "Nouvelle validation à traiter",
            body: `${requester.name} a soumis « ${title} » (${reference}) : ${activation.label}.`,
            createdAt: at,
            now,
          });
        }
      }
    };
    await activate(initial.activations, input.submittedAt);

    let state: EngineState = initial.state;
    let lastActivity = input.submittedAt;
    let status: "pending" | "in_progress" | "approved" | "refused" = "pending";
    let currentStepIndex = 0;

    for (const step of input.steps) {
      const task = tasks.find((item) => item.nodeId === step.nodeId && item.status === "pending");
      if (!task)
        throw new Error(`Étape de démo introuvable : ${step.nodeId} (${input.process.name})`);
      const actor = users[step.by];
      const result = applyApprovalDecision(
        workflow,
        form,
        state,
        data,
        { nodeId: step.nodeId, decision: step.decision },
        () => randomToken(9),
      );
      currentStepIndex += 1;
      task.status = step.decision;
      await tx`
        update public.request_tasks
        set status = ${step.decision}, resolved_by = ${actor.membershipId}, resolved_at = ${step.at},
            comment = ${step.comment ?? null}, updated_at = ${step.at}
        where id = ${task.id}
      `;
      await seedEvent(tx, orgId, requestId, {
        type: step.decision === "approved" ? "step_approved" : "step_refused",
        actorMembershipId: actor.membershipId,
        nodeId: task.nodeId,
        label: task.nodeLabel,
        comment: step.comment ?? null,
        createdAt: step.at,
      });
      lastActivity = step.at;

      if (step.decision === "refused" || result.outcome === "refused") {
        for (const other of tasks) {
          if (other.status !== "pending") continue;
          other.status = "cancelled";
          await tx`
            update public.request_tasks set status = 'cancelled', updated_at = ${step.at} where id = ${other.id}
          `;
        }
        status = "refused";
        state = { tokens: [] };
        await seedEvent(tx, orgId, requestId, {
          type: "refused",
          label: "Demande refusée",
          createdAt: step.at,
        });
        if (requester.membershipId !== actor.membershipId) {
          await seedNotification(tx, orgId, {
            membershipId: requester.membershipId,
            type: "request_refused",
            requestId,
            title: "Demande refusée",
            body: `« ${title} » (${reference}) a été refusée par ${actor.name}.`,
            createdAt: step.at,
            now,
          });
        }
        break;
      }

      await seedEngineEvents(tx, orgId, requestId, workflow, result.events, step.at);
      state = result.state;
      await activate(result.activations, step.at);
      if (result.outcome === "approved") {
        status = "approved";
        await seedEvent(tx, orgId, requestId, {
          type: "approved",
          label: "Demande approuvée",
          createdAt: step.at,
        });
        if (requester.membershipId !== actor.membershipId) {
          await seedNotification(tx, orgId, {
            membershipId: requester.membershipId,
            type: "request_approved",
            requestId,
            title: "Demande approuvée",
            body: `Votre demande « ${title} » (${reference}) a été approuvée.`,
            createdAt: step.at,
            now,
          });
        }
      } else {
        status = "in_progress";
        if (requester.membershipId !== actor.membershipId) {
          await seedNotification(tx, orgId, {
            membershipId: requester.membershipId,
            type: "step_approved",
            requestId,
            title: "Votre demande avance",
            body: `« ${task.nodeLabel} » a été approuvée par ${actor.name} pour « ${title} » (${reference}).`,
            createdAt: step.at,
            now,
          });
        }
      }
    }

    await tx`
      update public.requests
      set status = ${status}, engine_state = ${tx.json(state)},
          decided_at = ${status === "approved" || status === "refused" ? lastActivity : null},
          revision = ${1 + currentStepIndex}, updated_at = ${lastActivity}
      where id = ${requestId}
    `;
    return requestId;
  };

  const seeds: Array<Parameters<typeof createRequest>[0]> = [];
  const push = (
    process: SeedProcess,
    requester: UserKey,
    answers: FormAnswers,
    submittedAt: Date,
    steps: SeedStep[],
    attachments?: Array<{ fieldId: string; fileName: string; mimeType: string }>,
  ): void => {
    seeds.push({ process, requester, answers, submittedAt, steps, attachments });
  };

  const achatV1P = achatV1;
  const achatV2P = achatV2;
  const congeV1P = congeV1;
  const fraisV1P = fraisV1;
  const interventionV1P = interventionV1;

  const achatAnswers = (
    intitule: string,
    montant: number,
    categorie: string,
    description: string,
    date?: string,
  ): FormAnswers => ({
    intitule,
    description,
    montant,
    categorie,
    ...(date ? { date_souhaitee: date } : {}),
  });

  push(
    achatV2P!,
    "hery",
    achatAnswers(
      "Ordinateur portable pour le studio",
      850000,
      "Informatique",
      "Remplacement du poste de montage vidéo devenu trop lent pour les exports clients.",
      future(7),
    ),
    ago(12, 2),
    [
      stepsFor("validation_responsable", "approved", "rado", ago(11, 19)),
      stepsFor("validation_direction", "approved", "aina", ago(11, 5)),
    ],
    [{ fieldId: "devis", fileName: "devis-ordinateur.pdf", mimeType: "application/pdf" }],
  );
  push(
    achatV2P!,
    "hery",
    achatAnswers(
      "Deux écrans 27 pouces",
      420000,
      "Informatique",
      "Écrans supplémentaires pour le pôle création graphique.",
      future(5),
    ),
    ago(9, 3),
    [stepsFor("validation_responsable", "approved", "rado", ago(8, 17))],
  );
  push(
    achatV2P!,
    "fanja",
    achatAnswers(
      "Ramettes de papier et fournitures",
      180000,
      "Fournitures",
      "Réassort trimestriel pour l’accueil et la comptabilité.",
      future(3),
    ),
    ago(6, 1),
    [stepsFor("validation_responsable", "approved", "aina", ago(5, 15))],
  );
  push(
    achatV2P!,
    "hery",
    achatAnswers(
      "Imprimante multifonction couleur",
      1250000,
      "Informatique",
      "Imprimante partagée pour les dossiers clients et les bons de livraison.",
      future(10),
    ),
    ago(1, 12),
    [stepsFor("validation_responsable", "approved", "rado", ago(1, 5))],
  );
  push(
    achatV2P!,
    "hery",
    achatAnswers(
      "Chaises de salle de réunion",
      600000,
      "Mobilier",
      "Remplacement de six chaises usées dans la salle de réunion principale.",
      future(14),
    ),
    ago(0, 4),
    [],
  );
  push(
    achatV2P!,
    "hery",
    achatAnswers(
      "Drone de prise de vue",
      3200000,
      "Informatique",
      "Acquisition d’un drone pour les tournages extérieurs et les visites de site.",
      future(21),
    ),
    ago(20, 2),
    [
      stepsFor("validation_responsable", "approved", "rado", ago(19, 19)),
      stepsFor(
        "validation_direction",
        "refused",
        "aina",
        ago(19, 5),
        "Le budget matériel est déjà engagé ce trimestre. À rediscuter au prochain exercice.",
      ),
    ],
  );
  push(
    achatV1P!,
    "fanja",
    achatAnswers(
      "Serveur de stockage sauvegardé",
      1500000,
      "Informatique",
      "Serveur NAS et disques de sauvegarde pour les archives de l’entreprise.",
      future(2),
    ),
    ago(28, 3),
    [
      stepsFor("validation_responsable", "approved", "aina", ago(27, 20)),
      stepsFor("validation_direction", "approved", "aina", ago(27, 12)),
    ],
  );
  push(
    achatV2P!,
    "rado",
    achatAnswers(
      "Station de travail pour montage vidéo",
      2400000,
      "Informatique",
      "Poste dédié aux projets vidéo et à la retouche photo.",
      future(9),
    ),
    ago(14, 4),
    [
      stepsFor("validation_responsable", "approved", "aina", ago(13, 20)),
      stepsFor("validation_direction", "approved", "aina", ago(13, 2)),
    ],
    [{ fieldId: "devis", fileName: "devis-station-montage.pdf", mimeType: "application/pdf" }],
  );

  const congeAnswers = (
    type: string,
    startOffset: number,
    duration: number,
    precisions?: string,
  ): FormAnswers => {
    const debut = future(startOffset);
    const fin = future(startOffset + duration);
    return {
      type_conge: type,
      date_debut: debut,
      date_fin: fin,
      ...(precisions ? { precisions } : {}),
    };
  };
  push(
    congeV1P!,
    "hery",
    congeAnswers("Congé annuel", 5, 4, "Congé annuel déjà planifié avec l’équipe technique."),
    ago(2, 1),
    [stepsFor("validation_responsable", "approved", "rado", ago(1, 14))],
  );
  push(congeV1P!, "fanja", congeAnswers("Congé annuel", 12, 5), ago(11, 2), [
    stepsFor("validation_responsable", "approved", "aina", ago(10, 18)),
    stepsFor("validation_rh", "approved", "fanja", ago(10, 10)),
  ]);
  push(
    congeV1P!,
    "hery",
    congeAnswers("Congé maladie", -3, 1, "Arrêt maladie transmis aux ressources humaines."),
    ago(17, 3),
    [
      stepsFor("validation_responsable", "approved", "rado", ago(17, 1)),
      stepsFor("validation_rh", "approved", "fanja", ago(16, 12)),
    ],
  );
  push(
    congeV1P!,
    "rado",
    congeAnswers("Congé annuel", 18, 6, "Congé annuel en famille."),
    ago(25, 2),
    [
      stepsFor("validation_responsable", "approved", "aina", ago(24, 19)),
      stepsFor("validation_rh", "approved", "fanja", ago(24, 4)),
    ],
  );
  push(
    congeV1P!,
    "hery",
    congeAnswers("Congé sans solde", 25, 2, "Deux jours pour un événement familial."),
    ago(0, 5),
    [],
  );
  push(congeV1P!, "fanja", congeAnswers("Congé annuel", 30, 3), ago(5, 2), [
    stepsFor("validation_responsable", "approved", "aina", ago(4, 20)),
  ]);

  const fraisAnswers = (
    objet: string,
    montant: number,
    dateDepense: string,
    categorie: string,
  ): FormAnswers => ({
    objet,
    montant,
    date_depense: dateDepense,
    categorie,
  });
  const justificatif = [
    { fieldId: "justificatif", fileName: "justificatif-exemple.pdf", mimeType: "application/pdf" },
  ];
  push(
    fraisV1P!,
    "hery",
    fraisAnswers(
      "Déplacement client Antananarivo",
      180000,
      ago(8).toISOString().slice(0, 10),
      "Transport",
    ),
    ago(7, 2),
    [
      stepsFor("validation_responsable", "approved", "rado", ago(6, 19)),
      stepsFor("validation_comptabilite_simple", "approved", "fanja", ago(6, 4)),
    ],
    justificatif,
  );
  push(
    fraisV1P!,
    "rado",
    fraisAnswers(
      "Hébergement séminaire équipe",
      640000,
      ago(4).toISOString().slice(0, 10),
      "Hébergement",
    ),
    ago(3, 3),
    [
      stepsFor("validation_responsable", "approved", "aina", ago(2, 17)),
      stepsFor("validation_comptabilite", "approved", "fanja", ago(2, 6)),
    ],
    justificatif,
  );
  push(
    fraisV1P!,
    "fanja",
    fraisAnswers(
      "Fournitures bureau accueil",
      75000,
      ago(3).toISOString().slice(0, 10),
      "Fournitures",
    ),
    ago(2, 4),
    [stepsFor("validation_responsable", "approved", "aina", ago(2, 1))],
    justificatif,
  );
  push(
    fraisV1P!,
    "hery",
    fraisAnswers("Taxi aéroport", 320000, ago(11).toISOString().slice(0, 10), "Transport"),
    ago(10, 3),
    [
      stepsFor("validation_responsable", "approved", "rado", ago(9, 17)),
      stepsFor(
        "validation_comptabilite_simple",
        "refused",
        "fanja",
        ago(9, 9),
        "Le justificatif transmis ne correspond pas à la date du trajet. Merci de joindre le reçu du 15.",
      ),
    ],
    justificatif,
  );

  const interventionAnswers = (
    nature: string,
    description: string,
    priorite: string,
    site?: string,
  ): FormAnswers => ({
    nature,
    description,
    priorite,
    ...(site ? { site } : {}),
  });
  push(
    interventionV1P!,
    "hery",
    interventionAnswers(
      "Matériel",
      "Imprimante du bureau comptabilité non détectée sur le réseau depuis la mise à jour.",
      "Normale",
      "Poste comptabilité",
    ),
    ago(1, 1),
    [stepsFor("validation_responsable", "approved", "rado", ago(0, 19))],
  );
  push(
    interventionV1P!,
    "fanja",
    interventionAnswers(
      "Logiciel",
      "Boîte partagée RH inaccessible après le changement de mot de passe.",
      "Haute",
      "Poste RH",
    ),
    ago(6, 2),
    [
      stepsFor("validation_responsable", "approved", "rado", ago(5, 20)),
      stepsFor("validation_technicien", "approved", "rado", ago(5, 12)),
    ],
  );
  push(
    interventionV1P!,
    "rado",
    interventionAnswers(
      "Réseau",
      "Serveur de fichiers inaccessible depuis le bâtiment principal.",
      "Urgente",
      "Baie réseau",
    ),
    ago(9, 3),
    [
      stepsFor("validation_responsable", "approved", "rado", ago(9, 1)),
      stepsFor("validation_technicien", "approved", "rado", ago(8, 18)),
    ],
  );

  for (const seed of seeds) {
    await createRequest(seed);
  }

  // Brouillon en cours de saisie par Hery.
  const draftAnswers: FormAnswers = {
    intitule: "Onduleur pour le serveur",
    montant: 350000,
    categorie: "Informatique",
  };
  await tx`
    insert into public.requests (
      organization_id, process_id, version_id, reference, requester_membership_id, title, data,
      status, engine_state, revision, created_at, updated_at
    ) values (
      ${orgId}, ${achatV2P!.processId}, ${achatV2P!.versionId}, null, ${users.hery.membershipId},
      ${"Onduleur pour le serveur"}, ${tx.json(draftAnswers)}, 'draft', '{"tokens":[]}'::jsonb, 1,
      ${ago(0, 3)}, ${ago(0, 2)}
    )
  `;
}

async function seedDemo(deps: Deps): Promise<void> {
  await deps.sql.begin(async (tx) => {
    await tx`select pg_advisory_xact_lock(784512001)`;
    const existing = await tx`select id from public.organizations where is_demo = true limit 1`;
    if (existing.length > 0) return;
    await seedDemoInTx(tx);
  });
}

export async function ensureDemoOrganization(deps: Deps): Promise<void> {
  const existing = await deps.sql`select id from public.organizations where is_demo = true limit 1`;
  if (existing.length > 0) return;
  await seedDemo(deps);
}

export async function resetDemoOrganization(deps: Deps): Promise<void> {
  await deps.sql.begin(async (tx) => {
    await tx`select pg_advisory_xact_lock(784512001)`;
    await tx`delete from public.organizations where is_demo = true`;
    await tx`delete from public.users where email like ${`%@${DEMO_EMAIL_DOMAIN}`}`;
    await tx`delete from public.email_outbox where to_email like ${`%@${DEMO_EMAIL_DOMAIN}`}`;
    await seedDemoInTx(tx);
  });
}

export async function seedDemoOrganization(
  databaseUrl: string,
): Promise<{ organizationName: string; requests: number }> {
  const sql: Sql = createSql(databaseUrl, { max: 2 });
  try {
    const deps: Deps = { sql, config: loadConfig({ databaseUrl }) };
    await resetDemoOrganization(deps);
    const [count] = await sql<{ count: number }[]>`
      select count(*)::int as count from public.requests r
      join public.organizations o on o.id = r.organization_id where o.is_demo = true
    `;
    return { organizationName: DEMO_ORG_NAME, requests: count?.count ?? 0 };
  } finally {
    await sql.end({ timeout: 5 });
  }
}
