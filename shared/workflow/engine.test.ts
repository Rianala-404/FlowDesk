import { describe, expect, it } from "vitest";
import type { FormSchema, WorkflowDefinition, WorkflowNode } from "../schemas";
import { EngineError, applyApprovalDecision, createRequestState, simulateWorkflow } from "./engine";

const form: FormSchema = {
  fields: [
    {
      id: "title",
      type: "short_text",
      label: "Intitulé",
      required: true,
    },
    {
      id: "amount",
      type: "amount",
      label: "Montant estimé",
      required: true,
    },
  ],
};

function linearWorkflow(): WorkflowDefinition {
  const nodes: WorkflowNode[] = [
    { id: "start", type: "start" },
    {
      id: "manager",
      type: "approval",
      label: "Validation du responsable",
      assignee: { type: "requester_manager" },
    },
    {
      id: "direction",
      type: "approval",
      label: "Validation de la direction",
      assignee: { type: "role", roleId: "00000000-0000-4000-8000-000000000001" },
    },
    { id: "end", type: "end", outcome: "approved" },
  ];
  return {
    nodes,
    edges: [
      { id: "e1", from: "start", to: "manager" },
      { id: "e2", from: "manager", to: "direction" },
      { id: "e3", from: "direction", to: "end" },
    ],
  };
}

function conditionalWorkflow(): WorkflowDefinition {
  const nodes: WorkflowNode[] = [
    { id: "start", type: "start" },
    {
      id: "manager",
      type: "approval",
      label: "Validation du responsable",
      assignee: { type: "requester_manager" },
    },
    {
      id: "threshold",
      type: "condition",
      label: "Montant supérieur à 500 000 Ar ?",
      rules: [{ id: "r1", fieldId: "amount", operator: "gt", value: 500000 }],
    },
    {
      id: "direction",
      type: "approval",
      label: "Validation de la direction",
      assignee: { type: "role", roleId: "00000000-0000-4000-8000-000000000001" },
    },
    { id: "approved", type: "end", outcome: "approved", label: "Demande approuvée" },
  ];
  return {
    nodes,
    edges: [
      { id: "e1", from: "start", to: "manager" },
      { id: "e2", from: "manager", to: "threshold" },
      { id: "e3", from: "threshold", to: "direction", branch: "yes" },
      { id: "e4", from: "threshold", to: "approved", branch: "no" },
      { id: "e5", from: "direction", to: "approved" },
    ],
  };
}

function parallelWorkflow(): WorkflowDefinition {
  const nodes: WorkflowNode[] = [
    { id: "start", type: "start" },
    {
      id: "manager",
      type: "approval",
      label: "Validation du responsable",
      assignee: { type: "requester_manager" },
    },
    {
      id: "threshold",
      type: "condition",
      label: "Montant supérieur à 500 000 Ar ?",
      rules: [{ id: "r1", fieldId: "amount", operator: "gt", value: 500000 }],
    },
    { id: "fork", type: "fork", label: "Validations parallèles" },
    {
      id: "accounting",
      type: "approval",
      label: "Validation comptabilité",
      assignee: { type: "role", roleId: "00000000-0000-4000-8000-000000000002" },
    },
    {
      id: "direction",
      type: "approval",
      label: "Validation direction",
      assignee: { type: "role", roleId: "00000000-0000-4000-8000-000000000001" },
    },
    { id: "join", type: "join", label: "Attente des validations" },
    { id: "approved", type: "end", outcome: "approved" },
  ];
  return {
    nodes,
    edges: [
      { id: "e1", from: "start", to: "manager" },
      { id: "e2", from: "manager", to: "threshold" },
      { id: "e3", from: "threshold", to: "fork", branch: "yes" },
      { id: "e4", from: "threshold", to: "approved", branch: "no" },
      { id: "e5", from: "fork", to: "accounting" },
      { id: "e6", from: "fork", to: "direction" },
      { id: "e7", from: "accounting", to: "join" },
      { id: "e8", from: "direction", to: "join" },
      { id: "e9", from: "join", to: "approved" },
    ],
  };
}

let counter = 0;
const ids = () => {
  counter += 1;
  return `id-${counter}`;
};

describe("moteur de circuit", () => {
  it("enchaîne les validations linéaires jusqu’à l’approbation", () => {
    const wf = linearWorkflow();
    const answers = { title: "Ordinateur", amount: 900000 };
    const start = createRequestState(wf, form, answers, ids);
    expect(start.outcome).toBe("pending");
    expect(start.activations.map((a) => a.nodeId)).toEqual(["manager"]);
    expect(start.state.tokens).toHaveLength(1);

    const second = applyApprovalDecision(
      wf,
      form,
      start.state,
      answers,
      { nodeId: "manager", decision: "approved" },
      ids,
    );
    expect(second.outcome).toBe("pending");
    expect(second.activations.map((a) => a.nodeId)).toEqual(["direction"]);

    const third = applyApprovalDecision(
      wf,
      form,
      second.state,
      answers,
      { nodeId: "direction", decision: "approved" },
      ids,
    );
    expect(third.outcome).toBe("approved");
    expect(third.state.tokens).toEqual([]);
    expect(third.events.map((e) => e.type)).toEqual(["end_approved"]);
  });

  it("termine immédiatement en refus dès qu’une validation refuse", () => {
    const wf = linearWorkflow();
    const answers = { title: "Ordinateur", amount: 900000 };
    const start = createRequestState(wf, form, answers, ids);
    const refused = applyApprovalDecision(
      wf,
      form,
      start.state,
      answers,
      { nodeId: "manager", decision: "refused" },
      ids,
    );
    expect(refused.outcome).toBe("refused");
    expect(refused.state.tokens).toEqual([]);
    expect(refused.activations).toEqual([]);
  });

  it("refuse une décision sur une étape qui n’attend pas", () => {
    const wf = linearWorkflow();
    const start = createRequestState(wf, form, { title: "x", amount: 1 }, ids);
    expect(() =>
      applyApprovalDecision(
        wf,
        form,
        start.state,
        {},
        { nodeId: "direction", decision: "approved" },
        ids,
      ),
    ).toThrow(EngineError);
  });

  it("route selon une condition évaluée sur les réponses", () => {
    const wf = conditionalWorkflow();
    const low = createRequestState(wf, form, { title: "Fournitures", amount: 120000 }, ids);
    expect(low.activations.map((a) => a.nodeId)).toEqual(["manager"]);
    const afterLow = applyApprovalDecision(
      wf,
      form,
      low.state,
      { title: "Fournitures", amount: 120000 },
      { nodeId: "manager", decision: "approved" },
      ids,
    );
    expect(afterLow.outcome).toBe("approved");
    expect(afterLow.events.map((e) => e.type)).toEqual(["condition_taken", "end_approved"]);
    const conditionEvent = afterLow.events[0]!;
    expect(conditionEvent.type === "condition_taken" && conditionEvent.branch).toBe("no");

    const highAnswers = { title: "Serveur", amount: 2500000 };
    const high = createRequestState(wf, form, highAnswers, ids);
    const afterHigh = applyApprovalDecision(
      wf,
      form,
      high.state,
      highAnswers,
      { nodeId: "manager", decision: "approved" },
      ids,
    );
    expect(afterHigh.activations.map((a) => a.nodeId)).toEqual(["direction"]);
  });

  it("peut refuser automatiquement via une fin refusée", () => {
    const wf = conditionalWorkflow();
    wf.nodes.push({ id: "refused", type: "end", outcome: "refused", label: "Demande refusée" });
    wf.edges = [
      { id: "e1", from: "start", to: "threshold" },
      { id: "e2", from: "threshold", to: "manager", branch: "yes" },
      { id: "e3", from: "threshold", to: "refused", branch: "no" },
      { id: "e4", from: "manager", to: "approved" },
    ];
    const result = createRequestState(wf, form, { title: "Trop cher", amount: 10 }, ids);
    expect(result.outcome).toBe("refused");
    expect(result.activations).toEqual([]);
    expect(result.events.map((e) => e.type)).toEqual(["condition_taken", "end_refused"]);
  });

  it("active toutes les branches parallèles et attend le regroupement", () => {
    const wf = parallelWorkflow();
    const answers = { title: "Camion", amount: 2000000 };
    const start = createRequestState(wf, form, answers, ids);
    expect(start.activations.map((a) => a.nodeId)).toEqual(["manager"]);

    const forked = applyApprovalDecision(
      wf,
      form,
      start.state,
      answers,
      { nodeId: "manager", decision: "approved" },
      ids,
    );
    expect(forked.outcome).toBe("pending");
    expect(forked.activations.map((a) => a.nodeId)).toEqual(["accounting", "direction"]);
    expect(forked.events.map((e) => e.type)).toEqual(["condition_taken", "parallel_started"]);

    const oneDone = applyApprovalDecision(
      wf,
      form,
      forked.state,
      answers,
      { nodeId: "accounting", decision: "approved" },
      ids,
    );
    expect(oneDone.outcome).toBe("pending");
    expect(oneDone.activations).toEqual([]);
    expect(oneDone.state.tokens.map((t) => t.nodeId)).toEqual(["direction", "join"]);

    const bothDone = applyApprovalDecision(
      wf,
      form,
      oneDone.state,
      answers,
      { nodeId: "direction", decision: "approved" },
      ids,
    );
    expect(bothDone.outcome).toBe("approved");
    expect(bothDone.state.tokens).toEqual([]);
    expect(bothDone.events.map((e) => e.type)).toEqual(["parallel_joined", "end_approved"]);
  });

  it("un refus dans une branche parallèle annule tout le parcours", () => {
    const wf = parallelWorkflow();
    const answers = { title: "Camion", amount: 2000000 };
    const start = createRequestState(wf, form, answers, ids);
    const forked = applyApprovalDecision(
      wf,
      form,
      start.state,
      answers,
      { nodeId: "manager", decision: "approved" },
      ids,
    );
    const refused = applyApprovalDecision(
      wf,
      form,
      forked.state,
      answers,
      { nodeId: "direction", decision: "refused" },
      ids,
    );
    expect(refused.outcome).toBe("refused");
    expect(refused.state.tokens).toEqual([]);
  });

  it("simule un parcours complet avec branches parallèles", () => {
    const wf = parallelWorkflow();
    const result = simulateWorkflow(wf, form, { title: "Camion", amount: 2000000 }, ids);
    expect(result.outcome).toBe("approved");
    const approvalLabels = result.steps
      .filter((step) => step.kind === "approval")
      .map((step) => step.label);
    expect(approvalLabels).toEqual([
      "Validation du responsable",
      "Validation comptabilité",
      "Validation direction",
    ]);
    const events = result.steps
      .filter((step) => step.kind === "event")
      .map((step) => step.event!.type);
    expect(events).toContain("condition_taken");
    expect(events).toContain("parallel_started");
    expect(events).toContain("parallel_joined");
    expect(events).toContain("end_approved");
  });
});
