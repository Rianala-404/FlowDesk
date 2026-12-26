import { formatAmount, formatDateOnly } from "../format";
import type { FormAnswers, FormField, FormSchema, FormValue } from "../schemas";
import { isEmptyValue } from "../workflow/conditions";

export type AnswerErrors = Record<string, string>;

export interface ValidateAnswersOptions {
  mode: "draft" | "submit";
  fileFieldIds?: Iterable<string>;
}

export interface ValidateAnswersResult {
  ok: boolean;
  errors: AnswerErrors;
  data: FormAnswers;
}

export function isValidDateOnly(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split("-").map(Number);
  if (!year || !month || !day) return false;
  const date = new Date(Date.UTC(year, month - 1, day));
  return (
    date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day
  );
}

function validateField(
  field: FormField,
  value: FormValue | undefined,
  options: ValidateAnswersOptions,
  hasFile: boolean,
): { error?: string; clean?: FormValue } {
  const required = options.mode === "submit" && field.required;

  if (field.type === "file") {
    if (required && !hasFile) return { error: "Ajoutez au moins un fichier." };
    return {};
  }

  if (field.type === "checkbox") {
    if (value === undefined || value === null) {
      if (required) return { error: "Cette case doit être cochée." };
      return {};
    }
    if (typeof value !== "boolean") return { error: "Valeur invalide." };
    if (required && !value) return { error: "Cette case doit être cochée." };
    return { clean: value };
  }

  if (isEmptyValue(value)) {
    if (required) return { error: "Ce champ est obligatoire." };
    return {};
  }

  switch (field.type) {
    case "short_text":
    case "long_text": {
      if (typeof value !== "string") return { error: "Texte attendu." };
      const trimmed = value.trim();
      if (required && trimmed.length === 0) return { error: "Ce champ est obligatoire." };
      if (trimmed.length === 0) return {};
      const max = field.type === "short_text" ? 300 : 5000;
      if (trimmed.length > max) return { error: `Texte trop long (${max} caractères maximum).` };
      const minLength = field.validation?.minLength;
      const maxLength = field.validation?.maxLength;
      if (minLength !== undefined && trimmed.length < minLength) {
        return { error: `${minLength} caractères minimum.` };
      }
      if (maxLength !== undefined && trimmed.length > maxLength) {
        return { error: `${maxLength} caractères maximum.` };
      }
      return { clean: trimmed };
    }
    case "number":
    case "amount": {
      if (typeof value !== "number" || !Number.isFinite(value)) {
        return { error: "Nombre attendu." };
      }
      if (field.type === "amount" && value < 0)
        return { error: "Le montant ne peut pas être négatif." };
      const min = field.validation?.min;
      const max = field.validation?.max;
      if (min !== undefined && value < min) {
        return { error: `Valeur minimale : ${field.type === "amount" ? formatAmount(min) : min}.` };
      }
      if (max !== undefined && value > max) {
        return { error: `Valeur maximale : ${field.type === "amount" ? formatAmount(max) : max}.` };
      }
      return { clean: value };
    }
    case "date": {
      if (typeof value !== "string" || !isValidDateOnly(value)) return { error: "Date invalide." };
      const min = field.validation?.min;
      const max = field.validation?.max;
      if (min && value < min) return { error: `Date minimale : ${formatDateOnly(min)}.` };
      if (max && value > max) return { error: `Date maximale : ${formatDateOnly(max)}.` };
      return { clean: value };
    }
    case "select": {
      if (typeof value !== "string" || !field.options.includes(value)) {
        return { error: "Choisissez une option de la liste." };
      }
      return { clean: value };
    }
    default:
      return { error: "Type de champ inconnu." };
  }
}

export function validateAnswers(
  form: FormSchema,
  input: unknown,
  options: ValidateAnswersOptions,
): ValidateAnswersResult {
  const raw =
    input && typeof input === "object" && !Array.isArray(input)
      ? (input as Record<string, unknown>)
      : {};
  const fileFieldIds = new Set(options.fileFieldIds ?? []);
  const errors: AnswerErrors = {};
  const data: FormAnswers = {};

  for (const field of form.fields) {
    const rawValue = raw[field.id];
    const value = rawValue === undefined || rawValue === null ? undefined : (rawValue as FormValue);
    const result = validateField(field, value, options, fileFieldIds.has(field.id));
    if (result.error) errors[field.id] = result.error;
    if (result.clean !== undefined) {
      if (field.type === "checkbox") {
        if (result.clean === true) data[field.id] = true;
      } else if (!isEmptyValue(result.clean)) {
        data[field.id] = result.clean;
      }
    }
  }

  return { ok: Object.keys(errors).length === 0, errors, data };
}

export function getDefaultAnswers(form: FormSchema): FormAnswers {
  const answers: FormAnswers = {};
  for (const field of form.fields) {
    if (field.type === "checkbox") {
      if (field.defaultValue === true) answers[field.id] = true;
    } else if (
      "defaultValue" in field &&
      field.defaultValue !== undefined &&
      field.defaultValue !== ""
    ) {
      answers[field.id] = field.defaultValue as FormValue;
    }
  }
  return answers;
}

export function formatAnswer(field: FormField, value: FormValue | undefined): string {
  if (field.type === "file") return "";
  if (field.type === "checkbox") return value === true ? "Oui" : "Non";
  if (value === undefined || value === null || value === "") return "—";
  if (field.type === "amount" && typeof value === "number") return formatAmount(value);
  if (field.type === "date" && typeof value === "string") return formatDateOnly(value);
  if (field.type === "number" && typeof value === "number") {
    return field.unit ? `${value} ${field.unit}` : String(value);
  }
  return String(value);
}
