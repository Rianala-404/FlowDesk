import { afterAll, beforeEach, describe, expect, it } from "vitest";
import {
  api,
  createTestContext,
  extractTokenFromLatestEmail,
  openSandbox,
  resetTestDb,
  signupVerified,
} from "./test/helpers";

const ctx = createTestContext();

beforeEach(async () => {
  await resetTestDb(ctx.sql);
});

afterAll(async () => {
  await ctx.sql.end({ timeout: 5 });
});

describe("isolation des espaces et parcours réel", () => {
  it("cloisonne les espaces et déroule une validation de bout en bout", async () => {
    const alice = await signupVerified(ctx, {
      name: "Alice Admin",
      email: "alice@espace-a.test",
      organizationName: "Espace A",
    });
    const bob = await signupVerified(ctx, {
      name: "Bob Admin",
      email: "bob@espace-b.test",
      organizationName: "Espace B",
    });

    // Carole rejoint l’espace A et devient le responsable d’Alice.
    const invitation = await api(ctx.app, "POST", "/api/team/invitations", {
      token: alice.token,
      body: { email: "carole@espace-a.test", name: "Carole Manager", roleIds: [], isAdmin: false },
    });
    expect(invitation.status).toBe(201);
    const inviteToken = await extractTokenFromLatestEmail(ctx.sql, "carole@espace-a.test");
    const carole = await api(ctx.app, "POST", `/api/invitations/${inviteToken}/accept`, {
      body: { password: "CarolePass123" },
    });
    expect(carole.status).toBe(201);
    const caroleMembershipId = carole.data.membership.id as string;
    const managerSet = await api(ctx.app, "PATCH", `/api/team/members/${alice.membership.id}`, {
      token: alice.token,
      body: { managerId: caroleMembershipId },
    });
    expect(managerSet.status).toBe(200);

    const createdA = await api(ctx.app, "POST", "/api/processes", {
      token: alice.token,
      body: { name: "Demande d’achat A", prefix: "AAA" },
    });
    expect(createdA.status).toBe(201);
    const createdB = await api(ctx.app, "POST", "/api/processes", {
      token: bob.token,
      body: { name: "Demande d’achat B", prefix: "BBB" },
    });
    expect(createdB.status).toBe(201);

    const publishedA = await api(
      ctx.app,
      "POST",
      `/api/processes/${createdA.data.id}/draft/publish`,
      {
        token: alice.token,
      },
    );
    expect(publishedA.status).toBe(200);
    expect(publishedA.data.status).toBe("published");
    expect(publishedA.data.versionNumber).toBe(1);

    const bobReadsA = await api(ctx.app, "GET", `/api/processes/${createdA.data.id}`, {
      token: bob.token,
    });
    expect(bobReadsA.status).toBe(404);
    const bobPublishesA = await api(
      ctx.app,
      "POST",
      `/api/processes/${createdA.data.id}/draft/publish`,
      { token: bob.token },
    );
    expect(bobPublishesA.status).toBe(404);

    const bobList = await api(ctx.app, "GET", "/api/processes", { token: bob.token });
    expect(bobList.status).toBe(200);
    expect(bobList.data.processes.map((item: { id: string }) => item.id)).toEqual([
      createdB.data.id,
    ]);

    const draft = await api(ctx.app, "POST", "/api/requests", {
      token: alice.token,
      body: { processId: createdA.data.id },
    });
    expect(draft.status).toBe(201);
    const requestId = draft.data.id as string;

    const submitted = await api(ctx.app, "POST", `/api/requests/${requestId}/submit`, {
      token: alice.token,
    });
    expect(submitted.status).toBe(200);

    const detail = await api(ctx.app, "GET", `/api/requests/${requestId}`, { token: alice.token });
    expect(detail.status).toBe(200);
    expect(detail.data.request.status).toBe("pending");
    expect(detail.data.request.reference).toMatch(/^AAA-\d{4}-\d{6}$/);
    expect(detail.data.tasks).toHaveLength(1);
    expect(detail.data.tasks[0].fallback).toBe(false);
    expect(detail.data.tasks[0].assigneeLabel).toBe("Carole Manager");
    expect(detail.data.events.map((event: { type: string }) => event.type)).toEqual(["submitted"]);
    expect(detail.data.myPendingTaskId).toBeNull();
    const taskId = detail.data.tasks[0].id as string;
    expect(taskId).toBeTruthy();

    // Le responsable retrouve la demande dans sa file.
    const caroleQueue = await api(ctx.app, "GET", "/api/requests?scope=assigned", {
      token: carole.data.token,
    });
    expect(caroleQueue.status).toBe(200);
    expect(caroleQueue.data.requests.map((item: { id: string }) => item.id)).toEqual([requestId]);
    const caroleDetail = await api(ctx.app, "GET", `/api/requests/${requestId}`, {
      token: carole.data.token,
    });
    expect(caroleDetail.data.myPendingTaskId).toBe(taskId);

    const bobReadsRequest = await api(ctx.app, "GET", `/api/requests/${requestId}`, {
      token: bob.token,
    });
    expect(bobReadsRequest.status).toBe(404);
    const bobListRequests = await api(ctx.app, "GET", "/api/requests?scope=all", {
      token: bob.token,
    });
    expect(bobListRequests.status).toBe(200);
    expect(bobListRequests.data.requests).toHaveLength(0);
    const bobDecides = await api(ctx.app, "POST", `/api/requests/${requestId}/decision`, {
      token: bob.token,
      body: { taskId, decision: "approved" },
    });
    expect(bobDecides.status).toBe(404);
    const bobEditsMember = await api(ctx.app, "PATCH", `/api/team/members/${alice.membership.id}`, {
      token: bob.token,
      body: { isAdmin: true },
    });
    expect(bobEditsMember.status).toBe(404);

    const taskEmails = await ctx.sql<{ to_email: string; subject: string; status: string }[]>`
      select to_email, subject, status from public.email_outbox
      where lower(to_email) = 'carole@espace-a.test' order by created_at asc
    `;
    expect(taskEmails.some((email) => email.subject.startsWith("À valider"))).toBe(true);
    expect(taskEmails.every((email) => email.status === "sent")).toBe(true);

    const aliceApproves = await api(ctx.app, "POST", `/api/requests/${requestId}/decision`, {
      token: alice.token,
      body: { taskId, decision: "approved" },
    });
    expect(aliceApproves.status).toBe(403);

    const approved = await api(ctx.app, "POST", `/api/requests/${requestId}/decision`, {
      token: carole.data.token,
      body: { taskId, decision: "approved", comment: "Validé pour le test" },
    });
    expect(approved.status).toBe(200);

    const finalDetail = await api(ctx.app, "GET", `/api/requests/${requestId}`, {
      token: alice.token,
    });
    expect(finalDetail.data.request.status).toBe("approved");
    expect(finalDetail.data.request.decidedAt).toBeTruthy();
    expect(finalDetail.data.events.map((event: { type: string }) => event.type)).toEqual([
      "submitted",
      "step_approved",
      "approved",
    ]);

    const finalEmails = await ctx.sql<{ subject: string }[]>`
      select subject from public.email_outbox
      where lower(to_email) = 'alice@espace-a.test' order by created_at asc
    `;
    expect(finalEmails.some((email) => email.subject.startsWith("Demande approuvée"))).toBe(true);

    const sandbox = await openSandbox(ctx);
    const sandboxReadsA = await api(ctx.app, "GET", `/api/requests/${requestId}`, {
      token: sandbox.token,
    });
    expect(sandboxReadsA.status).toBe(404);

    const anonymous = await api(ctx.app, "GET", "/api/requests");
    expect(anonymous.status).toBe(401);
    const anonymousDashboard = await api(ctx.app, "GET", "/api/dashboard");
    expect(anonymousDashboard.status).toBe(401);
  });

  it("signale les erreurs de validation sans fuite d’information", async () => {
    const alice = await signupVerified(ctx, {
      name: "Alice Admin",
      email: "alice@espace-a.test",
      organizationName: "Espace A",
    });
    const badProcess = await api(ctx.app, "POST", "/api/processes", {
      token: alice.token,
      body: { name: "Test", prefix: "pas-valide" },
    });
    expect(badProcess.status).toBe(422);
    const duplicatePrefix = await api(ctx.app, "POST", "/api/processes", {
      token: alice.token,
      body: { name: "Achat un", prefix: "ACH" },
    });
    expect(duplicatePrefix.status).toBe(201);
    const duplicatePrefix2 = await api(ctx.app, "POST", "/api/processes", {
      token: alice.token,
      body: { name: "Achat deux", prefix: "ACH" },
    });
    expect(duplicatePrefix2.status).toBe(409);
    expect(duplicatePrefix2.data.error.code).toBe("PREFIX_TAKEN");

    const role = await api<{ id: string }>(ctx.app, "POST", "/api/team/roles", {
      token: alice.token,
      body: { name: "Direction", description: "Valide les demandes" },
    });
    expect(role.status).toBe(201);
    const processWithRole = await api<{ id: string }>(ctx.app, "POST", "/api/processes", {
      token: alice.token,
      body: { name: "Processus avec rôle", prefix: "ROL" },
    });
    expect(processWithRole.status).toBe(201);
    const workflow = {
      nodes: [
        { id: "start", type: "start" },
        {
          id: "approval",
          type: "approval",
          label: "Validation direction",
          assignee: { type: "role", roleId: role.data.id },
        },
        { id: "end", type: "end", outcome: "approved" },
      ],
      edges: [
        { id: "e1", from: "start", to: "approval" },
        { id: "e2", from: "approval", to: "end" },
      ],
    };
    const saved = await api(ctx.app, "PUT", `/api/processes/${processWithRole.data.id}/draft`, {
      token: alice.token,
      body: { formSchema: { fields: [] }, workflow },
    });
    expect(saved.status).toBe(200);
    const roleInUse = await api(ctx.app, "POST", `/api/team/roles/${role.data.id}/archive`, {
      token: alice.token,
    });
    expect(roleInUse.status).toBe(409);
    expect(roleInUse.data.error.code).toBe("ROLE_IN_USE");
    const archiveProcess = await api(
      ctx.app,
      "POST",
      `/api/processes/${processWithRole.data.id}/archive`,
      {
        token: alice.token,
      },
    );
    expect(archiveProcess.status).toBe(200);
    const roleArchived = await api(ctx.app, "POST", `/api/team/roles/${role.data.id}/archive`, {
      token: alice.token,
    });
    expect(roleArchived.status).toBe(200);
  });
});
