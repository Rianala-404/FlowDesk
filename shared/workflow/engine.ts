import type {
  AssigneeRule,
  FormAnswers,
  FormSchema,
  WorkflowDefinition,
  WorkflowEdge,
  WorkflowNode,
} from "../schemas";
import { evaluateCondition, fieldsById } from "./conditions";

export interface EngineToken {
  id: string;
  nodeId: string;
}

export interface EngineState {
  tokens: EngineToken[];
}

export type EngineEvent =
  | {
      type: "condition_taken";
      nodeId: string;
      branch: "yes" | "no";
      summary: string;
    }
  | { type: "parallel_started"; nodeId: string; label: string; branches: number }
  | { type: "parallel_joined"; nodeId: string; label: string }
  | { type: "end_refused"; nodeId: string; label: string }
  | { type: "end_approved"; nodeId: string; label: string };

export interface EngineActivation {
  tokenId: string;
  nodeId: string;
  label: string;
  description?: string;
  assignee: AssigneeRule;
}

export interface EngineOutcome {
  state: EngineState;
  outcome: "pending" | "approved" | "refused";
  activations: EngineActivation[];
  events: EngineEvent[];
}

export type NewId = () => string;

const defaultNewId: NewId = () => globalThis.crypto.randomUUID();

export class EngineError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "EngineError";
  }
}

interface GraphIndex {
  nodes: Map<string, WorkflowNode>;
  outgoing: Map<string, WorkflowEdge[]>;
  incoming: Map<string, WorkflowEdge[]>;
}

function indexWorkflow(workflow: WorkflowDefinition): GraphIndex {
  const nodes = new Map(workflow.nodes.map((node) => [node.id, node]));
  const outgoing = new Map<string, WorkflowEdge[]>();
  const incoming = new Map<string, WorkflowEdge[]>();
  for (const node of workflow.nodes) {
    outgoing.set(node.id, []);
    incoming.set(node.id, []);
  }
  for (const edge of workflow.edges) {
    if (!nodes.has(edge.from) || !nodes.has(edge.to)) {
      throw new EngineError("Le circuit contient un lien vers une étape inexistante.");
    }
    outgoing.get(edge.from)!.push(edge);
    incoming.get(edge.to)!.push(edge);
  }
  return { nodes, outgoing, incoming };
}

function singleOutgoing(index: GraphIndex, nodeId: string): WorkflowEdge {
  const edges = index.outgoing.get(nodeId) ?? [];
  if (edges.length !== 1) {
    throw new EngineError("Le circuit est incohérent : une étape attendue unique possède plusieurs sorties.");
  }
  return edges[0]!;
}

interface ResolveResult {
  state: EngineState;
  outcome: "pending" | "approved" | "refused";
  activations: EngineActivation[];
  events: EngineEvent[];
}

function resolve(
  workflow: WorkflowDefinition,
  form: FormSchema,
  answers: FormAnswers,
  parkedTokens: EngineToken[],
  initialQueue: EngineToken[],
  newId: NewId,
): ResolveResult {
  const index = indexWorkflow(workflow);
  const fields = fieldsById(form);
  const tokens: EngineToken[] = parkedTokens.map((token) => ({ ...token }));
  const queue: EngineToken[] = initialQueue.map((token) => ({ ...token }));
  const activations: EngineActivation[] = [];
  const events: EngineEvent[] = [];
  let refused = false;
  let guard = 0;

  while (queue.length > 0) {
    if (++guard > 1000) throw new EngineError("Le circuit boucle.");
    const token = queue.shift()!;
    const node = index.nodes.get(token.nodeId);
    if (!node) throw new EngineError("Étape introuvable dans le circuit.");

    switch (node.type) {
      case "start": {
        const edge = singleOutgoing(index, node.id);
        queue.push({ id: token.id, nodeId: edge.to });
        break;
      }
      case "condition": {
        const evaluation = evaluateCondition(node, fields, answers);
        events.push({
          type: "condition_taken",
          nodeId: node.id,
          branch: evaluation.branch,
          summary: evaluation.summary,
        });
        const edge = (index.outgoing.get(node.id) ?? []).find(
          (item) => item.branch === evaluation.branch,
        );
        if (!edge) throw new EngineError("Une branche de condition est manquante.");
        queue.push({ id: token.id, nodeId: edge.to });
        break;
      }
      case "fork": {
        const edges = index.outgoing.get(node.id) ?? [];
        events.push({
          type: "parallel_started",
          nodeId: node.id,
          label: node.label ?? "Validation parallèle",
          branches: edges.length,
        });
        edges.forEach((edge, position) => {
          queue.push({ id: position === 0 ? token.id : newId(), nodeId: edge.to });
        });
        break;
      }
      case "join": {
        tokens.push(token);
        const expected = (index.incoming.get(node.id) ?? []).length;
        const arrived = tokens.filter((item) => item.nodeId === node.id);
        if (arrived.length >= expected) {
          const arrivedIds = new Set(arrived.map((item) => item.id));
          for (let i = tokens.length - 1; i >= 0; i -= 1) {
            if (arrivedIds.has(tokens[i]!.id)) tokens.splice(i, 1);
          }
          events.push({
            type: "parallel_joined",
            nodeId: node.id,
            label: node.label ?? "Regroupement",
          });
          const edge = singleOutgoing(index, node.id);
          queue.push({ id: token.id, nodeId: edge.to });
        }
        break;
      }
      case "approval": {
        tokens.push(token);
        activations.push({
          tokenId: token.id,
          nodeId: node.id,
          label: node.label,
          description: node.description,
          assignee: node.assignee,
        });
        break;
      }
      case "end": {
        if (node.outcome === "refused") {
          refused = true;
          events.push({
            type: "end_refused",
            nodeId: node.id,
            label: node.label ?? "Demande refusée",
          });
          tokens.length = 0;
          queue.length = 0;
          activations.length = 0;
        } else {
          events.push({
            type: "end_approved",
            nodeId: node.id,
            label: node.label ?? "Demande approuvée",
          });
        }
        break;
      }
    }
  }

  const outcome = refused ? "refused" : tokens.length === 0 ? "approved" : "pending";
  return { state: { tokens }, outcome, activations, events };
}

export function createRequestState(
  workflow: WorkflowDefinition,
  form: FormSchema,
  answers: FormAnswers,
  newId: NewId = defaultNewId,
): EngineOutcome {
  const startNodes = workflow.nodes.filter((node) => node.type === "start");
  if (startNodes.length !== 1) {
    throw new EngineError("Le circuit doit contenir un unique point de départ.");
  }
  return resolve(workflow, form, answers, [], [{ id: newId(), nodeId: startNodes[0]!.id }], newId);
}

export function applyApprovalDecision(
  workflow: WorkflowDefinition,
  form: FormSchema,
  state: EngineState,
  answers: FormAnswers,
  input: { nodeId: string; decision: "approved" | "refused" },
  newId: NewId = defaultNewId,
): EngineOutcome {
  const parked = state.tokens.find((token) => token.nodeId === input.nodeId);
  if (!parked) {
    throw new EngineError("Cette étape n’est pas en attente de validation.");
  }
  if (input.decision === "refused") {
    return { state: { tokens: [] }, outcome: "refused", activations: [], events: [] };
  }
  const index = indexWorkflow(workflow);
  const node = index.nodes.get(input.nodeId);
  if (!node || node.type !== "approval") {
    throw new EngineError("Cette étape n’est pas une validation.");
  }
  const edge = singleOutgoing(index, node.id);
  const remaining = state.tokens.filter((token) => token.id !== parked.id);
  return resolve(
    workflow,
    form,
    answers,
    remaining,
    [{ id: parked.id, nodeId: edge.to }],
    newId,
  );
}

export interface SimulationStep {
  kind: "event" | "approval";
  event?: EngineEvent;
  nodeId?: string;
  label?: string;
  assignee?: AssigneeRule;
}

export interface SimulationResult {
  outcome: "approved" | "refused";
  steps: SimulationStep[];
}

export function simulateWorkflow(
  workflow: WorkflowDefinition,
  form: FormSchema,
  answers: FormAnswers,
  newId: NewId = defaultNewId,
): SimulationResult {
  let creation = 0;
  const nextId: NewId = () => `${newId()}-${(creation += 1)}`;
  const nodeTypes = new Map(workflow.nodes.map((node) => [node.id, node.type]));
  const first = createRequestState(workflow, form, answers, nextId);
  let state = first.state;
  let outcome: EngineOutcome["outcome"] = first.outcome;
  const steps: SimulationStep[] = [];
  writeSteps(steps, first.events, first.activations);

  let rounds = 0;
  while (outcome === "pending") {
    if (++rounds > 200) throw new EngineError("Le circuit boucle.");
    const token = state.tokens.find((item) => nodeTypes.get(item.nodeId) === "approval");
    if (!token) break;
    const result = applyApprovalDecision(
      workflow,
      form,
      state,
      answers,
      { nodeId: token.nodeId, decision: "approved" },
      nextId,
    );
    state = result.state;
    outcome = result.outcome;
    writeSteps(steps, result.events, result.activations);
  }

  return {
    outcome: outcome === "refused" ? "refused" : "approved",
    steps,
  };
}

function writeSteps(
  steps: SimulationStep[],
  events: EngineEvent[],
  activations: EngineActivation[],
): void {
  for (const event of events) steps.push({ kind: "event", event });
  for (const activation of activations) {
    steps.push({
      kind: "approval",
      nodeId: activation.nodeId,
      label: activation.label,
      assignee: activation.assignee,
    });
  }
}
