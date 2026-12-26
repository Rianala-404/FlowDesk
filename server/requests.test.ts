import { afterAll, beforeEach, describe, expect, it } from "vitest";
import type {
  ProcessDetailDTO,
  ProcessListItemDTO,
  RequestDetailDTO,
  TeamResponse,
} from "../shared/api";
import type { FormSchema, WorkflowDefinition } from "../shared/schemas";
import {
  api,
  createTestContext,
  openSandbox,
  pdfFile,
  personaHeaders,
  resetTestDb,
  type SandboxSession,
} from "./test/helpers";

const ctx = createTestContext();

beforeEach(async () => {
  await resetTestDb(ctx.sql);
});

afterAll(async () => {
  await ctx.sql.end({ timeout: 5 });
});

async function findProcess(sandbox: SandboxSession, name: string): Promise<ProcessListItemDTO> {
  const admin = personaHeaders(sandbox, "aina");
  const list = await api<{ processes: ProcessListItemDTO[] }>(ctx.app, "GET", "/api/processes", {
    token: admin.token,
    headers: admin.headers,
  });
  expect(list.status).toBe(200);
  const process = list.data.processes.find((item) => item.name === name);
  if (!process) throw new Error(`Processus introuvable : ${name}`);
  return process;
}

async function createFraisDraft(
  sandbox: SandboxSession,
  fraisProcessId: string,
  montant: number,
  options: { file?: boolean; objet?: string } = {},
): Promise<string> {
  const hery = personaHeaders(sandbox, "hery");
  const created = await api<{ id: string }>(ctx.app, "POST", "/api/requests", {
    token: hery.token,
    headers: hery.headers,
    body: { processId: fraisProcessId },
  });
  expect(created.status).toBe(201);
  const requestId = created.data.id;
  const patched = await api(ctx.app, "PATCH", `/api/requests/${requestId}`, {
    token: hery.token,
    headers: hery.headers,
    body: {
      data: {
        objet: options.objet ?? "Séminaire équipe",
        montant,
        date_depense: "2026-12-18",
        categorie: "Hébergement",
      },
    },
  });
  expect(patched.status).toBe(200);
  if (options.file !== false) {
    const form = new FormData();
    form.append("fieldId", "justificatif");
    form.append("file", pdfFile("recu-seminaire.pdf"));
    const upload = await api(ctx.app, "POST", `/api/requests/${requestId}/attachments`, {
      token: hery.token,
      headers: hery.headers,
      formData: form,
    });
    expect(upload.status).toBe(201);
  }
  return requestId;
}

async function detailAs(
  sandbox: SandboxSession,
  persona: "aina" | "rado" | "fanja" | "hery",
  requestId: string,
): Promise<RequestDetailDTO> {
  const headers = personaHeaders(sandbox, persona);
  const response = await api<RequestDetailDTO>(ctx.app, "GET", `/api/requests/${requestId}`, {
    token: headers.token,
    headers: headers.headers,
  });
  expect(response.status).toBe(200);
  return response.data;
}

describe("demandes et validations dans la démonstration", () => {
  it("déroule une note de frais > 500 000 Ar avec pièce jointe et validations parallèles", async () => {
    const sandbox = await openSandbox(ctx);
    const admin = personaHeaders(sandbox, "aina");
    const frais = await findProcess(sandbox, "Note de frais");

    const hery = personaHeaders(sandbox, "hery");
    const formResponse = await api(ctx.app, "GET", `/api/requests/new/${frais.id}`, {
      token: hery.token,
      headers: hery.headers,
    });
    expect(formResponse.status).toBe(200);
    expect(formResponse.data.versionNumber).toBe(1);
    expect(formResponse.data.formSchema.fields).toHaveLength(5);

    const requestId = await createFraisDraft(sandbox, frais.id, 700000);

    const beforeSubmit = await detailAs(sandbox, "hery", requestId);
    expect(beforeSubmit.request.status).toBe("draft");
    expect(beforeSubmit.attachments).toHaveLength(1);
    expect(beforeSubmit.permissions.canSubmit).toBe(true);

    // Un brouillon reste privé, même pour un administrateur.
    const adminReadsDraft = await api(ctx.app, "GET", `/api/requests/${requestId}`, {
      token: admin.token,
      headers: admin.headers,
    });
    expect(adminReadsDraft.status).toBe(404);

    const submit = await api(ctx.app, "POST", `/api/requests/${requestId}/submit`, {
      token: hery.token,
      headers: hery.headers,
    });
    expect(submit.status).toBe(200);

    const afterSubmit = await detailAs(sandbox, "hery", requestId);
    expect(afterSubmit.request.status).toBe("pending");
    expect(afterSubmit.request.reference).toMatch(/^FRA-\d{4}-\d{6}$/);
    expect(afterSubmit.tasks).toHaveLength(1);
    expect(afterSubmit.tasks[0]!.nodeLabel).toBe("Validation du responsable");
    expect(afterSubmit.tasks[0]!.status).toBe("pending");
    expect(afterSubmit.myPendingTaskId).toBeNull();
    expect(afterSubmit.permissions.canEditDraft).toBe(false);

    // Téléchargement de la pièce jointe par le demandeur.
    const attachmentId = afterSubmit.attachments[0]!.id;
    const download = await ctx.app.request(
      `/api/requests/${requestId}/attachments/${attachmentId}/download`,
      {
        headers: {
          authorization: `Bearer ${hery.token}`,
          "x-sandbox-persona": hery.headers["x-sandbox-persona"]!,
        },
      },
    );
    expect(download.status).toBe(200);
    expect(download.headers.get("content-type")).toBe("application/pdf");
    expect(download.headers.get("content-disposition")).toContain("attachment");
    expect(download.headers.get("x-content-type-options")).toBe("nosniff");
    expect(await download.text()).toContain("%PDF-1.4");

    // Rado retrouve la demande dans sa file et ne peut pas laisser Hery valider.
    const rado = personaHeaders(sandbox, "rado");
    const queue = await api(ctx.app, "GET", "/api/requests?scope=assigned", {
      token: rado.token,
      headers: rado.headers,
    });
    expect(queue.status).toBe(200);
    const queueItem = queue.data.requests.find((item: { id: string }) => item.id === requestId);
    expect(queueItem).toBeTruthy();
    expect(queue.data.summary.toTreat).toBeGreaterThan(0);

    const radoDetail = await detailAs(sandbox, "rado", requestId);
    const managerTaskId = radoDetail.myPendingTaskId!;
    expect(managerTaskId).toBeTruthy();
    const heryAttempts = await api(ctx.app, "POST", `/api/requests/${requestId}/decision`, {
      token: hery.token,
      headers: hery.headers,
      body: { taskId: managerTaskId, decision: "approved" },
    });
    expect(heryAttempts.status).toBe(403);

    const radoDecision = await api(ctx.app, "POST", `/api/requests/${requestId}/decision`, {
      token: rado.token,
      headers: rado.headers,
      body: { taskId: managerTaskId, decision: "approved", comment: "Budget conforme" },
    });
    expect(radoDecision.status).toBe(200);

    const afterManager = await detailAs(sandbox, "rado", requestId);
    expect(afterManager.request.status).toBe("in_progress");
    const pendingNodes = afterManager.tasks
      .filter((task) => task.status === "pending")
      .map((task) => task.nodeLabel)
      .sort();
    expect(pendingNodes).toEqual(["Validation comptabilité", "Validation direction"].sort());
    const eventTypes = afterManager.events.map((event) => event.type);
    expect(eventTypes).toContain("condition_taken");
    expect(eventTypes).toContain("parallel_started");
    const conditionEvent = afterManager.events.find((event) => event.type === "condition_taken");
    expect(conditionEvent?.payload.branch).toBe("yes");
    expect(String(conditionEvent?.payload.summary)).toContain("Condition remplie");

    // Fanja (comptabilité) valide : la demande reste en cours, en attente de la direction.
    const fanja = personaHeaders(sandbox, "fanja");
    const fanjaDetail = await detailAs(sandbox, "fanja", requestId);
    expect(fanjaDetail.myPendingTaskId).toBeTruthy();
    const comptabiliteTask = fanjaDetail.tasks.find(
      (task) => task.nodeLabel === "Validation comptabilité" && task.status === "pending",
    )!;
    const fanjaDecision = await api(ctx.app, "POST", `/api/requests/${requestId}/decision`, {
      token: fanja.token,
      headers: fanja.headers,
      body: { taskId: comptabiliteTask.id, decision: "approved", comment: "Facture conforme" },
    });
    expect(fanjaDecision.status).toBe(200);

    const afterFanja = await detailAs(sandbox, "aina", requestId);
    expect(afterFanja.request.status).toBe("in_progress");
    expect(afterFanja.tasks.filter((task) => task.status === "pending")).toHaveLength(1);
    expect(afterFanja.tasks.filter((task) => task.status === "pending")[0]!.nodeLabel).toBe(
      "Validation direction",
    );

    const directionTaskId = afterFanja.myPendingTaskId!;
    const ainaDecision = await api(ctx.app, "POST", `/api/requests/${requestId}/decision`, {
      token: admin.token,
      headers: admin.headers,
      body: { taskId: directionTaskId, decision: "approved" },
    });
    expect(ainaDecision.status).toBe(200);

    const final = await detailAs(sandbox, "hery", requestId);
    expect(final.request.status).toBe("approved");
    expect(final.request.decidedAt).toBeTruthy();
    expect(final.tasks.every((task) => task.status === "approved")).toBe(true);
    const finalTypes = final.events.map((event) => event.type);
    expect(finalTypes).toContain("parallel_joined");
    expect(finalTypes[finalTypes.length - 1]).toBe("approved");
    expect(final.request.title).toBe("Séminaire équipe");

    // Notifications du demandeur et lecture.
    const notifications = await api(ctx.app, "GET", "/api/notifications", {
      token: hery.token,
      headers: hery.headers,
    });
    expect(notifications.status).toBe(200);
    expect(notifications.data.unreadCount).toBeGreaterThan(0);
    const approvalNotification = notifications.data.notifications.find(
      (item: { type: string; requestId: string }) =>
        item.requestId === requestId && item.type === "request_approved",
    );
    expect(approvalNotification).toBeTruthy();
    const readOne = await api(
      ctx.app,
      "POST",
      `/api/notifications/${approvalNotification.id}/read`,
      {
        token: hery.token,
        headers: hery.headers,
      },
    );
    expect(readOne.status).toBe(200);
    const readAll = await api(ctx.app, "POST", "/api/notifications/read-all", {
      token: hery.token,
      headers: hery.headers,
    });
    expect(readAll.status).toBe(200);
    const afterRead = await api(ctx.app, "GET", "/api/notifications", {
      token: hery.token,
      headers: hery.headers,
    });
    expect(afterRead.data.unreadCount).toBe(0);

    // Aucun e-mail n’est envoyé depuis la démo.
    const [outboxCount] = await ctx.sql<{ count: number }[]>`
      select count(*)::int as count from public.email_outbox
    `;
    expect(outboxCount?.count).toBe(0);

    // Le tableau de bord admin et le tableau de bord employé sont cohérents.
    const dashboard = await api(ctx.app, "GET", "/api/dashboard", {
      token: admin.token,
      headers: admin.headers,
    });
    expect(dashboard.status).toBe(200);
    expect(dashboard.data.isAdmin).toBe(true);
    expect(dashboard.data.stats.submitted).toBeGreaterThan(0);
    expect(dashboard.data.byProcess.length).toBeGreaterThan(0);
    expect(dashboard.data.myTasks.length).toBeGreaterThan(0);
    const heryDashboard = await api(ctx.app, "GET", "/api/dashboard", {
      token: hery.token,
      headers: hery.headers,
    });
    expect(heryDashboard.data.isAdmin).toBe(false);
    expect(heryDashboard.data.stats).toBeNull();
    expect(heryDashboard.data.myRequests.open.length).toBeGreaterThan(0);
    expect(
      heryDashboard.data.processesToStart.map((item: { name: string }) => item.name),
    ).toContain("Demande d’achat");
  });

  it("annule les branches sœurs quand une validation refuse", async () => {
    const sandbox = await openSandbox(ctx);
    const frais = await findProcess(sandbox, "Note de frais");
    const hery = personaHeaders(sandbox, "hery");
    const rado = personaHeaders(sandbox, "rado");
    const fanja = personaHeaders(sandbox, "fanja");
    const aina = personaHeaders(sandbox, "aina");

    const requestId = await createFraisDraft(sandbox, frais.id, 900000);
    expect(
      (
        await api(ctx.app, "POST", `/api/requests/${requestId}/submit`, {
          token: hery.token,
          headers: hery.headers,
        })
      ).status,
    ).toBe(200);

    const radoDetail = await detailAs(sandbox, "rado", requestId);
    expect(
      (
        await api(ctx.app, "POST", `/api/requests/${requestId}/decision`, {
          token: rado.token,
          headers: rado.headers,
          body: { taskId: radoDetail.myPendingTaskId, decision: "approved" },
        })
      ).status,
    ).toBe(200);

    const fanjaDetail = await detailAs(sandbox, "fanja", requestId);
    const comptabiliteTask = fanjaDetail.tasks.find(
      (task) => task.status === "pending" && task.nodeLabel === "Validation comptabilité",
    )!;
    const ainaDetail = await detailAs(sandbox, "aina", requestId);
    const directionTaskId = ainaDetail.myPendingTaskId!;

    const withoutComment = await api(ctx.app, "POST", `/api/requests/${requestId}/decision`, {
      token: aina.token,
      headers: aina.headers,
      body: { taskId: directionTaskId, decision: "refused", comment: "   " },
    });
    expect(withoutComment.status).toBe(422);
    expect(withoutComment.data.error.fields.comment).toBeTruthy();

    const refused = await api(ctx.app, "POST", `/api/requests/${requestId}/decision`, {
      token: aina.token,
      headers: aina.headers,
      body: {
        taskId: directionTaskId,
        decision: "refused",
        comment: "Déplacement non prévu au budget du trimestre.",
      },
    });
    expect(refused.status).toBe(200);

    const final = await detailAs(sandbox, "hery", requestId);
    expect(final.request.status).toBe("refused");
    expect(final.request.decidedAt).toBeTruthy();
    const comptabiliteAfter = final.tasks.find((task) => task.id === comptabiliteTask.id)!;
    expect(comptabiliteAfter.status).toBe("cancelled");
    const directionAfter = final.tasks.find((task) => task.id === directionTaskId)!;
    expect(directionAfter.status).toBe("refused");
    expect(directionAfter.comment).toContain("budget");
    expect(final.events.map((event) => event.type)).toContain("step_refused");
    expect(final.events[final.events.length - 1]!.type).toBe("refused");

    const lateDecision = await api(ctx.app, "POST", `/api/requests/${requestId}/decision`, {
      token: fanja.token,
      headers: fanja.headers,
      body: { taskId: comptabiliteTask.id, decision: "approved" },
    });
    expect(lateDecision.status).toBe(409);

    const cancelledNotice = await api(ctx.app, "GET", "/api/notifications", {
      token: fanja.token,
      headers: fanja.headers,
    });
    expect(
      cancelledNotice.data.notifications.some(
        (item: { requestId: string; type: string }) =>
          item.requestId === requestId && item.type === "task_cancelled",
      ),
    ).toBe(true);

    const comment = await api(ctx.app, "POST", `/api/requests/${requestId}/comments`, {
      token: hery.token,
      headers: hery.headers,
      body: { comment: "Je peux transmettre un justificatif complémentaire si besoin." },
    });
    expect(comment.status).toBe(201);
    const withComment = await detailAs(sandbox, "hery", requestId);
    const commentEvent = withComment.events.find((event) => event.type === "comment_added");
    expect(commentEvent?.comment).toContain("justificatif complémentaire");
    expect(commentEvent?.actorName).toBe("Hery Randria");
  });

  it("valide les brouillons, les formats de pièces jointes et les tailles", async () => {
    const sandbox = await openSandbox(ctx);
    const frais = await findProcess(sandbox, "Note de frais");
    const hery = personaHeaders(sandbox, "hery");

    const created = await api<{ id: string }>(ctx.app, "POST", "/api/requests", {
      token: hery.token,
      headers: hery.headers,
      body: { processId: frais.id },
    });
    const requestId = created.data.id;

    const incomplete = await api(ctx.app, "POST", `/api/requests/${requestId}/submit`, {
      token: hery.token,
      headers: hery.headers,
    });
    expect(incomplete.status).toBe(422);
    expect(Object.keys(incomplete.data.error.fields).sort()).toEqual(
      ["categorie", "date_depense", "justificatif", "montant", "objet"].sort(),
    );

    const negative = await api(ctx.app, "PATCH", `/api/requests/${requestId}`, {
      token: hery.token,
      headers: hery.headers,
      body: {
        data: { objet: "Test", montant: -10, categorie: "Transport", date_depense: "2026-12-18" },
      },
    });
    expect(negative.status).toBe(422);
    expect(negative.data.error.fields.montant).toBeTruthy();

    const tooBig = new FormData();
    tooBig.append("fieldId", "justificatif");
    tooBig.append(
      "file",
      new File([new Uint8Array(5 * 1024 * 1024 + 1)], "enorme.pdf", { type: "application/pdf" }),
    );
    const tooBigResponse = await api(ctx.app, "POST", `/api/requests/${requestId}/attachments`, {
      token: hery.token,
      headers: hery.headers,
      formData: tooBig,
    });
    expect(tooBigResponse.status).toBe(413);

    const fakePdf = new FormData();
    fakePdf.append("fieldId", "justificatif");
    fakePdf.append(
      "file",
      new File(["<html><script>alert(1)</script></html>"], "faux.pdf", { type: "application/pdf" }),
    );
    const fakeResponse = await api(ctx.app, "POST", `/api/requests/${requestId}/attachments`, {
      token: hery.token,
      headers: hery.headers,
      formData: fakePdf,
    });
    expect(fakeResponse.status).toBe(415);

    const executable = new FormData();
    executable.append("fieldId", "justificatif");
    executable.append(
      "file",
      new File(["MZ"], "programme.exe", { type: "application/x-msdownload" }),
    );
    const executableResponse = await api(
      ctx.app,
      "POST",
      `/api/requests/${requestId}/attachments`,
      {
        token: hery.token,
        headers: hery.headers,
        formData: executable,
      },
    );
    expect(executableResponse.status).toBe(415);

    const goodForm = new FormData();
    goodForm.append("fieldId", "justificatif");
    goodForm.append("file", pdfFile());
    const uploaded = await api(ctx.app, "POST", `/api/requests/${requestId}/attachments`, {
      token: hery.token,
      headers: hery.headers,
      formData: goodForm,
    });
    expect(uploaded.status).toBe(201);

    const deleted = await api(
      ctx.app,
      "DELETE",
      `/api/requests/${requestId}/attachments/${uploaded.data.id}`,
      { token: hery.token, headers: hery.headers },
    );
    expect(deleted.status).toBe(204);

    const patched = await api(ctx.app, "PATCH", `/api/requests/${requestId}`, {
      token: hery.token,
      headers: hery.headers,
      body: {
        data: {
          objet: "Taxi client",
          montant: 45000,
          date_depense: "2026-12-18",
          categorie: "Transport",
        },
      },
    });
    expect(patched.status).toBe(200);
    const missingFile = await api(ctx.app, "POST", `/api/requests/${requestId}/submit`, {
      token: hery.token,
      headers: hery.headers,
    });
    expect(missingFile.status).toBe(422);
    expect(missingFile.data.error.fields.justificatif).toBeTruthy();
  });

  it("construit un processus, bloque une publication incohérente et gère le versionnement", async () => {
    const sandbox = await openSandbox(ctx);
    const aina = personaHeaders(sandbox, "aina");
    const rado = personaHeaders(sandbox, "rado");
    const hery = personaHeaders(sandbox, "hery");

    const team = await api<TeamResponse>(ctx.app, "GET", "/api/team", {
      token: aina.token,
      headers: aina.headers,
    });
    const directionRole = team.data.roles.find((role) => role.name === "Direction")!;

    const created = await api<{ id: string; prefix: string }>(ctx.app, "POST", "/api/processes", {
      token: aina.token,
      headers: aina.headers,
      body: { name: "Demande de test", description: "Processus créé par le test.", prefix: "TST" },
    });
    expect(created.status).toBe(201);
    const processId = created.data.id;

    const formSchema: FormSchema = {
      fields: [
        { id: "intitule", type: "short_text", label: "Intitulé", required: true },
        { id: "montant", type: "amount", label: "Montant", required: true, validation: { min: 0 } },
      ],
    };
    const invalidWorkflow: WorkflowDefinition = {
      nodes: [
        { id: "start", type: "start" },
        {
          id: "manager",
          type: "approval",
          label: "Validation du responsable",
          assignee: { type: "requester_manager" },
        },
        {
          id: "cond",
          type: "condition",
          label: "Montant supérieur à 100 Ar ?",
          rules: [{ id: "r1", fieldId: "montant", operator: "gt", value: 100 }],
        },
        {
          id: "direction",
          type: "approval",
          label: "Validation direction",
          assignee: { type: "role", roleId: directionRole.id },
        },
        { id: "end", type: "end", outcome: "approved" },
      ],
      edges: [
        { id: "e1", from: "start", to: "manager" },
        { id: "e2", from: "manager", to: "cond" },
        { id: "e3", from: "cond", to: "direction", branch: "yes" },
        { id: "e4", from: "direction", to: "end" },
      ],
    };
    const savedInvalid = await api(ctx.app, "PUT", `/api/processes/${processId}/draft`, {
      token: aina.token,
      headers: aina.headers,
      body: { formSchema, workflow: invalidWorkflow },
    });
    expect(savedInvalid.status).toBe(200);

    const failedPublish = await api(ctx.app, "POST", `/api/processes/${processId}/draft/publish`, {
      token: aina.token,
      headers: aina.headers,
    });
    expect(failedPublish.status).toBe(422);
    expect(failedPublish.data.error.code).toBe("VALIDATION_FAILED");
    expect(
      failedPublish.data.error.issues.some(
        (issue: { code: string }) => issue.code === "condition_branches",
      ),
    ).toBe(true);

    const workflowV1: WorkflowDefinition = {
      ...invalidWorkflow,
      edges: [...invalidWorkflow.edges, { id: "e5", from: "cond", to: "end", branch: "no" }],
    };
    const savedValid = await api(ctx.app, "PUT", `/api/processes/${processId}/draft`, {
      token: aina.token,
      headers: aina.headers,
      body: { formSchema, workflow: workflowV1 },
    });
    expect(savedValid.status).toBe(200);
    const publishedV1 = await api(ctx.app, "POST", `/api/processes/${processId}/draft/publish`, {
      token: aina.token,
      headers: aina.headers,
    });
    expect(publishedV1.status).toBe(200);
    expect(publishedV1.data.versionNumber).toBe(1);
    expect(publishedV1.data.status).toBe("published");

    // Hery commence une demande sur la version 1 (seuil 100 Ar).
    const requestV1 = await api<{ id: string }>(ctx.app, "POST", "/api/requests", {
      token: hery.token,
      headers: hery.headers,
      body: { processId },
    });
    expect(requestV1.status).toBe(201);
    expect(
      (
        await api(ctx.app, "PATCH", `/api/requests/${requestV1.data.id}`, {
          token: hery.token,
          headers: hery.headers,
          body: { data: { intitule: "Achat version 1", montant: 150 } },
        })
      ).status,
    ).toBe(200);

    // L’admin prépare et publie la version 2 avec un seuil à 200 Ar.
    const newDraft = await api<{ versionId: string }>(
      ctx.app,
      "POST",
      `/api/processes/${processId}/draft`,
      {
        token: aina.token,
        headers: aina.headers,
      },
    );
    expect(newDraft.status).toBe(201);
    const workflowV2: WorkflowDefinition = {
      ...workflowV1,
      nodes: workflowV1.nodes.map((node) =>
        node.id === "cond"
          ? {
              ...node,
              type: "condition" as const,
              label: "Montant supérieur à 200 Ar ?",
              rules: [{ id: "r1", fieldId: "montant", operator: "gt" as const, value: 200 }],
            }
          : node,
      ),
    };
    const savedV2 = await api(ctx.app, "PUT", `/api/processes/${processId}/draft`, {
      token: aina.token,
      headers: aina.headers,
      body: { formSchema, workflow: workflowV2 },
    });
    expect(savedV2.status).toBe(200);
    const publishedV2 = await api(ctx.app, "POST", `/api/processes/${processId}/draft/publish`, {
      token: aina.token,
      headers: aina.headers,
    });
    expect(publishedV2.status).toBe(200);
    expect(publishedV2.data.versionNumber).toBe(2);

    const detail = await api<ProcessDetailDTO>(ctx.app, "GET", `/api/processes/${processId}`, {
      token: aina.token,
      headers: aina.headers,
    });
    expect(detail.status).toBe(200);
    expect(detail.data.published?.versionNumber).toBe(2);
    expect(
      detail.data.versions.map((version) => `${version.versionNumber}:${version.status}`),
    ).toEqual(["2:published", "1:retired"]);
    expect(detail.data.canCreateDraft).toBe(true);

    // La demande commencée avant la publication reste sur la version 1 et suit son seuil.
    const submittedV1 = await api(ctx.app, "POST", `/api/requests/${requestV1.data.id}/submit`, {
      token: hery.token,
      headers: hery.headers,
    });
    expect(submittedV1.status).toBe(200);
    const v1AfterSubmit = await detailAs(sandbox, "hery", requestV1.data.id);
    expect(v1AfterSubmit.request.version.versionNumber).toBe(1);
    expect(v1AfterSubmit.request.reference).toMatch(/^TST-\d{4}-000001$/);

    const radoTaskV1 = (await detailAs(sandbox, "rado", requestV1.data.id)).myPendingTaskId!;
    expect(
      (
        await api(ctx.app, "POST", `/api/requests/${requestV1.data.id}/decision`, {
          token: rado.token,
          headers: rado.headers,
          body: { taskId: radoTaskV1, decision: "approved" },
        })
      ).status,
    ).toBe(200);
    const v1InProgress = await detailAs(sandbox, "aina", requestV1.data.id);
    expect(v1InProgress.request.status).toBe("in_progress");
    expect(v1InProgress.myPendingTaskId).toBeTruthy();

    // Une nouvelle demande utilise la version 2 : 150 Ar passe sous le seuil.
    const requestV2 = await api<{ id: string }>(ctx.app, "POST", "/api/requests", {
      token: hery.token,
      headers: hery.headers,
      body: { processId },
    });
    await api(ctx.app, "PATCH", `/api/requests/${requestV2.data.id}`, {
      token: hery.token,
      headers: hery.headers,
      body: { data: { intitule: "Achat version 2", montant: 150 } },
    });
    expect(
      (
        await api(ctx.app, "POST", `/api/requests/${requestV2.data.id}/submit`, {
          token: hery.token,
          headers: hery.headers,
        })
      ).status,
    ).toBe(200);
    const v2DraftDetail = await detailAs(sandbox, "hery", requestV2.data.id);
    expect(v2DraftDetail.request.version.versionNumber).toBe(2);
    const radoTaskV2 = (await detailAs(sandbox, "rado", requestV2.data.id)).myPendingTaskId!;
    await api(ctx.app, "POST", `/api/requests/${requestV2.data.id}/decision`, {
      token: rado.token,
      headers: rado.headers,
      body: { taskId: radoTaskV2, decision: "approved" },
    });
    expect((await detailAs(sandbox, "hery", requestV2.data.id)).request.status).toBe("approved");

    // Un collaborateur ne voit pas les brouillons de processus ; l’archivage retire le processus des nouvelles demandes.
    const heryDetail = await api<ProcessDetailDTO>(ctx.app, "GET", `/api/processes/${processId}`, {
      token: hery.token,
      headers: hery.headers,
    });
    expect(heryDetail.status).toBe(200);
    expect(heryDetail.data.draft).toBeNull();
    expect(heryDetail.data.canEdit).toBe(false);

    const archive = await api(ctx.app, "POST", `/api/processes/${processId}/archive`, {
      token: aina.token,
      headers: aina.headers,
    });
    expect(archive.status).toBe(200);
    const heryOptions = await api(ctx.app, "GET", "/api/requests/processes", {
      token: hery.token,
      headers: hery.headers,
    });
    expect(heryOptions.data.processes.some((item: { id: string }) => item.id === processId)).toBe(
      false,
    );
    const publishArchived = await api(ctx.app, "POST", `/api/processes/${processId}/draft`, {
      token: aina.token,
      headers: aina.headers,
    });
    expect(publishArchived.status).toBe(409);
  });

  it("limite les actions dans la sandbox et protège la réinitialisation", async () => {
    const sandbox = await openSandbox(ctx);
    const aina = personaHeaders(sandbox, "aina");
    const hery = personaHeaders(sandbox, "hery");

    const invite = await api(ctx.app, "POST", "/api/team/invitations", {
      token: aina.token,
      headers: aina.headers,
      body: { email: "nouveau@exemple.test", name: "Nouveau", roleIds: [], isAdmin: false },
    });
    expect(invite.status).toBe(403);
    expect(invite.data.error.code).toBe("SANDBOX_FORBIDDEN");

    const createRole = await api(ctx.app, "POST", "/api/team/roles", {
      token: aina.token,
      headers: aina.headers,
      body: { name: "Rôle de test" },
    });
    expect(createRole.status).toBe(403);

    const heryRole = await api(ctx.app, "POST", "/api/team/roles", {
      token: hery.token,
      headers: hery.headers,
      body: { name: "Rôle interdit" },
    });
    expect(heryRole.status).toBe(403);
    expect(heryRole.data.error.code).toBe("FORBIDDEN");

    const profile = await api(ctx.app, "PATCH", "/api/auth/profile", {
      token: aina.token,
      headers: aina.headers,
      body: { name: "Nom modifié" },
    });
    expect(profile.status).toBe(403);

    const unknownPersona = await api(ctx.app, "GET", "/api/auth/me", {
      token: sandbox.token,
      headers: { "x-sandbox-persona": "00000000-0000-4000-8000-000000000000" },
    });
    expect(unknownPersona.status).toBe(200);
    expect(unknownPersona.data.membership.isAdmin).toBe(true);

    const badReset = await api(ctx.app, "POST", "/api/internal/demo-reset", {
      headers: { "x-demo-reset-token": "mauvais-jeton" },
    });
    expect(badReset.status).toBe(403);
    const reset = await api(ctx.app, "POST", "/api/internal/demo-reset", {
      headers: { "x-demo-reset-token": "test-reset-token" },
    });
    expect(reset.status).toBe(200);

    const afterReset = await api(ctx.app, "GET", "/api/auth/me", {
      token: aina.token,
      headers: aina.headers,
    });
    expect(afterReset.status).toBe(200);
    expect(afterReset.data.membership.organizationName).toBe("Miaraka Distribution");
    const processes = await api(ctx.app, "GET", "/api/requests/processes", {
      token: hery.token,
      headers: hery.headers,
    });
    expect(processes.data.processes.length).toBeGreaterThanOrEqual(4);
  });
});
