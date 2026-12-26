import { formatAmount, formatDateOnly } from "../format";
import { OPERATOR_LABELS } from "../labels";
import type {
  ConditionRule,
  FieldType,
  FormAnswers,
  FormField,
  FormSchema,
  WorkflowNode,
} from "../schemas";

type ConditionNode = Extract<WorkflowNode, { type: "condition" }>;

export function isEmptyValue(value: unknown): boolean {
  return value === undefined || value === null || value === "";
}

export function evaluateRule(
  rule: ConditionRule,
  field: FormField | undefined,
  value: unknown,
): boolean {
  if (!field) return false;
  if (field.type === "checkbox") {
    if (rule.operator === "is_true") return value === true;
    if (rule.operator === "is_false") return value !== true;
    return false;
  }
  if (isEmptyValue(value)) return false;

  switch (rule.operator) {
    case "gt":
    case "gte":
    case "lt":
    case "lte": {
      if (typeof value !== "number" || typeof rule.value !== "number") return false;
      if (rule.operator === "gt") return value > rule.value;
      if (rule.operator === "gte") return value >= rule.value;
      if (rule.operator === "lt") return value < rule.value;
      return value <= rule.value;
    }
    case "eq":
      return value === rule.value || String(value) === String(rule.value);
    case "neq":
      return value !== rule.value && String(value) !== String(rule.value);
    case "contains":
      return typeof value === "string" && typeof rule.value === "string"
        ? value.toLocaleLowerCase("fr").includes(rule.value.toLocaleLowerCase("fr"))
        : false;
    case "before":
      return typeof value === "string" && typeof rule.value === "string" && value < rule.value;
    case "after":
      return typeof value === "string" && typeof rule.value === "string" && value > rule.value;
    default:
      return false;
  }
}

export function formatConditionValue(field: FormField, value: unknown): string {
  if (field.type === "amount" && typeof value === "number") return formatAmount(value);
  if (field.type === "date" && typeof value === "string") return formatDateOnly(value);
  if (field.type === "number" && typeof value === "number") {
    return field.unit ? `${value} ${field.unit}` : String(value);
  }
  if (typeof value === "boolean") return value ? "oui" : "non";
  return value === undefined || value === null || value === "" ? "—" : String(value);
}

export function describeRule(rule: ConditionRule, field: FormField): string {
  if (rule.operator === "is_true") return `« ${field.label} » est coché`;
  if (rule.operator === "is_false") return `« ${field.label} » n’est pas coché`;
  const value = formatConditionValue(field, rule.value);
  return `« ${field.label} » ${OPERATOR_LABELS[rule.operator]} ${value}`;
}

export function evaluateCondition(
  node: ConditionNode,
  fieldsById: Map<string, FormField>,
  answers: FormAnswers,
): { matched: boolean; branch: "yes" | "no"; summary: string } {
  const details = node.rules.map((rule) => {
    const field = fieldsById.get(rule.fieldId);
    const answer = answers[rule.fieldId];
    const matched = evaluateRule(rule, field, answer);
    return {
      matched,
      text: field ? describeRule(rule, field) : "Champ introuvable",
      answerText: field ? formatConditionValue(field, answer) : "—",
      label: field?.label ?? "Champ",
    };
  });
  const matched = details.every((detail) => detail.matched);
  const branch = matched ? "yes" : "no";
  const rulesText = details.map((detail) => detail.text).join(" et ");
  const answersText = details.map((detail) => `${detail.label} : ${detail.answerText}`).join(" · ");
  const summary = matched
    ? `Condition remplie : ${rulesText} (${answersText})`
    : `Condition non remplie : ${rulesText} (${answersText})`;
  return { matched, branch, summary };
}

export function fieldsById(form: FormSchema): Map<string, FormField> {
  return new Map(form.fields.map((field) => [field.id, field]));
}

export function allowedOperators(type: FieldType): string[] {
  return {
    short_text: ["eq", "neq", "contains"],
    long_text: ["eq", "neq", "contains"],
    number: ["gt", "gte", "lt", "lte", "eq", "neq"],
    amount: ["gt", "gte", "lt", "lte", "eq", "neq"],
    date: ["before", "after"],
    select: ["eq", "neq"],
    checkbox: ["is_true", "is_false"],
    file: [],
  }[type];
}
