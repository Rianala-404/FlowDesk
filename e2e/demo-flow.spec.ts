import { expect, test } from "@playwright/test";
import { openDemoAs, resetDemo, switchPersona } from "./helpers";

test.describe("Démonstration FlowDesk", () => {
  test("parcours vitrine : soumission, validations parallèles, approbation et notifications", async ({
    page,
    request,
  }) => {
    await resetDemo(request);
    await openDemoAs(page, "Hery");
    await expect(page.getByRole("heading", { level: 1 })).toContainText("Hery");

    await page.getByRole("link", { name: "Nouvelle demande" }).first().click();
    await expect(page).toHaveURL(/\/demo\/demandes\/nouvelle$/);
    await expect(page.getByRole("heading", { level: 1, name: "Nouvelle demande" })).toBeVisible();
    await page.locator('a[href*="/demandes/nouvelle/"]', { hasText: "Note de frais" }).click();
    await expect(page).toHaveURL(/\/demo\/demandes\/nouvelle\/[0-9a-f-]{36}$/);
    await expect(page.getByRole("heading", { level: 1, name: "Nouvelle demande" })).toBeVisible();

    await page.getByLabel(/Objet de la dépense/).fill("Séminaire commercial");
    await page.getByLabel(/Montant total/).fill("720000");
    await page.getByLabel(/Date de la dépense/).fill("2026-12-20");
    await page.getByLabel(/Catégorie/).selectOption("Hébergement");
    await page.locator("#field-justificatif").setInputFiles({
      name: "facture-seminaire.pdf",
      mimeType: "application/pdf",
      buffer: Buffer.from("%PDF-1.4\n1 0 obj <<>> endobj\ntrailer <<>>\n%%EOF\n"),
    });
    await page.getByRole("button", { name: "Soumettre la demande" }).click();

    await expect(page).toHaveURL(/\/demo\/demandes\/[0-9a-f-]{36}$/);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Séminaire commercial");
    await expect(page.getByText("En attente", { exact: true }).first()).toBeVisible();
    await expect(page.getByText("Validation du responsable").first()).toBeVisible();

    // Rado (responsable du demandeur) approuve.
    await switchPersona(page, "Rado");
    await expect(page.getByRole("heading", { name: "Votre décision" })).toBeVisible();
    await page.locator("#decision-comment").fill("Budget validé pour le séminaire.");
    await page.getByRole("button", { name: "Approuver", exact: true }).click();
    const approveDialog = page.getByRole("dialog");
    await expect(
      approveDialog.getByRole("heading", { name: "Approuver cette étape ?" }),
    ).toBeVisible();
    await approveDialog.getByRole("button", { name: "Approuver", exact: true }).click();
    await expect(page.getByRole("heading", { name: "Votre décision" })).toBeHidden();
    await expect(page.getByRole("heading", { name: "Validations en attente" })).toBeVisible();
    await expect(page.getByTestId("pending-list").locator("li")).toHaveCount(2);
    await expect(page.getByTestId("pending-list")).toContainText("Validation comptabilité");
    await expect(page.getByTestId("pending-list")).toContainText("Validation direction");

    // Fanja (comptabilité) approuve : la direction reste en attente.
    await switchPersona(page, "Fanja");
    await expect(page.getByRole("heading", { name: "Votre décision" })).toBeVisible();
    await expect(page.getByText("Validation comptabilité").first()).toBeVisible();
    await page.locator("#decision-comment").fill("Facture conforme.");
    await page.getByRole("button", { name: "Approuver", exact: true }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Approuver", exact: true }).click();
    await expect(page.getByRole("heading", { name: "Votre décision" })).toBeHidden();
    await expect(page.getByRole("heading", { name: "Validations en attente" })).toBeVisible();
    await expect(page.getByTestId("pending-list").locator("li")).toHaveCount(1);
    await expect(page.getByTestId("pending-list")).toContainText("Validation direction");
    await expect(page.getByTestId("pending-list")).not.toContainText("Validation comptabilité");

    // Aina (direction) approuve : la demande est approuvée.
    await switchPersona(page, "Aina");
    await expect(page.getByRole("heading", { name: "Votre décision" })).toBeVisible();
    await page.getByRole("button", { name: "Approuver", exact: true }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Approuver", exact: true }).click();
    await expect(
      page.getByRole("heading", { level: 2, name: "Demande approuvée", exact: true }),
    ).toBeVisible();
    await expect(page.getByRole("heading", { name: "Votre décision" })).toBeHidden();
    await expect(page.getByText("Validations parallèles terminées").first()).toBeVisible();

    // Le tableau de bord reflète la nouvelle demande.
    await page.getByRole("link", { name: "Vue d’ensemble" }).first().click();
    await expect(page).toHaveURL(/\/demo$/);
    await expect(page.getByTestId("kpi-submitted")).toHaveText("22");

    // Le demandeur reçoit la notification et retrouve sa demande.
    await switchPersona(page, "Hery");
    await page.getByRole("button", { name: /Notifications/ }).click();
    await page
      .getByRole("button", { name: /Séminaire commercial/ })
      .first()
      .click();
    await expect(page).toHaveURL(/\/demo\/demandes\/[0-9a-f-]{36}$/);
    await expect(
      page.getByRole("heading", { level: 2, name: "Demande approuvée", exact: true }),
    ).toBeVisible();
    await expect(page.getByText("Facture conforme.").first()).toBeVisible();
  });

  test("un refus exige un motif et clôture la demande", async ({ page, request }) => {
    await resetDemo(request);
    await openDemoAs(page, "Aina");
    await page
      .getByRole("link", { name: /Imprimante multifonction couleur/ })
      .first()
      .click();
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(
      "Imprimante multifonction couleur",
    );

    await page.getByRole("button", { name: "Refuser", exact: true }).click();
    await expect(
      page.getByText("Le motif est obligatoire pour refuser une demande."),
    ).toBeVisible();
    await expect(page.getByRole("dialog")).toHaveCount(0);

    await page.locator("#decision-comment").fill("Budget matériel gelé ce trimestre.");
    await page.getByRole("button", { name: "Refuser", exact: true }).click();
    const dialog = page.getByRole("dialog");
    await expect(dialog.getByRole("heading", { name: "Refuser cette demande ?" })).toBeVisible();
    await expect(dialog.getByText("Budget matériel gelé ce trimestre.")).toBeVisible();
    await dialog.getByRole("button", { name: "Refuser la demande" }).click();

    await expect(
      page.getByRole("heading", { level: 2, name: "Demande refusée", exact: true }),
    ).toBeVisible();
    await expect(page.getByText("Budget matériel gelé ce trimestre.").first()).toBeVisible();
    await expect(page.getByRole("heading", { name: "Votre décision" })).toBeHidden();
    await expect(page.getByText("Refusée", { exact: true }).first()).toBeVisible();
  });

  test("un brouillon reste privé, se modifie puis se supprime", async ({ page, request }) => {
    await resetDemo(request);
    await openDemoAs(page, "Hery");
    await page.getByRole("link", { name: "Demandes" }).first().click();
    await expect(page).toHaveURL(/\/demo\/demandes$/);
    await page
      .getByRole("link", { name: /Onduleur pour le serveur/ })
      .first()
      .click();

    await expect(page.getByText("Brouillon privé")).toBeVisible();
    await page.getByRole("link", { name: "Modifier le brouillon" }).first().click();
    await expect(page).toHaveURL(/\/modifier$/);

    await page.getByLabel(/Intitulé de l’achat/).fill("Onduleur pour le serveur principal");
    await page.getByLabel(/Montant estimé/).fill("385000");
    await page.getByRole("button", { name: "Enregistrer le brouillon" }).click();
    await expect(page.getByText("Brouillon enregistré").first()).toBeVisible();

    await page.getByRole("link", { name: "Retour à la demande" }).click();
    await expect(page.getByRole("heading", { level: 1 })).toContainText(
      "Onduleur pour le serveur principal",
    );
    await expect(page.getByText("385 000 Ar").first()).toBeVisible();

    await page.getByRole("button", { name: "Supprimer", exact: true }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Supprimer le brouillon" }).click();
    await expect(page).toHaveURL(/\/demo\/demandes$/);
    await expect(page.getByText("Onduleur pour le serveur principal")).toHaveCount(0);
  });
});
