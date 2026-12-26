import { expect, test } from "@playwright/test";
import { resetDemo } from "./helpers";

test.describe("Constructeur de processus", () => {
  test("crée un processus, compose formulaire et circuit, simule puis publie", async ({
    page,
    request,
  }) => {
    await resetDemo(request);
    await page.goto("/demo/processus");
    await page.getByRole("button", { name: "Nouveau processus" }).first().click();

    const createDialog = page.getByRole("dialog");
    await createDialog.getByLabel(/Nom du processus/).fill("Demande de matériel");
    await createDialog
      .getByLabel(/Description/)
      .fill(
        "Toute demande de matériel passe par le responsable puis la direction au-delà de 500 000 Ar.",
      );
    await expect(createDialog.locator("#process-prefix")).toHaveValue("DEMA");
    await createDialog.getByRole("button", { name: "Créer le processus" }).click();

    await expect(page).toHaveURL(/\/demo\/processus\/[0-9a-f-]{36}$/);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Demande de matériel");
    await expect(page.getByText("Brouillon v1").first()).toBeVisible();

    // Formulaire : deux champs obligatoires.
    await page.getByRole("button", { name: "Ajouter un champ" }).first().click();
    await page
      .getByRole("dialog")
      .getByRole("button", { name: /Texte court/ })
      .click();
    await page.locator("#builder-field-label").fill("Objet du matériel");
    await page.locator("#builder-field-required").click();
    await expect(page.getByRole("switch", { name: "Champ obligatoire" })).toBeChecked();

    await page.getByRole("button", { name: "Ajouter", exact: true }).click();
    await page
      .getByRole("dialog")
      .getByRole("button", { name: /Montant/ })
      .click();
    await page.locator("#builder-field-label").fill("Montant estimé");
    await page.locator("#builder-field-required").click();

    // Circuit : validation du responsable, condition sur le montant, validation direction.
    await page.getByRole("tab", { name: /Circuit/ }).click();
    await page.getByRole("button", { name: "Condition", exact: true }).click();
    await page
      .getByLabel("Champ de la règle 1")
      .selectOption({ label: "Montant estimé · Montant" });
    await page.getByLabel("Valeur de la règle 1").fill("500000");

    await page.getByRole("button", { name: "Validation", exact: true }).click();
    await page.locator("#builder-node-label").fill("Validation direction");
    await page.getByRole("radio", { name: "Rôle" }).click();
    await page.getByLabel("Rôle attributaire").selectOption({ label: "Direction (1 membre)" });
    await page
      .getByLabel("Étape suivante")
      .selectOption({ label: "Demande approuvée · Fin approuvée" });

    await page
      .locator("#builder-node-select")
      .selectOption({ label: "Validation du responsable · Validation" });
    await page.getByLabel("Étape suivante").selectOption({ label: "Condition · Condition" });

    await page.locator("#builder-node-select").selectOption({ label: "Condition · Condition" });
    await page
      .getByLabel("Si la condition est remplie (Oui) →")
      .selectOption({ label: "Validation direction · Validation" });
    await page
      .getByLabel("Sinon (Non) →")
      .selectOption({ label: "Demande approuvée · Fin approuvée" });

    await expect(page.getByText("Circuit cohérent")).toBeVisible();
    await expect(page.getByText("erreur bloquante")).toHaveCount(0);
    await expect(page.getByText("Modifications non enregistrées")).toBeVisible();

    // Simulation avec un montant au-dessus du seuil.
    await page.getByRole("button", { name: "Simuler le circuit" }).click();
    const simulation = page.getByRole("dialog");
    await expect(simulation.getByRole("heading", { name: "Simuler le circuit" })).toBeVisible();
    await simulation.getByLabel(/Montant estimé/).fill("650000");
    await simulation.getByRole("button", { name: "Lancer la simulation" }).click();
    await expect(simulation.getByText("Parcours approuvé")).toBeVisible();
    await expect(simulation.getByText("Rôle · Direction · supposée approuvée")).toBeVisible();
    await expect(simulation.getByText("Condition remplie")).toBeVisible();
    await simulation.getByRole("button", { name: "Fermer", exact: true }).last().click();
    await expect(page.getByRole("dialog")).toHaveCount(0);

    // Enregistrement puis publication.
    await page.getByRole("button", { name: "Enregistrer", exact: true }).click();
    await expect(page.getByText("Brouillon enregistré").first()).toBeVisible();
    await expect(page.getByText("Modifications non enregistrées")).toHaveCount(0);

    await page.getByRole("button", { name: "Publier", exact: true }).click();
    const publishDialog = page.getByRole("dialog");
    await expect(
      publishDialog.getByRole("heading", { name: "Publier la version 1" }),
    ).toBeVisible();
    await expect(publishDialog.getByText("Le circuit est cohérent")).toBeVisible();
    await publishDialog.getByRole("button", { name: "Publier la version 1" }).click();

    await expect(page.getByText("Version 1 publiée — lecture seule")).toBeVisible();
    await expect(page.getByRole("button", { name: "Créer une nouvelle version" })).toBeVisible();
    await expect(page.getByText("Modifications non enregistrées")).toHaveCount(0);

    await page.getByRole("tab", { name: /Versions/ }).click();
    await expect(page.getByText("Version active")).toBeVisible();
    await expect(page.getByText("Publiée le", { exact: false })).toBeVisible();
    await expect(page.getByText("0 demande rattachée")).toBeVisible();
  });
});
