import { describe, expect, it } from "vitest";
import { validateAnswers, getDefaultAnswers, formatAnswer } from "./validate";
import type { FormSchema } from "../schemas";

const form: FormSchema = {
  fields: [
    {
      id: "title",
      type: "short_text",
      label: "Intitulé",
      required: true,
      validation: { minLength: 3, maxLength: 50 },
    },
    {
      id: "amount",
      type: "amount",
      label: "Montant",
      required: true,
      validation: { min: 100, max: 1000000 },
    },
    { id: "date", type: "date", label: "Date", required: false },
    {
      id: "category",
      type: "select",
      label: "Catégorie",
      required: true,
      options: ["A", "B"],
      defaultValue: "A",
    },
    { id: "accept", type: "checkbox", label: "J’accepte", required: true },
    { id: "days", type: "number", label: "Jours", required: false, unit: "jours" },
    { id: "receipt", type: "file", label: "Justificatif", required: true },
  ],
};

describe("validation des réponses", () => {
  it("refuse une soumission incomplète avec des messages par champ", () => {
    const result = validateAnswers(
      form,
      { title: "ab", amount: -5, category: "Z", date: "2026-02-30" },
      { mode: "submit", fileFieldIds: [] },
    );
    expect(result.ok).toBe(false);
    expect(Object.keys(result.errors).sort()).toEqual([
      "accept",
      "amount",
      "category",
      "date",
      "receipt",
      "title",
    ]);
  });

  it("accepte une soumission valide et nettoie les valeurs", () => {
    const result = validateAnswers(
      form,
      {
        title: "  Achat écran  ",
        amount: 250000,
        date: "2026-03-15",
        category: "B",
        accept: true,
        receipt: "ignoré",
        inconnu: "x",
      },
      { mode: "submit", fileFieldIds: ["receipt"] },
    );
    expect(result.ok).toBe(true);
    expect(result.errors).toEqual({});
    expect(result.data).toEqual({
      title: "Achat écran",
      amount: 250000,
      date: "2026-03-15",
      category: "B",
      accept: true,
    });
  });

  it("laisse passer un brouillon incomplet mais contrôle les valeurs fournies", () => {
    const draft = validateAnswers(form, { amount: -10 }, { mode: "draft" });
    expect(draft.ok).toBe(false);
    expect(Object.keys(draft.errors)).toEqual(["amount"]);
    const empty = validateAnswers(form, {}, { mode: "draft" });
    expect(empty.ok).toBe(true);
    expect(empty.data).toEqual({});
  });

  it("applique les valeurs par défaut et formate les réponses", () => {
    expect(getDefaultAnswers(form)).toEqual({ category: "A" });
    const amountField = form.fields[1]!;
    expect(formatAnswer(amountField, 1250000)).toContain("1");
    expect(formatAnswer(amountField, 1250000)).toContain("Ar");
    expect(formatAnswer(form.fields[2]!, "2026-03-15")).toBe("15 mars 2026");
    expect(formatAnswer(form.fields[4]!, false)).toBe("Non");
  });
});
