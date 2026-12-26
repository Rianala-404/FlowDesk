import { describe, expect, it } from "vitest";
import type { FormSchema, WorkflowDefinition } from "../schemas";
import { hasWorkflowErrors, validateWorkflow } from "./validate";

const form: FormSchema = {
  fields: [
    { id: "amount", type: "amount", label: "Montant", required: true },
    {
      id: "category",
      type: "select",
      label: "Catégorie",
      required: true,
      options: ["Informatique", "Fournitures"],
    },
    { id: "urgent", type: "checkbox", label: "Urgent", required: false },
    { id: "receipt", type: "file", label: "Justificatif", required: false },
  ],
};

function baseWorkflow(): WorkflowDefinition {
  return {
    nodes: [
      { id: "start", type: "start" },
      {
        id: "manager",
        type: "approval",
        label: "Validation responsable",
        assignee: { type: "requester_manager" },
      },
      {
        id: "cond",
        type: "condition",
        label: "Montant > 500 000 Ar ?",
        rules: [{ id: "r1", fieldId: "amount", operator: "gt", value: 500000 }],
      },
      {
        id: "direction",
        type: "approval",
        label: "Validation direction",
        assignee: { type: "role", roleId: "00000000-0000-4000-8000-000000000001" },
      },
      { id: "approved", type: "end", outcome: "approved" },
    ],
    edges: [
      { id: "e1", from: "start", to: "manager" },
      { id: "e2", from: "manager", to: "cond" },
      { id: "e3", from: "cond", to: "direction", branch: "yes" },
      { id: "e4", from: "cond", to: "approved", branch: "no" },
      { id: "e5", from: "direction", to: "approved" },
    ],
  };
}

function parallelWorkflow(): WorkflowDefinition {
  return {
    nodes: [
      { id: "start", type: "start" },
      {
        id: "manager",
        type: "approval",
        label: "Validation responsable",
        assignee: { type: "requester_manager" },
      },
      {
        id: "cond",
        type: "condition",
        label: "Montant > 500 000 Ar ?",
        rules: [{ id: "r1", fieldId: "amount", operator: "gt", value: 500000 }],
      },
      { id: "fork", type: "fork", label: "Validations parallèles" },
      {
        id: "accounting",
        type: "approval",
        label: "Comptabilité",
        assignee: { type: "role", roleId: "00000000-0000-4000-8000-000000000002" },
      },
      {
        id: "direction",
        type: "approval",
        label: "Direction",
        assignee: { type: "role", roleId: "00000000-0000-4000-8000-000000000001" },
      },
      { id: "join", type: "join", label: "Regroupement" },
      { id: "approved", type: "end", outcome: "approved" },
    ],
    edges: [
      { id: "e1", from: "start", to: "manager" },
      { id: "e2", from: "manager", to: "cond" },
      { id: "e3", from: "cond", to: "fork", branch: "yes" },
      { id: "e4", from: "cond", to: "approved", branch: "no" },
      { id: "e5", from: "fork", to: "accounting" },
      { id: "e6", from: "fork", to: "direction" },
      { id: "e7", from: "accounting", to: "join" },
      { id: "e8", from: "direction", to: "join" },
      { id: "e9", from: "join", to: "approved" },
    ],
  };
}

const codes = (wf: WorkflowDefinition, f: FormSchema = form) =>
  validateWorkflow(wf, f).map((issue) => issue.code);

describe("validation d’un circuit", () => {
  it("accepte un circuit séquentiel avec condition", () => {
    const issues = validateWorkflow(baseWorkflow(), form);
    expect(issues.filter((issue) => issue.level === "error")).toEqual([]);
  });

  it("accepte un bloc parallèle fork → validations → join", () => {
    const issues = validateWorkflow(parallelWorkflow(), form);
    expect(hasWorkflowErrors(issues)).toBe(false);
  });

  it("signale un départ manquant ou multiple", () => {
    const withoutStart = baseWorkflow();
    withoutStart.nodes = withoutStart.nodes.filter((node) => node.type !== "start");
    expect(codes(withoutStart)).toContain("start_missing");

    const twoStarts = baseWorkflow();
    twoStarts.nodes.push({ id: "start2", type: "start" });
    expect(codes(twoStarts)).toContain("start_multiple");
  });

  it("exige une branche Oui et une branche Non pour chaque condition", () => {
    const wf = baseWorkflow();
    wf.edges = wf.edges.filter((edge) => edge.id !== "e4");
    wf.edges.push({ id: "e6", from: "cond", to: "approved", branch: "yes" });
    expect(codes(wf)).toContain("condition_branches");
  });

  it("refuse les règles incohérentes avec le type de champ", () => {
    const wf = baseWorkflow();
    const cond = wf.nodes.find((node) => node.id === "cond")!;
    if (cond.type === "condition") {
      cond.rules = [
        { id: "r1", fieldId: "category", operator: "gt", value: 3 },
        { id: "r2", fieldId: "receipt", operator: "eq", value: "x" },
        { id: "r3", fieldId: "inconnu", operator: "eq", value: "x" },
      ];
    }
    const issues = validateWorkflow(wf, form);
    const messages = issues.map((issue) => issue.message).join(" | ");
    expect(messages).toContain("pièce jointe");
    expect(messages).toContain("pas compatible");
    expect(messages).toContain("champ supprimé");
  });

  it("détecte les boucles", () => {
    const wf = baseWorkflow();
    wf.nodes.push({
      id: "extra",
      type: "approval",
      label: "Extra",
      assignee: { type: "requester_manager" },
    });
    wf.edges = wf.edges.filter((edge) => edge.id !== "e5");
    wf.edges.push(
      { id: "e5", from: "direction", to: "extra" },
      { id: "e6", from: "extra", to: "manager" },
      { id: "e7", from: "extra", to: "approved" },
    );
    expect(codes(wf)).toContain("cycle");
  });

  it("signale les étapes inaccessibles et les fins inutilisées", () => {
    const wf = baseWorkflow();
    wf.nodes.push({ id: "refused", type: "end", outcome: "refused" });
    wf.edges = wf.edges.filter((edge) => edge.id !== "e4");
    wf.edges.push({ id: "e4", from: "cond", to: "refused", branch: "no" });
    expect(codes(wf)).not.toContain("unreachable");

    const orphan = baseWorkflow();
    orphan.nodes.push({
      id: "orphan",
      type: "approval",
      label: "Orpheline",
      assignee: { type: "requester_manager" },
    });
    orphan.edges.push({ id: "e6", from: "orphan", to: "approved" });
    expect(codes(orphan)).toContain("unreachable");
  });

  it("exige au moins une validation et une fin approuvée", () => {
    const wf: WorkflowDefinition = {
      nodes: [
        { id: "start", type: "start" },
        { id: "refused", type: "end", outcome: "refused" },
      ],
      edges: [{ id: "e1", from: "start", to: "refused" }],
    };
    const result = codes(wf);
    expect(result).toContain("approval_missing");
    expect(result).toContain("approved_end_missing");
  });

  it("refuse une condition ou une fin à l’intérieur d’une branche parallèle", () => {
    const wf = parallelWorkflow();
    const idx = wf.edges.findIndex((edge) => edge.id === "e6");
    wf.edges[idx] = { id: "e6", from: "fork", to: "cond" };
    const result = codes(wf);
    expect(result).toContain("parallel_branch_content");
  });

  it("refuse des branches qui ne se rejoignent pas au même regroupement", () => {
    const wf = parallelWorkflow();
    wf.nodes.push(
      { id: "join2", type: "join", label: "Autre regroupement" },
      { id: "extra", type: "approval", label: "Extra", assignee: { type: "requester_manager" } },
    );
    const idx = wf.edges.findIndex((edge) => edge.id === "e8");
    wf.edges[idx] = { id: "e8", from: "direction", to: "join2" };
    wf.edges.push(
      { id: "e10", from: "join2", to: "extra" },
      { id: "e11", from: "extra", to: "approved" },
    );
    const result = codes(wf);
    expect(result).toContain("parallel_join_mismatch");
  });

  it("refuse un regroupement sans répartition parallèle associée", () => {
    const wf = baseWorkflow();
    wf.nodes.push(
      { id: "join", type: "join", label: "Regroupement orphelin" },
      {
        id: "second",
        type: "approval",
        label: "Seconde validation",
        assignee: { type: "requester_manager" },
      },
    );
    wf.edges = wf.edges.filter((edge) => edge.id !== "e5");
    wf.edges.push(
      { id: "e5", from: "direction", to: "join" },
      { id: "e6", from: "second", to: "join" },
      { id: "e7", from: "join", to: "approved" },
      { id: "e8", from: "start", to: "second" },
    );
    // start a maintenant deux sorties : on retire l’erreur de sortie du départ du test.
    const result = codes(wf);
    expect(result).toContain("join_unmatched");
  });

  it("avertit lorsqu’un formulaire est vide sans bloquer", () => {
    const wf = baseWorkflow();
    const minimalForm: FormSchema = { fields: [] };
    expect(() => validateWorkflow(wf, minimalForm)).not.toThrow();
    const simple: WorkflowDefinition = {
      nodes: [
        { id: "start", type: "start" },
        {
          id: "approval",
          type: "approval",
          label: "Validation",
          assignee: { type: "requester_manager" },
        },
        { id: "end", type: "end", outcome: "approved" },
      ],
      edges: [
        { id: "e1", from: "start", to: "approval" },
        { id: "e2", from: "approval", to: "end" },
      ],
    };
    const issues = validateWorkflow(simple, minimalForm);
    expect(issues).toEqual([expect.objectContaining({ level: "warning", code: "form_empty" })]);
  });
});
