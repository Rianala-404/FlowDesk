import { afterAll, beforeEach, describe, expect, it } from "vitest";
import {
  api,
  createTestContext,
  extractTokenFromLatestEmail,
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

const baseSignup = {
  name: "Aina Admin",
  email: "aina@example.test",
  password: "MotDePasse123",
  organizationName: "Atelier Test",
};

describe("authentification", () => {
  it("inscrit, vérifie l’e-mail, connecte et refuse les doublons", async () => {
    const signup = await api(ctx.app, "POST", "/api/auth/signup", { body: baseSignup });
    expect(signup.status).toBe(201);

    const early = await api(ctx.app, "POST", "/api/auth/login", {
      body: { email: baseSignup.email, password: baseSignup.password },
    });
    expect(early.status).toBe(403);
    expect(early.data.error.code).toBe("EMAIL_NOT_VERIFIED");

    const token = await extractTokenFromLatestEmail(ctx.sql, baseSignup.email);
    const verify = await api(ctx.app, "POST", "/api/auth/verify-email", { body: { token } });
    expect(verify.status).toBe(200);
    expect(verify.data.token).toBeTruthy();
    expect(verify.data.membership.organizationName).toBe("Atelier Test");
    expect(verify.data.membership.isAdmin).toBe(true);
    expect(verify.data.user.email).toBe(baseSignup.email);

    const reused = await api(ctx.app, "POST", "/api/auth/verify-email", { body: { token } });
    expect(reused.status).toBe(400);

    const duplicate = await api(ctx.app, "POST", "/api/auth/signup", {
      body: { ...baseSignup, email: "AINA@example.test" },
    });
    expect(duplicate.status).toBe(409);
    expect(duplicate.data.error.code).toBe("EMAIL_TAKEN");

    const badLogin = await api(ctx.app, "POST", "/api/auth/login", {
      body: { email: baseSignup.email, password: "MauvaisMotDePasse1" },
    });
    expect(badLogin.status).toBe(401);

    const login = await api(ctx.app, "POST", "/api/auth/login", {
      body: { email: "AINA@example.test", password: baseSignup.password },
    });
    expect(login.status).toBe(200);
    const me = await api(ctx.app, "GET", "/api/auth/me", { token: login.data.token });
    expect(me.status).toBe(200);
    expect(me.data.user.email).toBe(baseSignup.email);

    const logout = await api(ctx.app, "POST", "/api/auth/logout", { token: login.data.token });
    expect(logout.status).toBe(204);
    const afterLogout = await api(ctx.app, "GET", "/api/auth/me", { token: login.data.token });
    expect(afterLogout.status).toBe(401);
  });

  it("refuse les mots de passe trop faibles", async () => {
    const weak = await api(ctx.app, "POST", "/api/auth/signup", {
      body: { ...baseSignup, password: "court" },
    });
    expect(weak.status).toBe(422);
    expect(weak.data.error.fields.password).toBeTruthy();
  });

  it("invite un collaborateur avec un rôle, puis limite ses droits", async () => {
    const admin = await signupVerified(ctx, baseSignup);
    const role = await api(ctx.app, "POST", "/api/team/roles", {
      token: admin.token,
      body: { name: "Acheteur", description: "Suit les demandes d’achat" },
    });
    expect(role.status).toBe(201);

    const invite = await api(ctx.app, "POST", "/api/team/invitations", {
      token: admin.token,
      body: {
        email: "invite@example.test",
        name: "Invité Test",
        roleIds: [role.data.id],
        isAdmin: false,
      },
    });
    expect(invite.status).toBe(201);
    expect(invite.data.roleIds).toEqual([role.data.id]);

    const inviteToken = await extractTokenFromLatestEmail(ctx.sql, "invite@example.test");
    const preview = await api(ctx.app, "GET", `/api/invitations/${inviteToken}`);
    expect(preview.status).toBe(200);
    expect(preview.data.organizationName).toBe("Atelier Test");
    expect(preview.data.email).toBe("invite@example.test");
    expect(preview.data.accepted).toBe(false);

    const accepted = await api(ctx.app, "POST", `/api/invitations/${inviteToken}/accept`, {
      body: { password: "Bienvenue123" },
    });
    expect(accepted.status).toBe(201);
    expect(accepted.data.membership.isAdmin).toBe(false);
    expect(accepted.data.membership.roleIds).toContain(role.data.id);
    expect(accepted.data.membership.roleNames).toContain("Acheteur");

    const reused = await api(ctx.app, "POST", `/api/invitations/${inviteToken}/accept`, {
      body: { password: "Bienvenue123" },
    });
    expect(reused.status).toBe(409);

    const forbidden = await api(ctx.app, "POST", "/api/team/roles", {
      token: accepted.data.token,
      body: { name: "Direction" },
    });
    expect(forbidden.status).toBe(403);

    const team = await api(ctx.app, "GET", "/api/team", { token: admin.token });
    expect(team.status).toBe(200);
    expect(team.data.members).toHaveLength(2);
    expect(team.data.invitations).toHaveLength(0);
    expect(
      team.data.roles.find((item: { id: string }) => item.id === role.data.id).memberCount,
    ).toBe(1);

    const duplicateUser = await api(ctx.app, "POST", "/api/team/invitations", {
      token: admin.token,
      body: { email: baseSignup.email, name: "Doublon", roleIds: [], isAdmin: false },
    });
    expect(duplicateUser.status).toBe(409);
    expect(duplicateUser.data.error.code).toBe("EMAIL_TAKEN");
  });

  it("réinitialise le mot de passe et révoque les sessions existantes", async () => {
    const admin = await signupVerified(ctx, baseSignup);
    const forgot = await api(ctx.app, "POST", "/api/auth/forgot-password", {
      body: { email: baseSignup.email },
    });
    expect(forgot.status).toBe(200);
    const resetToken = await extractTokenFromLatestEmail(ctx.sql, baseSignup.email);
    const reset = await api(ctx.app, "POST", "/api/auth/reset-password", {
      body: { token: resetToken, password: "NouveauSecret456" },
    });
    expect(reset.status).toBe(200);

    const oldSession = await api(ctx.app, "GET", "/api/auth/me", { token: admin.token });
    expect(oldSession.status).toBe(401);
    const oldPassword = await api(ctx.app, "POST", "/api/auth/login", {
      body: { email: baseSignup.email, password: baseSignup.password },
    });
    expect(oldPassword.status).toBe(401);
    const newPassword = await api(ctx.app, "POST", "/api/auth/login", {
      body: { email: baseSignup.email, password: "NouveauSecret456" },
    });
    expect(newPassword.status).toBe(200);
  });

  it("protège le dernier administrateur et permet de modifier son profil", async () => {
    const admin = await signupVerified(ctx, baseSignup);
    const profile = await api(ctx.app, "PATCH", "/api/auth/profile", {
      token: admin.token,
      body: { name: "Aina R." },
    });
    expect(profile.status).toBe(200);
    expect(profile.data.user.name).toBe("Aina R.");

    const selfDisable = await api(ctx.app, "PATCH", `/api/team/members/${admin.membership.id}`, {
      token: admin.token,
      body: { status: "disabled" },
    });
    expect(selfDisable.status).toBe(422);

    const selfDemote = await api(ctx.app, "PATCH", `/api/team/members/${admin.membership.id}`, {
      token: admin.token,
      body: { isAdmin: false },
    });
    expect(selfDemote.status).toBe(422);

    const wrongCurrent = await api(ctx.app, "POST", "/api/auth/change-password", {
      token: admin.token,
      body: { currentPassword: "FauxMotDePasse1", newPassword: "EncoreNouveau789" },
    });
    expect(wrongCurrent.status).toBe(422);

    const changed = await api(ctx.app, "POST", "/api/auth/change-password", {
      token: admin.token,
      body: { currentPassword: baseSignup.password, newPassword: "EncoreNouveau789" },
    });
    expect(changed.status).toBe(204);
    const login = await api(ctx.app, "POST", "/api/auth/login", {
      body: { email: baseSignup.email, password: "EncoreNouveau789" },
    });
    expect(login.status).toBe(200);
  });

  it("valide l’appartenance d’un responsable et refuse les boucles", async () => {
    const admin = await signupVerified(ctx, baseSignup);
    const invite = await api(ctx.app, "POST", "/api/team/invitations", {
      token: admin.token,
      body: { email: "second@example.test", name: "Second Admin", roleIds: [], isAdmin: true },
    });
    expect(invite.status).toBe(201);
    const inviteToken = await extractTokenFromLatestEmail(ctx.sql, "second@example.test");
    const accepted = await api(ctx.app, "POST", `/api/invitations/${inviteToken}/accept`, {
      body: { password: "Bienvenue123" },
    });
    const secondMembershipId = accepted.data.membership.id as string;

    // Le second admin peut être défini comme responsable du premier.
    const setManager = await api(ctx.app, "PATCH", `/api/team/members/${admin.membership.id}`, {
      token: admin.token,
      body: { managerId: secondMembershipId },
    });
    expect(setManager.status).toBe(200);
    expect(setManager.data.managerId).toBe(secondMembershipId);

    const cycle = await api(ctx.app, "PATCH", `/api/team/members/${secondMembershipId}`, {
      token: admin.token,
      body: { managerId: admin.membership.id },
    });
    expect(cycle.status).toBe(422);
  });
});
