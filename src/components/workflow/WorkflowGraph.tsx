import {
  Background,
  BackgroundVariant,
  Controls,
  Handle,
  MarkerType,
  MiniMap,
  Position,
  ReactFlow,
  ReactFlowProvider,
  useNodesInitialized,
  useReactFlow,
  type Edge,
  type Node,
  type NodeProps,
} from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import {
  CheckCircle2,
  CircleDot,
  CircleX,
  Flag,
  GitBranch,
  Merge,
  Play,
  Split,
  UserCheck,
  type LucideIcon,
} from "lucide-react";
import { useEffect, useMemo, useRef } from "react";
import { describeRule } from "@shared/workflow/conditions";
import type { FormSchema, WorkflowDefinition, WorkflowNode } from "@shared/schemas";
import { nodeDisplayLabel, nodeTypeLabel } from "@shared/labels";
import { cn } from "@/lib/utils";
import { layoutWorkflow, nodeSize } from "./layout";

export type WorkflowNodeStatus = "done" | "current" | "upcoming" | "refused" | "skipped";

interface FlowNodeData extends Record<string, unknown> {
  node: WorkflowNode;
  subtitle?: string;
  status?: WorkflowNodeStatus;
  hasError?: boolean;
  selected?: boolean;
  interactive?: boolean;
  onSelect?: (id: string) => void;
}

type FlowNode = Node<FlowNodeData, "flow">;

const NODE_ICONS: Record<WorkflowNode["type"], LucideIcon> = {
  start: Play,
  approval: UserCheck,
  condition: GitBranch,
  fork: Split,
  join: Merge,
  end: Flag,
};

function FlowNodeCard({ data }: NodeProps<FlowNode>) {
  const { node, subtitle, status, hasError, selected, interactive, onSelect } = data;
  const Icon = node.type === "end" && node.outcome === "refused" ? CircleX : NODE_ICONS[node.type];
  const iconTone =
    node.type === "end" && node.outcome === "refused"
      ? "bg-brick-50 text-brick-600"
      : node.type === "condition"
        ? "bg-ochre-50 text-ochre-600"
        : node.type === "fork" || node.type === "join"
          ? "bg-sky-50 text-sky-700"
          : "bg-forest-50 text-forest-700";

  const stateTone =
    status === "done"
      ? "border-forest-300 bg-forest-50/80"
      : status === "current"
        ? "border-amber-400 bg-amber-50 shadow-[0_0_0_4px_rgba(245,158,11,0.14)]"
        : status === "refused"
          ? "border-brick-400 bg-brick-50"
          : status === "skipped"
            ? "border-dashed border-line-strong bg-paper/60 opacity-60"
            : "border-line bg-surface";

  return (
    <div
      className={cn(
        "relative w-full rounded-2xl border px-3.5 py-2.5 text-left shadow-[0_3px_10px_-6px_rgba(22,36,29,0.22)] transition",
        stateTone,
        interactive && "cursor-pointer hover:border-forest-400 hover:shadow-card",
        selected && "border-forest-600 ring-2 ring-forest-500/30",
        hasError && !selected && "border-brick-400 ring-2 ring-brick-200",
      )}
      onClick={
        interactive && onSelect
          ? (event) => {
              event.stopPropagation();
              onSelect(node.id);
            }
          : undefined
      }
    >
      {node.type !== "start" ? (
        <Handle
          type="target"
          position={Position.Left}
          className="!size-2 !border-0 !bg-forest-300"
        />
      ) : null}
      <div className="flex items-center gap-2">
        <span
          className={cn("flex size-6 shrink-0 items-center justify-center rounded-lg", iconTone)}
        >
          <Icon className="size-3.5" aria-hidden />
        </span>
        <span className="flex-1 truncate text-[10px] font-bold uppercase tracking-[0.12em] text-muted">
          {nodeTypeLabel(node)}
        </span>
        {status === "done" ? (
          <CheckCircle2 className="size-3.5 text-forest-600" aria-hidden />
        ) : null}
        {status === "current" ? (
          <CircleDot className="size-3.5 text-amber-600" aria-hidden />
        ) : null}
        {status === "refused" ? <CircleX className="size-3.5 text-brick-600" aria-hidden /> : null}
      </div>
      <div className="mt-1.5 line-clamp-2 text-[13px] font-bold leading-snug text-ink">
        {nodeDisplayLabel(node)}
      </div>
      {subtitle ? (
        <div className="mt-0.5 line-clamp-2 text-[11.5px] leading-snug text-muted">{subtitle}</div>
      ) : null}
      {node.type !== "end" ? (
        <Handle
          type="source"
          position={Position.Right}
          className="!size-2 !border-0 !bg-forest-300"
        />
      ) : null}
    </div>
  );
}

const nodeTypes = { flow: FlowNodeCard };

function ViewportController({
  flowKey,
  minReadableZoom,
  focusCenter,
}: {
  flowKey: string;
  minReadableZoom: number;
  focusCenter: { x: number; y: number } | null;
}) {
  const nodesInitialized = useNodesInitialized();
  const { fitView, getZoom, setCenter } = useReactFlow();
  const applied = useRef<string | null>(null);

  useEffect(() => {
    if (!nodesInitialized || applied.current === flowKey) return;
    applied.current = flowKey;
    let cancelled = false;
    void (async () => {
      await fitView({ padding: 0.16, maxZoom: 1, duration: 0 });
      if (cancelled) return;
      if (minReadableZoom > 0 && getZoom() < minReadableZoom && focusCenter) {
        await setCenter(focusCenter.x, focusCenter.y, { zoom: minReadableZoom, duration: 0 });
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [nodesInitialized, flowKey, minReadableZoom, focusCenter, fitView, getZoom, setCenter]);

  return null;
}

export interface WorkflowGraphProps {
  workflow: WorkflowDefinition;
  formSchema?: FormSchema;
  selectedNodeId?: string | null;
  onNodeSelect?: (nodeId: string) => void;
  errorNodeIds?: Iterable<string>;
  statusByNode?: Record<string, WorkflowNodeStatus>;
  nodeHints?: Record<string, string>;
  takenBranches?: Record<string, "yes" | "no">;
  className?: string;
  ariaLabel?: string;
  minReadableZoom?: number;
  focusNodeIds?: string[];
}

function buildSubtitle(
  node: WorkflowNode,
  workflow: WorkflowDefinition,
  formSchema: FormSchema | undefined,
  nodeHints: Record<string, string> | undefined,
): string | undefined {
  const hint = nodeHints?.[node.id];
  if (hint) return hint;
  if (node.type === "approval") return "Validation humaine";
  if (node.type === "condition") {
    if (!formSchema) return `${node.rules.length} règle${node.rules.length > 1 ? "s" : ""}`;
    const fields = new Map(formSchema.fields.map((field) => [field.id, field]));
    return node.rules
      .map((rule) => {
        const field = fields.get(rule.fieldId);
        return field ? describeRule(rule, field) : "Champ introuvable";
      })
      .join(" et ");
  }
  if (node.type === "fork") {
    const count = workflow.edges.filter((edge) => edge.from === node.id).length;
    return `${count || "Plusieurs"} branche${count > 1 ? "s" : ""} en parallèle`;
  }
  if (node.type === "join") return "Attend toutes les branches";
  if (node.type === "start") return "Création de la demande";
  return node.outcome === "approved" ? "Parcours validé" : "Fin du parcours";
}

export function WorkflowGraph({
  workflow,
  formSchema,
  selectedNodeId,
  onNodeSelect,
  errorNodeIds,
  statusByNode,
  nodeHints,
  takenBranches,
  className,
  ariaLabel = "Représentation visuelle du circuit de validation",
  minReadableZoom = 0.72,
  focusNodeIds,
}: WorkflowGraphProps) {
  const errors = useMemo(() => new Set(errorNodeIds ?? []), [errorNodeIds]);
  const positions = useMemo(() => layoutWorkflow(workflow), [workflow]);
  const nodeIds = useMemo(() => new Set(workflow.nodes.map((node) => node.id)), [workflow.nodes]);
  const nodeById = useMemo(
    () => new Map(workflow.nodes.map((node) => [node.id, node])),
    [workflow.nodes],
  );

  const flowNodes = useMemo<FlowNode[]>(
    () =>
      workflow.nodes.map((node) => {
        const size = nodeSize(node);
        return {
          id: node.id,
          type: "flow",
          position: positions.get(node.id) ?? { x: 0, y: 0 },
          style: { width: size.width },
          draggable: false,
          connectable: false,
          selectable: false,
          data: {
            node,
            subtitle: buildSubtitle(node, workflow, formSchema, nodeHints),
            status: statusByNode?.[node.id],
            hasError: errors.has(node.id),
            selected: selectedNodeId === node.id,
            interactive: Boolean(onNodeSelect),
            onSelect: onNodeSelect,
          },
        };
      }),
    [
      workflow,
      positions,
      formSchema,
      nodeHints,
      statusByNode,
      errors,
      selectedNodeId,
      onNodeSelect,
    ],
  );

  const flowEdges = useMemo<Edge[]>(
    () =>
      workflow.edges
        .filter((edge) => nodeIds.has(edge.from) && nodeIds.has(edge.to))
        .map((edge) => {
          const source = nodeById.get(edge.from);
          const isCondition = source?.type === "condition";
          const taken = takenBranches?.[edge.from];
          const active = isCondition && taken !== undefined && taken === edge.branch;
          const dimmed = isCondition && taken !== undefined && taken !== edge.branch;
          const stroke = active ? "#2d654d" : dimmed ? "#d3ccbd" : "#9aa8a0";
          return {
            id: edge.id,
            source: edge.from,
            target: edge.to,
            type: "smoothstep",
            label: isCondition ? (edge.branch === "yes" ? "Oui" : "Non") : undefined,
            style: {
              stroke,
              strokeWidth: active ? 2.4 : 1.7,
              strokeDasharray: dimmed ? "5 5" : undefined,
            },
            labelStyle: { fill: active ? "#1f4d3a" : "#4b5a52", fontWeight: 700, fontSize: 11 },
            labelBgStyle: { fill: "#fffdf9" },
            labelBgPadding: [5, 3] as [number, number],
            labelBgBorderRadius: 6,
            markerEnd: { type: MarkerType.ArrowClosed, width: 16, height: 16, color: stroke },
          };
        }),
    [workflow.edges, nodeById, nodeIds, takenBranches],
  );

  const flowKey = useMemo(
    () =>
      workflow.nodes.map((node) => node.id).join("|") +
      "::" +
      workflow.edges
        .map((edge) => `${edge.id}:${edge.from}:${edge.to}:${edge.branch ?? ""}`)
        .join("|"),
    [workflow],
  );

  const focusCenter = useMemo(() => {
    const centerOf = (nodeId: string) => {
      const node = workflow.nodes.find((item) => item.id === nodeId);
      const position = positions.get(nodeId);
      if (!node || !position) return null;
      const size = nodeSize(node);
      return { x: position.x + size.width / 2, y: position.y + size.height / 2 };
    };
    for (const nodeId of focusNodeIds ?? []) {
      const center = centerOf(nodeId);
      if (center) return center;
    }
    const start = workflow.nodes.find((node) => node.type === "start") ?? workflow.nodes[0];
    return start ? centerOf(start.id) : null;
  }, [workflow.nodes, positions, focusNodeIds]);

  if (workflow.nodes.length === 0) {
    return (
      <div
        className={cn(
          "flex items-center justify-center rounded-2xl border border-dashed border-line-strong bg-cream/60 p-8 text-center text-sm text-muted",
          className ?? "h-[420px]",
        )}
      >
        Aucune étape dans le circuit pour le moment.
      </div>
    );
  }

  return (
    <div
      className={cn(
        "relative w-full overflow-hidden rounded-2xl border border-line bg-cream/70",
        className ?? "h-[440px]",
      )}
      role="region"
      aria-label={ariaLabel}
    >
      <div className="pointer-events-none absolute left-3 top-3 z-10 hidden rounded-lg border border-line/80 bg-surface/85 px-2.5 py-1 text-[11px] font-medium text-muted shadow-sm backdrop-blur-sm sm:block">
        Glissez pour explorer · zoomez avec + / −
      </div>
      <ReactFlowProvider key={flowKey}>
        <ReactFlow
          nodes={flowNodes}
          edges={flowEdges}
          nodeTypes={nodeTypes}
          minZoom={0.2}
          maxZoom={1.6}
          nodesDraggable={false}
          nodesConnectable={false}
          elementsSelectable={false}
          zoomOnScroll={false}
          zoomOnDoubleClick={false}
          panOnScroll={false}
          preventScrolling={false}
          onNodeClick={onNodeSelect ? (_event, node) => onNodeSelect(node.id) : undefined}
        >
          <ViewportController
            flowKey={flowKey}
            minReadableZoom={minReadableZoom}
            focusCenter={focusCenter}
          />
          <Background variant={BackgroundVariant.Dots} gap={18} size={1.1} color="#d5cfc1" />
          <MiniMap
            position="bottom-left"
            pannable
            zoomable
            className="!hidden !overflow-hidden !rounded-xl !border !border-line !bg-surface/95 !shadow-card sm:!block"
            style={{ width: 128, height: 72 }}
            maskColor="rgba(244, 241, 233, 0.76)"
            nodeStrokeWidth={2}
            nodeBorderRadius={4}
            nodeColor={(node) => {
              const data = node.data as FlowNodeData;
              if (data.status === "current") return "#f59e0b";
              if (data.status === "refused") return "#b4473a";
              if (data.status === "done") return "#438063";
              return "#b9c7bf";
            }}
          />
          <Controls showInteractive={false} position="bottom-right" />
        </ReactFlow>
      </ReactFlowProvider>
    </div>
  );
}
