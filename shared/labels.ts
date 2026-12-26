import type { AssigneeRule, ConditionOperator, FieldType, WorkflowNode } from "./schemas";

export const FIELD_TYPE_LABELS: Record<FieldType, string> = {
  short_text: "Texte court",
  long_text: "Texte long",
  number: "Nombre",
  amount: "Montant",
  date: "Date",
  select: "Liste déroulante",
  checkbox: "Case à cocher",
  file: "Pièce jointe",
};

export const OPERATORS_BY_FIELD_TYPE: Record<FieldType, ConditionOperator[]> = {
  short_text: ["eq", "neq", "contains"],
  long_text: ["eq", "neq", "contains"],
  number: ["gt", "gte", "lt", "lte", "eq", "neq"],
  amount: ["gt", "gte", "lt", "lte", "eq", "neq"],
  date: ["before", "after"],
  select: ["eq", "neq"],
  checkbox: ["is_true", "is_false"],
  file: [],
};

export const OPERATOR_LABELS: Record<ConditionOperator, string> = {
  gt: "est supérieur à",
  gte: "est supérieur ou égal à",
  lt: "est inférieur à",
  lte: "est inférieur ou égal à",
  eq: "est égal à",
  neq: "est différent de",
  contains: "contient",
  before: "est avant le",
  after: "est après le",
  is_true: "est coché",
  is_false: "n’est pas coché",
};

export const REQUEST_STATUS_LABELS = {
  draft: "Brouillon",
  pending: "En attente",
  in_progress: "En cours",
  approved: "Approuvée",
  refused: "Refusée",
} as const;

export const REQUEST_STATUS_DESCRIPTIONS = {
  draft: "Pas encore soumise",
  pending: "En attente de la première validation",
  in_progress: "Au moins une validation a été donnée",
  approved: "Toutes les validations requises sont obtenues",
  refused: "Une validation a été refusée",
} as const;

export const VERSION_STATUS_LABELS = {
  draft: "Brouillon",
  published: "Publiée",
  retired: "Remplacée",
} as const;

export const TASK_STATUS_LABELS = {
  pending: "À traiter",
  approved: "Approuvée",
  refused: "Refusée",
  cancelled: "Annulée",
} as const;

export function operatorNeedsValue(operator: ConditionOperator): boolean {
  return operator !== "is_true" && operator !== "is_false";
}

export function nodeTypeLabel(node: WorkflowNode): string {
  switch (node.type) {
    case "start":
      return "Départ";
    case "approval":
      return "Validation";
    case "condition":
      return "Condition";
    case "fork":
      return "Répartition parallèle";
    case "join":
      return "Regroupement";
    case "end":
      return node.outcome === "approved" ? "Fin approuvée" : "Fin refusée";
  }
}

export function nodeDisplayLabel(node: WorkflowNode): string {
  if (node.label && node.label.trim()) return node.label;
  switch (node.type) {
    case "start":
      return "Soumission";
    case "approval":
      return "Validation";
    case "condition":
      return "Condition";
    case "fork":
      return "Répartition parallèle";
    case "join":
      return "Regroupement";
    case "end":
      return node.outcome === "approved" ? "Demande approuvée" : "Demande refusée";
  }
}

export function describeAssignee(
  assignee: AssigneeRule,
  names?: { memberName?: string; roleName?: string },
): string {
  if (assignee.type === "requester_manager") return "Responsable du demandeur";
  if (assignee.type === "role") return `Rôle · ${names?.roleName ?? "Rôle"}`;
  return `Collaborateur · ${names?.memberName ?? "Collaborateur"}`;
}
