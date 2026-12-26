import { expect, type APIRequestContext, type Page } from "@playwright/test";

export const E2E_RESET_TOKEN = "e2e-reset-token";

export async function resetDemo(request: APIRequestContext): Promise<void> {
  const response = await request.post("/api/internal/demo-reset", {
    headers: { "x-demo-reset-token": E2E_RESET_TOKEN },
  });
  expect(response.ok(), "réinitialisation de la démo").toBeTruthy();
}

export interface DevEmail {
  to: string;
  subject: string;
  text: string;
  status: string;
}

export async function latestEmail(request: APIRequestContext, email: string): Promise<DevEmail> {
  const response = await request.get(`/api/dev/mail?to=${encodeURIComponent(email)}`);
  expect(response.ok()).toBeTruthy();
  const payload = (await response.json()) as { emails: DevEmail[] };
  expect(payload.emails.length, `e-mail attendu pour ${email}`).toBeGreaterThan(0);
  return payload.emails[0]!;
}

export function firstUrlInText(text: string): string {
  const match = /(https?:\/\/[^\s]+)/.exec(text);
  if (!match) throw new Error(`Aucune URL trouvée dans : ${text.slice(0, 120)}`);
  return match[1]!;
}

export async function switchPersona(
  page: Page,
  name: "Aina" | "Rado" | "Fanja" | "Hery",
): Promise<void> {
  const banner = page.getByRole("group", { name: "Changer de rôle dans la démonstration" });
  const button = banner.getByRole("button", { name: new RegExp(name) });
  await button.click();
  await expect(button).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("heading", { level: 1 })).not.toContainText("Préparation");
}

export async function openDemoAs(
  page: Page,
  name: "Aina" | "Rado" | "Fanja" | "Hery",
): Promise<void> {
  await page.goto("/demo");
  await expect(page.getByRole("heading", { level: 1 })).toContainText(
    /Bonjour|Bonsoir|Bonne nuit|Bon après-midi/,
  );
  const banner = page.getByRole("group", { name: "Changer de rôle dans la démonstration" });
  const button = banner.getByRole("button", { name: new RegExp(name) });
  if ((await button.getAttribute("aria-pressed")) !== "true") {
    await button.click();
    await expect(button).toHaveAttribute("aria-pressed", "true");
  }
  await expect(
    page.getByRole("group", { name: "Changer de rôle dans la démonstration" }),
  ).toBeVisible();
}

export async function expectNoHorizontalOverflow(page: Page): Promise<void> {
  const overflow = await page.evaluate(() => {
    const width = document.documentElement.clientWidth;
    return {
      scrollWidth: document.documentElement.scrollWidth,
      width,
    };
  });
  expect(
    overflow.scrollWidth,
    `débordement horizontal (${overflow.scrollWidth}px pour ${overflow.width}px)`,
  ).toBeLessThanOrEqual(overflow.width + 1);
}
