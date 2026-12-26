import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { expectNoHorizontalOverflow, openDemoAs, resetDemo } from "./helpers";

async function expectNoSeriousViolations(page: Page, label: string): Promise<void> {
  await page.waitForTimeout(250);
  const results = await new AxeBuilder({ page }).analyze();
  const serious = results.violations.filter(
    (violation) => violation.impact === "serious" || violation.impact === "critical",
  );
  expect(
    serious.map((violation) => ({
      id: violation.id,
      impact: violation.impact,
      help: violation.help,
      targets: violation.nodes.slice(0, 4).map((node) => node.target.join(" ")),
    })),
    `violations d’accessibilité sérieuses sur ${label}`,
  ).toEqual([]);
}

test.use({ reducedMotion: "reduce" });

test.describe("Accessibilité et mobile", () => {
  test("aucune violation axe sérieuse sur les écrans principaux", async ({ page, request }) => {
    await resetDemo(request);

    await page.goto("/");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await expectNoSeriousViolations(page, "accueil");

    await page.goto("/connexion");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await expectNoSeriousViolations(page, "connexion");

    await openDemoAs(page, "Aina");
    await expect(page.getByTestId("kpi-submitted")).toBeVisible();
    await expectNoSeriousViolations(page, "tableau de bord");

    await page.goto("/demo/demandes");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Demandes");
    await expect(
      page.getByRole("link", { name: /Imprimante multifonction couleur/ }).first(),
    ).toBeVisible();
    await expectNoSeriousViolations(page, "liste des demandes");

    await page
      .getByRole("link", { name: /Imprimante multifonction couleur/ })
      .first()
      .click();
    await expect(page.getByRole("heading", { name: "Votre décision" })).toBeVisible();
    await expectNoSeriousViolations(page, "détail d’une demande");

    await page.goto("/demo/processus");
    await page.getByRole("link", { name: "Note de frais", exact: true }).click();
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Note de frais");
    await expectNoSeriousViolations(page, "constructeur — formulaire");

    await page.getByRole("tab", { name: /Circuit/ }).click();
    await expect(
      page.getByText("Lecture seule : seuls les administrateurs peuvent modifier le circuit."),
    ).toBeVisible();
    await expectNoSeriousViolations(page, "constructeur — circuit");
  });

  test("pas de débordement horizontal à 320 px et 390 px", async ({ browser, request }) => {
    await resetDemo(request);
    for (const width of [320, 390]) {
      const context = await browser.newContext({ viewport: { width, height: 780 } });
      const page = await context.newPage();
      await page.goto("/");
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
      await expectNoHorizontalOverflow(page);
      await page.screenshot({ path: `/tmp/opencode/overflow-landing-${width}.png` });

      await page.goto("/demo");
      await expect(page.getByRole("heading", { level: 1 })).toContainText(
        /Bonjour|Bonsoir|Bonne nuit|Bon après-midi/,
      );
      await expectNoHorizontalOverflow(page);
      await page.screenshot({ path: `/tmp/opencode/overflow-demo-${width}.png` });

      await page.goto("/demo/demandes");
      await expect(page.getByRole("link", { name: /Chaises de salle de réunion/ })).toBeVisible();
      await expectNoHorizontalOverflow(page);
      await page.screenshot({ path: `/tmp/opencode/overflow-requests-${width}.png` });

      await page.getByRole("link", { name: /Chaises de salle de réunion/ }).click();
      await expect(page.getByRole("heading", { level: 1 })).toHaveText(
        "Chaises de salle de réunion",
      );
      await expectNoHorizontalOverflow(page);
      await page.screenshot({ path: `/tmp/opencode/overflow-detail-${width}.png` });

      await page.goto("/demo/demandes/nouvelle");
      await expect(page.getByRole("heading", { level: 1, name: "Nouvelle demande" })).toBeVisible();
      await expect(page.getByRole("link", { name: /Note de frais/ })).toBeVisible();
      await expectNoHorizontalOverflow(page);

      await page.locator('a[href*="/demandes/nouvelle/"]').first().click();
      await expect(page.getByRole("heading", { level: 1 })).toHaveText("Nouvelle demande");
      await expectNoHorizontalOverflow(page);
      await page.screenshot({ path: `/tmp/opencode/overflow-form-${width}.png` });

      await page.goto("/demo/equipe");
      await expect(page.getByRole("heading", { level: 1 })).toHaveText("Équipe");
      await expectNoHorizontalOverflow(page);

      await context.close();
    }
  });

  test("le menu mobile permet de naviguer et se referme", async ({ browser, request }) => {
    await resetDemo(request);
    const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
    const page = await context.newPage();
    await page.goto("/demo");
    await expect(page.getByRole("heading", { level: 1 })).toContainText("Aina");
    await page.getByRole("button", { name: "Ouvrir le menu" }).click();
    const drawer = page.getByRole("dialog", { name: "Navigation FlowDesk" });
    await expect(drawer).toBeVisible();
    await expect(drawer.getByRole("link", { name: /Processus/ })).toBeVisible();
    await drawer.getByRole("link", { name: /Demandes/ }).click();
    await expect(page).toHaveURL(/\/demo\/demandes$/);
    await expect(drawer).toBeHidden();
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Demandes");
    await context.close();
  });
});
