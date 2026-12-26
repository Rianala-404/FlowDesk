import { expect, test } from "@playwright/test";
import { firstUrlInText, latestEmail } from "./helpers";

test.describe("Comptes, espaces et invitations", () => {
  test("inscription, vérification, rôle, invitation et reconnexion", async ({
    page,
    browser,
    request,
  }) => {
    const stamp = Date.now();
    const adminEmail = `admin.${stamp}@example.test`;
    const inviteeEmail = `invitee.${stamp}@example.test`;

    await page.goto("/inscription");
    await page.getByLabel(/Votre nom/).fill("Rianala Test");
    await page.getByLabel(/Entreprise/).fill("Studio Test");
    await page.getByLabel(/Adresse e-mail professionnelle/).fill(adminEmail);
    await page.getByLabel(/^Mot de passe/).fill("court");
    await page.getByLabel(/Confirmation/).fill("court");
    await page.getByRole("button", { name: "Créer mon espace" }).click();
    await expect(
      page.getByText("Le mot de passe doit contenir au moins 8 caractères."),
    ).toBeVisible();

    await page.getByLabel(/^Mot de passe/).fill("MotDePasse123");
    await page.getByLabel(/Confirmation/).fill("MotDePasse123");
    await page.getByRole("button", { name: "Créer mon espace" }).click();
    await expect(page.getByRole("heading", { name: "Vérifiez votre boîte e-mail" })).toBeVisible();

    const verifyMail = await latestEmail(request, adminEmail);
    expect(verifyMail.subject).toContain("Confirmez votre adresse");
    await page.goto(firstUrlInText(verifyMail.text));
    await expect(page).toHaveURL(/\/app$/);
    await expect(page.getByRole("heading", { level: 1 })).toContainText("Rianala");
    await expect(page.getByTestId("kpi-submitted")).toHaveText("0");
    await expect(
      page.getByText("Les statistiques apparaîtront dès la première demande soumise."),
    ).toBeVisible();

    // Rôle puis invitation.
    await page.getByRole("link", { name: "Équipe" }).first().click();
    await page.getByRole("button", { name: "Nouveau rôle" }).click();
    const roleDialog = page.getByRole("dialog");
    await roleDialog.getByLabel(/Nom du rôle/).fill("Comptabilité");
    await roleDialog
      .getByLabel(/Description/)
      .fill("Contrôle les justificatifs et remboursements.");
    await roleDialog.getByRole("button", { name: "Créer le rôle" }).click();
    await expect(page.getByText("Rôle créé").first()).toBeVisible();

    await page.getByRole("button", { name: "Inviter un collaborateur" }).click();
    const inviteDialog = page.getByRole("dialog");
    await inviteDialog.getByLabel(/Nom complet/).fill("Fanja Invitée");
    await inviteDialog.getByLabel(/Adresse e-mail/).fill(inviteeEmail);
    await inviteDialog.getByText("Comptabilité", { exact: true }).click();
    await inviteDialog.getByRole("button", { name: "Envoyer l’invitation" }).click();
    await expect(page.getByText("Invitation envoyée").first()).toBeVisible();
    await expect(page.getByRole("tab", { name: /Invitations/ })).toBeVisible();

    const inviteMail = await latestEmail(request, inviteeEmail);
    expect(inviteMail.subject).toContain("vous invite à rejoindre Studio Test");

    // La personne invitée accepte dans un autre navigateur.
    const inviteeContext = await browser.newContext();
    const inviteePage = await inviteeContext.newPage();
    await inviteePage.goto(firstUrlInText(inviteMail.text));
    await expect(inviteePage.getByRole("heading", { name: "Rejoignez Studio Test" })).toBeVisible();
    await inviteePage.getByRole("heading", { name: "Rejoignez Studio Test" }).waitFor();
    await inviteePage.getByLabel(/^Mot de passe/).fill("FanjaPass123");
    await inviteePage.getByLabel(/Confirmation/).fill("FanjaPass123");
    await inviteePage.getByRole("button", { name: "Rejoindre l’espace" }).click();
    await expect(inviteePage).toHaveURL(/\/app$/);
    await expect(inviteePage.getByRole("heading", { level: 1 })).toContainText("Fanja");
    await expect(inviteePage.getByText("Aucun processus publié pour le moment.")).toBeVisible();
    await expect(inviteePage.getByRole("link", { name: "Processus" })).toHaveCount(0);
    await expect(inviteePage.getByRole("link", { name: "Équipe" })).toBeVisible();

    // L’administrateur retrouve le membre et son rôle.
    await page.reload();
    await expect(page.getByText("Fanja Invitée")).toBeVisible();
    await page.getByRole("tab", { name: /Rôles/ }).click();
    await expect(page.getByText("1 membre actif")).toBeVisible();
    await expect(page.getByText("Contrôle les justificatifs et remboursements.")).toBeVisible();

    // Déconnexion puis reconnexion : retour sur la page demandée.
    await page.goto("/app/compte");
    await expect(page.getByRole("heading", { name: "Mon compte" })).toBeVisible();
    await page.getByRole("button", { name: "Se déconnecter", exact: true }).first().click();
    await expect(page).toHaveURL(/\/connexion$/);
    await page.getByLabel(/Adresse e-mail/).fill(adminEmail);
    await page.getByLabel(/Mot de passe/).fill("MotDePasse123");
    await page.getByRole("button", { name: "Se connecter" }).click();
    await expect(page).toHaveURL(/\/app\/compte$/);
    await expect(page.getByRole("heading", { name: "Mon compte" })).toBeVisible();

    await inviteeContext.close();
  });

  test("mot de passe oublié puis réinitialisation par e-mail", async ({ page, request }) => {
    const email = `reset.${Date.now()}@example.test`;
    const signup = await request.post("/api/auth/signup", {
      data: {
        name: "Reset User",
        email,
        password: "MotDePasse123",
        organizationName: "Reset SARL",
      },
    });
    expect(signup.status()).toBe(201);
    const verifyMail = await latestEmail(request, email);
    const verifyToken = new URL(firstUrlInText(verifyMail.text)).searchParams.get("token");
    const verify = await request.post("/api/auth/verify-email", { data: { token: verifyToken } });
    expect(verify.ok()).toBeTruthy();

    await page.goto("/mot-de-passe-oublie");
    await page.getByLabel(/Adresse e-mail/).fill(email);
    await page.getByRole("button", { name: "Recevoir le lien de réinitialisation" }).click();
    await expect(page.getByText("Demande envoyée")).toBeVisible();

    const resetMail = await latestEmail(request, email);
    expect(resetMail.subject).toContain("Réinitialiser votre mot de passe");
    await page.goto(firstUrlInText(resetMail.text));
    await expect(
      page.getByRole("heading", { name: "Choisissez un nouveau mot de passe" }),
    ).toBeVisible();
    await page.getByLabel(/^Nouveau mot de passe/).fill("NouveauPass456");
    await page.getByLabel(/Confirmation/).fill("NouveauPass456");
    await page.getByRole("button", { name: "Enregistrer le nouveau mot de passe" }).click();
    await expect(page.getByRole("heading", { name: "Mot de passe mis à jour" })).toBeVisible();

    await page.getByRole("link", { name: "Se connecter" }).click();
    await page.getByLabel(/Adresse e-mail/).fill(email);
    await page.getByLabel(/Mot de passe/).fill("NouveauPass456");
    await page.getByRole("button", { name: "Se connecter" }).click();
    await expect(page).toHaveURL(/\/app$/);
    await expect(page.getByRole("heading", { level: 1 })).toContainText("Reset");
  });
});
