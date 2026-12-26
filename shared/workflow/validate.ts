import { isValidDateOnly } from "../form/validate";
import { OPERATORS_BY_FIELD_TYPE } from "../labels";
import type { FormSchema, WorkflowDefinition, WorkflowEdge, WorkflowNode } from "../schemas";
import { operatorNeedsValue } from "../labels";

export interface WorkflowIssue {
  level: "error" | "warning";
  code: string;
  message: string;
  nodeId?: string;
  edgeId?: string;
  fieldId?: string;
}

export function hasWorkflowErrors(issues: WorkflowIssue[]): boolean {
  return issues.some((issue) => issue.level === "error");
}

function validateConditionRules(
  node: Extract<WorkflowNode, { type: "condition" }>,
  form: FormSchema,
  issues: WorkflowIssue[],
): void {
  const fields = new Map(form.fields.map((field) => [field.id, field]));
  if (node.rules.length === 0) {
    issues.push({
      level: "error",
      code: "condition_empty",
      message: "Une condition doit contenir au moins une règle.",
      nodeId: node.id,
    });
    return;
  }
  for (const rule of node.rules) {
    const field = fields.get(rule.fieldId);
    if (!field) {
      issues.push({
        level: "error",
        code: "condition_field_missing",
        message: "Une règle de condition référence un champ supprimé.",
        nodeId: node.id,
        fieldId: rule.fieldId,
      });
      continue;
    }
    const allowed = OPERATORS_BY_FIELD_TYPE[field.type];
    if (!allowed.includes(rule.operator)) {
      issues.push({
        level: "error",
        code: "condition_operator_invalid",
        message:
          field.type === "file"
            ? `Le champ « ${field.label} » est une pièce jointe : il ne peut pas être utilisé dans une condition.`
            : `L’opérateur choisi n’est pas compatible avec le champ « ${field.label} ».`,
        nodeId: node.id,
        fieldId: field.id,
      });
      continue;
    }
    if (!operatorNeedsValue(rule.operator)) continue;
    if (rule.value === undefined || rule.value === null || rule.value === "") {
      issues.push({
        level: "error",
        code: "condition_value_missing",
        message: `La condition sur « ${field.label} » doit préciser une valeur de comparaison.`,
        nodeId: node.id,
        fieldId: field.id,
      });
      continue;
    }
    if (field.type === "number" || field.type === "amount") {
      if (typeof rule.value !== "number" || !Number.isFinite(rule.value)) {
        issues.push({
          level: "error",
          code: "condition_value_invalid",
          message: `La valeur de comparaison pour « ${field.label} » doit être un nombre.`,
          nodeId: node.id,
          fieldId: field.id,
        });
      }
    } else if (field.type === "date") {
      if (typeof rule.value !== "string" || !isValidDateOnly(rule.value)) {
        issues.push({
          level: "error",
          code: "condition_value_invalid",
          message: `La date de comparaison pour « ${field.label} » est invalide.`,
          nodeId: node.id,
          fieldId: field.id,
        });
      }
    } else if (field.type === "select") {
      if (typeof rule.value !== "string" || !field.options.includes(rule.value)) {
        issues.push({
          level: "error",
          code: "condition_value_invalid",
          message: `La valeur choisie pour « ${field.label} » doit être une des options du champ.`,
          nodeId: node.id,
          fieldId: field.id,
        });
      }
    } else if (field.type === "checkbox") {
      // Les opérateurs booléens n’attendent pas de valeur.
    } else if (typeof rule.value !== "string" || rule.value.trim().length === 0) {
      issues.push({
        level: "error",
        code: "condition_value_invalid",
        message: `La valeur de comparaison pour « ${field.label} » est vide.`,
        nodeId: node.id,
        fieldId: field.id,
      });
    }
  }
}

export function validateWorkflow(workflow: WorkflowDefinition, form: FormSchema): WorkflowIssue[] {
  const issues: WorkflowIssue[] = [];
  const error = (code: string, message: string, extra: Partial<WorkflowIssue> = {}) => {
    issues.push({ level: "error", code, message, ...extra });
  };

  const byId = new Map<string, WorkflowNode>();
  for (const node of workflow.nodes) byId.set(node.id, node);

  const outgoing = new Map<string, WorkflowEdge[]>();
  const incoming = new Map<string, WorkflowEdge[]>();
  for (const node of workflow.nodes) {
    outgoing.set(node.id, []);
    incoming.set(node.id, []);
  }
  for (const edge of workflow.edges) {
    outgoing.get(edge.from)?.push(edge);
    incoming.get(edge.to)?.push(edge);
  }

  if (form.fields.length === 0) {
    issues.push({
      level: "warning",
      code: "form_empty",
      message:
        "Le formulaire ne contient aucun champ : la demande n’aura aucune information à saisir.",
    });
  }

  const starts = workflow.nodes.filter((node) => node.type === "start");
  if (starts.length === 0) {
    error("start_missing", "Le circuit doit contenir un point de départ.");
  } else if (starts.length > 1) {
    error("start_multiple", "Le circuit ne peut contenir qu’un seul point de départ.");
  }

  if (workflow.nodes.length === 0) {
    error("workflow_empty", "Le circuit est vide. Ajoutez un point de départ et des étapes.");
    return issues;
  }

  for (const node of workflow.nodes) {
    const outs = outgoing.get(node.id) ?? [];
    const ins = incoming.get(node.id) ?? [];

    switch (node.type) {
      case "start": {
        if (ins.length > 0) {
          error("start_incoming", "Le point de départ ne peut pas recevoir de lien.", {
            nodeId: node.id,
          });
        }
        if (outs.length !== 1) {
          error("start_outgoing", "Le point de départ doit mener à une seule étape suivante.", {
            nodeId: node.id,
          });
        }
        break;
      }
      case "approval": {
        if (outs.length !== 1) {
          error("approval_outgoing", "Une validation doit mener à exactement une étape suivante.", {
            nodeId: node.id,
          });
        }
        break;
      }
      case "condition": {
        validateConditionRules(node, form, issues);
        const yes = outs.filter((edge) => edge.branch === "yes");
        const no = outs.filter((edge) => edge.branch === "no");
        if (yes.length !== 1 || no.length !== 1) {
          error(
            "condition_branches",
            "Une condition doit avoir exactement une sortie « Oui » et une sortie « Non ».",
            { nodeId: node.id },
          );
        }
        if (outs.length !== yes.length + no.length) {
          error(
            "condition_edge_label",
            "Chaque sortie d’une condition doit être « Oui » ou « Non ».",
            {
              nodeId: node.id,
            },
          );
        }
        break;
      }
      case "fork": {
        if (outs.length < 2) {
          error("fork_branches", "Une répartition parallèle doit avoir au moins deux branches.", {
            nodeId: node.id,
          });
        }
        break;
      }
      case "join": {
        if (ins.length < 2) {
          error("join_incoming", "Un regroupement doit recevoir au moins deux branches.", {
            nodeId: node.id,
          });
        }
        if (outs.length !== 1) {
          error("join_outgoing", "Un regroupement doit mener à une seule étape suivante.", {
            nodeId: node.id,
          });
        }
        break;
      }
      case "end": {
        if (outs.length > 0) {
          error("end_outgoing", "Une fin ne peut pas avoir d’étape suivante.", { nodeId: node.id });
        }
        if (ins.length === 0) {
          error("end_incoming", "Cette fin n’est reliée à aucune étape.", { nodeId: node.id });
        }
        break;
      }
    }

    if (node.type !== "condition") {
      for (const edge of outs) {
        if (edge.branch) {
          error(
            "edge_branch_unexpected",
            "Ce type d’étape n’accepte pas de branche « Oui » ou « Non ».",
            {
              edgeId: edge.id,
              nodeId: node.id,
            },
          );
        }
      }
    }
  }

  if (!workflow.nodes.some((node) => node.type === "approval")) {
    error("approval_missing", "Ajoutez au moins une étape de validation.");
  }
  const approvedEnds = workflow.nodes.filter(
    (node) => node.type === "end" && node.outcome === "approved",
  );
  if (approvedEnds.length === 0) {
    error("approved_end_missing", "Ajoutez une fin approuvée pour terminer les parcours validés.");
  }

  // Cycles : détection sur tout le graphe.
  const colors = new Map<string, 0 | 1 | 2>();
  let cycleDetected = false;
  const visitCycle = (nodeId: string): void => {
    const color = colors.get(nodeId) ?? 0;
    if (color === 1) {
      cycleDetected = true;
      return;
    }
    if (color === 2) return;
    colors.set(nodeId, 1);
    for (const edge of outgoing.get(nodeId) ?? []) visitCycle(edge.to);
    colors.set(nodeId, 2);
  };
  for (const node of workflow.nodes) visitCycle(node.id);
  if (cycleDetected) {
    error("cycle", "Le circuit contient une boucle : un parcours ne peut pas revenir en arrière.");
  }

  // Accessibilité depuis le départ.
  if (starts.length === 1) {
    const reachable = new Set<string>();
    const stack = [starts[0]!.id];
    while (stack.length > 0) {
      const id = stack.pop()!;
      if (reachable.has(id)) continue;
      reachable.add(id);
      for (const edge of outgoing.get(id) ?? []) stack.push(edge.to);
    }
    for (const node of workflow.nodes) {
      if (!reachable.has(node.id)) {
        error("unreachable", "Cette étape n’est pas accessible depuis le point de départ.", {
          nodeId: node.id,
        });
      }
    }
  }

  // Blocs parallèles : fork → validations → join, sans imbrication.
  const nodeOwner = new Map<string, string>();
  const matchedJoins = new Map<string, string>();
  const forks = workflow.nodes.filter((node) => node.type === "fork");
  const joins = workflow.nodes.filter((node) => node.type === "join");

  for (const fork of forks) {
    const branches = outgoing.get(fork.id) ?? [];
    if (branches.length < 2) continue;
    let valid = true;
    const tails: string[] = [];
    const branchJoins: string[] = [];
    const chainNodes: string[] = [];

    for (const branchEdge of branches) {
      let currentId = branchEdge.to;
      let previousEdge = branchEdge;
      const firstNode = byId.get(currentId);
      if (!firstNode || firstNode.type !== "approval") {
        error(
          "parallel_branch_content",
          "Chaque branche parallèle doit commencer par une validation (et non par une condition, une fin ou un regroupement).",
          { nodeId: fork.id, edgeId: branchEdge.id },
        );
        valid = false;
        break;
      }
      const seen = new Set<string>();
      let arrivedJoin: string | null = null;
      while (true) {
        if (seen.has(currentId)) {
          valid = false;
          break;
        }
        seen.add(currentId);
        const node = byId.get(currentId);
        if (!node) {
          valid = false;
          break;
        }
        if (node.type === "join") {
          arrivedJoin = node.id;
          break;
        }
        if (node.type !== "approval") {
          error(
            "parallel_branch_content",
            "Entre une répartition parallèle et son regroupement, seules des validations sont autorisées.",
            { nodeId: node.id, edgeId: previousEdge.id },
          );
          valid = false;
          break;
        }
        const ins = incoming.get(node.id) ?? [];
        if (ins.length !== 1 || ins[0]!.id !== previousEdge.id) {
          error(
            "parallel_branch_shared",
            "Une validation placée dans une branche parallèle ne peut pas être partagée avec un autre chemin.",
            { nodeId: node.id },
          );
          valid = false;
          break;
        }
        chainNodes.push(node.id);
        const outs = outgoing.get(node.id) ?? [];
        if (outs.length !== 1) {
          valid = false;
          break;
        }
        previousEdge = outs[0]!;
        currentId = previousEdge.to;
      }
      if (!valid) break;
      if (!arrivedJoin) {
        valid = false;
        break;
      }
      tails.push(previousEdge.from);
      branchJoins.push(arrivedJoin);
    }

    if (!valid) continue;
    if (new Set(branchJoins).size !== 1) {
      error(
        "parallel_join_mismatch",
        "Toutes les branches parallèles doivent se rejoindre au même regroupement.",
        {
          nodeId: fork.id,
        },
      );
      continue;
    }
    const joinId = branchJoins[0]!;
    const joinIncoming = incoming.get(joinId) ?? [];
    const tailSet = new Set(tails);
    const joinIncomingValid =
      joinIncoming.length === branches.length &&
      new Set(joinIncoming.map((edge) => edge.from)).size === branches.length &&
      joinIncoming.every((edge) => tailSet.has(edge.from));
    if (!joinIncomingValid) {
      error(
        "parallel_join_extra",
        "Le regroupement doit recevoir uniquement les branches de cette répartition parallèle.",
        { nodeId: joinId },
      );
      continue;
    }
    let overlap = matchedJoins.has(joinId);
    for (const id of chainNodes) {
      if (nodeOwner.has(id)) overlap = true;
    }
    if (overlap) {
      error(
        "parallel_nested",
        "Les blocs parallèles ne peuvent pas être imbriqués ni partager une étape.",
        {
          nodeId: fork.id,
        },
      );
      continue;
    }
    for (const id of chainNodes) nodeOwner.set(id, fork.id);
    nodeOwner.set(joinId, fork.id);
    matchedJoins.set(joinId, fork.id);
  }

  for (const join of joins) {
    const ins = incoming.get(join.id) ?? [];
    if (ins.length >= 2 && !matchedJoins.has(join.id)) {
      error(
        "join_unmatched",
        "Ce regroupement n’est relié à aucune répartition parallèle complète.",
        { nodeId: join.id },
      );
    }
  }

  return issues;
}
