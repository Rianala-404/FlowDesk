import dagre from "@dagrejs/dagre";
import type { WorkflowDefinition, WorkflowNode } from "@shared/schemas";

export interface NodeSize {
  width: number;
  height: number;
}

export function nodeSize(node: WorkflowNode): NodeSize {
  switch (node.type) {
    case "start":
      return { width: 168, height: 60 };
    case "approval":
      return { width: 236, height: 86 };
    case "condition":
      return { width: 244, height: 96 };
    case "fork":
    case "join":
      return { width: 200, height: 68 };
    case "end":
      return { width: 196, height: 64 };
  }
}

export interface LayoutOptions {
  direction?: "LR" | "TB";
  nodesep?: number;
  ranksep?: number;
}

export function layoutWorkflow(
  workflow: WorkflowDefinition,
  options: LayoutOptions = {},
): Map<string, { x: number; y: number }> {
  const positions = new Map<string, { x: number; y: number }>();
  try {
    const graph = new dagre.graphlib.Graph();
    graph.setGraph({
      rankdir: options.direction ?? "LR",
      nodesep: options.nodesep ?? 48,
      ranksep: options.ranksep ?? 68,
      marginx: 20,
      marginy: 20,
    });
    graph.setDefaultEdgeLabel(() => ({}));
    for (const node of workflow.nodes) {
      const size = nodeSize(node);
      graph.setNode(node.id, { width: size.width, height: size.height });
    }
    const seenEdges = new Set<string>();
    for (const edge of workflow.edges) {
      if (!edge.to || edge.from === edge.to) continue;
      if (
        !workflow.nodes.some((node) => node.id === edge.from) ||
        !workflow.nodes.some((node) => node.id === edge.to)
      )
        continue;
      const key = `${edge.from}->${edge.to}`;
      if (seenEdges.has(key)) continue;
      seenEdges.add(key);
      graph.setEdge(edge.from, edge.to);
    }
    dagre.layout(graph);
    for (const node of workflow.nodes) {
      const size = nodeSize(node);
      const position = graph.node(node.id) as { x: number; y: number } | undefined;
      if (position && Number.isFinite(position.x) && Number.isFinite(position.y)) {
        positions.set(node.id, { x: position.x - size.width / 2, y: position.y - size.height / 2 });
      } else {
        positions.set(node.id, { x: 0, y: 0 });
      }
    }
  } catch {
    workflow.nodes.forEach((node, index) => {
      positions.set(node.id, { x: (index % 4) * 280, y: Math.floor(index / 4) * 150 });
    });
  }
  return positions;
}
