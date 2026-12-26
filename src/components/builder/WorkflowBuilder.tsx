import {
  CircleAlert,
  CircleX,
  Flag,
  GitBranch,
  Merge,
  Play,
  Plus,
  Split,
  Trash2,
  TriangleAlert,
  UserCheck,
} from "lucide-react";
import { useId, useMemo, useState } from "react";
import type { RoleDTO } from "@shared/api";
import {
  FIELD_TYPE_LABELS,
  OPERATORS_BY_FIELD_TYPE,
  OPERATOR_LABELS,
  describeAssignee,
  nodeDisplayLabel,
  nodeTypeLabel,
  operatorNeedsValue,
} from "@shared/labels";
import {
  LIMITS,
  type AssigneeRule,
  type ConditionRule,
  type FormField,
  type FormSchema,
  type WorkflowDefinition,
  type WorkflowNode,
} from "@shared/schemas";
import { describeRule } from "@shared/workflow/conditions";
import { validateWorkflow } from "@shared/workflow/validate";
import { WorkflowGraph } from "@/components/workflow/WorkflowGraph";
import {
  Alert,
  Badge,
  Button,
  Card,
  ConfirmDialog,
  Field,
  Input,
  Select,
  Textarea,
} from "@/components/ui";
import { cn, newId } from "@/lib/utils";

interface MemberOption {
  id: string;
  name: string;
}

export interface WorkflowBuilderProps {
  workflow: WorkflowDefinition;
  formSchema: FormSchema;
  onChange: (workflow: WorkflowDefinition) => void;
  readOnly?: boolean;
  members: MemberOption[];
  roles: RoleDTO[];
  onSimulate: () => void;
}

function makeId(prefix: string, existing: Iterable<string>): string {
  const taken = new Set(existing);
  for (;;) {
    const id = newId(prefix);
    if (!taken.has(id)) return id;
  }
}

function conditionFields(formSchema: FormSchema): FormField[] {
  return formSchema.fields.filter((field) => field.type !== "file");
}

function makeRule(fields: FormField[], existingIds: Iterable<string>): ConditionRule {
  const field = fields[0]!;
  const operator = OPERATORS_BY_FIELD_TYPE[field.type][0]!;
  let value: ConditionRule["value"];
  if (field.type === "select") value = field.options[0] ?? "";
  else if (field.type === "short_text" || field.type === "long_text" || field.type === "date")
    value = "";
  return {
    id: makeId("regle", existingIds),
    fieldId: field.id,
    operator,
    ...(value !== undefined ? { value } : {}),
  };
}

function initialValueFor(field: FormField): ConditionRule["value"] {
  if (field.type === "select") return field.options[0] ?? "";
  if (field.type === "short_text" || field.type === "long_text" || field.type === "date") return "";
  return undefined;
}

function RuleEditor({
  rule,
  index,
  fields,
  allRules,
  readOnly,
  onChange,
  onRemove,
}: {
  rule: ConditionRule;
  index: number;
  fields: FormField[];
  allRules: ConditionRule[];
  readOnly: boolean;
  onChange: (rule: ConditionRule) => void;
  onRemove: () => void;
}) {
  const field = fields.find((item) => item.id === rule.fieldId);
  const operators = field ? OPERATORS_BY_FIELD_TYPE[field.type] : [];
  const needsValue = operatorNeedsValue(rule.operator);

  function changeField(fieldId: string) {
    const nextField = fields.find((item) => item.id === fieldId);
    if (!nextField) return;
    const operator = OPERATORS_BY_FIELD_TYPE[nextField.type][0]!;
    onChange({
      ...rule,
      fieldId,
      operator,
      value: initialValueFor(nextField),
    });
  }

  function changeOperator(operator: ConditionRule["operator"]) {
    if (!field) return;
    if (!operatorNeedsValue(operator)) {
      onChange({ ...rule, operator, value: undefined });
    } else if (rule.value === undefined || typeof rule.value === "boolean") {
      onChange({ ...rule, operator, value: initialValueFor(field) });
    } else {
      onChange({ ...rule, operator });
    }
  }

  const preview = field && operators.includes(rule.operator) ? describeRule(rule, field) : null;

  return (
    <div className="rounded-xl border border-line bg-cream/50 p-3">
      <div className="mb-2.5 flex items-center justify-between gap-2">
        <span className="text-[11.5px] font-bold uppercase tracking-[0.1em] text-muted">
          {index === 0 ? "Si" : "Et si"}
        </span>
        {!readOnly ? (
          <button
            type="button"
            onClick={onRemove}
            disabled={allRules.length <= 1}
            className="flex size-7 items-center justify-center rounded-lg text-muted transition hover:bg-brick-50 hover:text-brick-600 disabled:pointer-events-none disabled:opacity-30"
            aria-label={`Supprimer la règle ${index + 1}`}
          >
            <Trash2 className="size-3.5" aria-hidden />
          </button>
        ) : null}
      </div>
      <div className="space-y-2">
        <Select
          aria-label={`Champ de la règle ${index + 1}`}
          value={field ? rule.fieldId : ""}
          disabled={readOnly || fields.length === 0}
          onChange={(event) => changeField(event.target.value)}
          className="h-10 text-[13px]"
        >
          {!field ? <option value="">Champ supprimé — à remplacer</option> : null}
          {fields.map((item) => (
            <option key={item.id} value={item.id}>
              {item.label} · {FIELD_TYPE_LABELS[item.type]}
            </option>
          ))}
        </Select>
        <div className="space-y-2">
          <Select
            aria-label={`Opérateur de la règle ${index + 1}`}
            value={field && operators.includes(rule.operator) ? rule.operator : ""}
            disabled={readOnly || !field}
            onChange={(event) => changeOperator(event.target.value as ConditionRule["operator"])}
            className="h-10 text-[13px]"
          >
            {!field || !operators.includes(rule.operator) ? (
              <option value="">Opérateur…</option>
            ) : null}
            {operators.map((operator) => (
              <option key={operator} value={operator}>
                {OPERATOR_LABELS[operator]}
              </option>
            ))}
          </Select>
          {field && needsValue && operators.includes(rule.operator) ? (
            field.type === "number" || field.type === "amount" ? (
              <Input
                aria-label={`Valeur de la règle ${index + 1}`}
                type="number"
                step="any"
                value={typeof rule.value === "number" ? String(rule.value) : ""}
                disabled={readOnly}
                placeholder={field.type === "amount" ? "Montant en Ar" : "Valeur"}
                onChange={(event) => {
                  const raw = event.target.value;
                  if (raw === "") {
                    onChange({ ...rule, value: undefined });
                    return;
                  }
                  const parsed = Number(raw);
                  if (Number.isFinite(parsed)) onChange({ ...rule, value: parsed });
                }}
                className="h-10 text-[13px]"
              />
            ) : field.type === "date" ? (
              <Input
                aria-label={`Valeur de la règle ${index + 1}`}
                type="date"
                value={typeof rule.value === "string" ? rule.value : ""}
                disabled={readOnly}
                onChange={(event) => onChange({ ...rule, value: event.target.value || undefined })}
                className="h-10 text-[13px]"
              />
            ) : field.type === "select" ? (
              <Select
                aria-label={`Valeur de la règle ${index + 1}`}
                value={typeof rule.value === "string" ? rule.value : ""}
                disabled={readOnly}
                onChange={(event) => onChange({ ...rule, value: event.target.value || undefined })}
                className="h-10 text-[13px]"
              >
                <option value="">Choisir…</option>
                {field.options.map((option) => (
                  <option key={option} value={option}>
                    {option}
                  </option>
                ))}
              </Select>
            ) : (
              <Input
                aria-label={`Valeur de la règle ${index + 1}`}
                type="text"
                value={typeof rule.value === "string" ? rule.value : ""}
                disabled={readOnly}
                maxLength={500}
                placeholder="Texte à comparer"
                onChange={(event) => onChange({ ...rule, value: event.target.value || undefined })}
                className="h-10 text-[13px]"
              />
            )
          ) : (
            <div className="flex h-10 items-center rounded-xl border border-dashed border-line px-3 text-[12px] text-muted">
              {field && !needsValue && operators.includes(rule.operator)
                ? rule.operator === "is_true"
                  ? "La case doit être cochée"
                  : "La case ne doit pas être cochée"
                : "Aucune valeur nécessaire"}
            </div>
          )}
        </div>
        {preview ? (
          <p className="text-[11.5px] leading-snug text-muted">Lecture : « {preview} »</p>
        ) : null}
      </div>
    </div>
  );
}

const ASSIGNEE_MODES: Array<{ value: AssigneeRule["type"]; label: string }> = [
  { value: "member", label: "Collaborateur" },
  { value: "role", label: "Rôle" },
  { value: "requester_manager", label: "Responsable du demandeur" },
];

function NodeOutputSelect({
  label,
  value,
  options,
  excludeId,
  disabled,
  onChange,
}: {
  label: string;
  value: string;
  options: WorkflowNode[];
  excludeId: string;
  disabled?: boolean;
  onChange: (targetId: string) => void;
}) {
  const selectId = useId();
  return (
    <div>
      <label htmlFor={selectId} className="mb-1.5 block text-[13px] font-semibold text-ink">
        {label}
      </label>
      <Select
        id={selectId}
        value={value}
        disabled={disabled}
        onChange={(event) => onChange(event.target.value)}
        className="h-10 text-[13px]"
      >
        <option value="">— Choisir une étape —</option>
        {options
          .filter((node) => node.id !== excludeId)
          .map((node) => (
            <option key={node.id} value={node.id}>
              {nodeDisplayLabel(node)} · {nodeTypeLabel(node)}
            </option>
          ))}
      </Select>
    </div>
  );
}

export function WorkflowBuilder({
  workflow,
  formSchema,
  onChange,
  readOnly = false,
  members,
  roles,
  onSimulate,
}: WorkflowBuilderProps) {
  const [selectedId, setSelectedId] = useState<string | null>(
    workflow.nodes.find((node) => node.type === "start")?.id ?? workflow.nodes[0]?.id ?? null,
  );
  const [deleteOpen, setDeleteOpen] = useState(false);

  const issues = useMemo(() => validateWorkflow(workflow, formSchema), [workflow, formSchema]);
  const errorNodeIds = useMemo(
    () =>
      new Set(
        issues
          .filter((issue) => issue.level === "error" && issue.nodeId)
          .map((issue) => issue.nodeId!),
      ),
    [issues],
  );
  const errors = issues.filter((issue) => issue.level === "error");
  const warnings = issues.filter((issue) => issue.level === "warning");
  const selectedNode =
    workflow.nodes.find((node) => node.id === selectedId) ??
    workflow.nodes.find((node) => node.type === "start") ??
    workflow.nodes[0] ??
    null;
  const canAddCondition = conditionFields(formSchema).length > 0;
  const memberNames = useMemo(
    () => new Map(members.map((member) => [member.id, member.name])),
    [members],
  );
  const roleNames = useMemo(() => new Map(roles.map((role) => [role.id, role.name])), [roles]);

  const nodeHints = useMemo(() => {
    const hints: Record<string, string> = {};
    for (const node of workflow.nodes) {
      if (node.type === "approval") {
        hints[node.id] = describeAssignee(node.assignee, {
          memberName: memberNames.get(
            node.assignee.type === "member" ? node.assignee.membershipId : "",
          ),
          roleName: roleNames.get(node.assignee.type === "role" ? node.assignee.roleId : ""),
        });
      } else if (node.type === "condition") {
        hints[node.id] = node.rules
          .map((rule) => {
            const field = formSchema.fields.find((item) => item.id === rule.fieldId);
            return field ? describeRule(rule, field) : "Champ introuvable";
          })
          .join(" et ");
      }
    }
    return hints;
  }, [workflow.nodes, formSchema.fields, memberNames, roleNames]);

  function updateNode(updated: WorkflowNode) {
    onChange({
      ...workflow,
      nodes: workflow.nodes.map((node) => (node.id === updated.id ? updated : node)),
    });
  }

  function setSingleOutgoing(nodeId: string, targetId: string) {
    const edges = workflow.edges.filter((edge) => edge.from !== nodeId);
    if (targetId) {
      edges.push({
        id: makeId("lien", [
          ...workflow.edges.map((edge) => edge.id),
          ...workflow.nodes.map((node) => node.id),
        ]),
        from: nodeId,
        to: targetId,
      });
    }
    onChange({ ...workflow, edges });
  }

  function setConditionOutgoing(nodeId: string, branch: "yes" | "no", targetId: string) {
    const edges = workflow.edges.filter(
      (edge) => !(edge.from === nodeId && edge.branch === branch),
    );
    if (targetId) {
      edges.push({
        id: makeId(
          "lien",
          workflow.edges.map((edge) => edge.id),
        ),
        from: nodeId,
        to: targetId,
        branch,
      });
    }
    onChange({ ...workflow, edges });
  }

  function addNode(type: WorkflowNode["type"], outcome: "approved" | "refused" = "approved") {
    if (readOnly || type === "start") return;
    const prefix =
      type === "end"
        ? outcome === "approved"
          ? "fin"
          : "refus"
        : type === "fork"
          ? "parallele"
          : type === "join"
            ? "regroupement"
            : type === "approval"
              ? "validation"
              : "condition";
    const id = makeId(
      prefix,
      workflow.nodes.map((node) => node.id),
    );
    let node: WorkflowNode;
    if (type === "approval") {
      node = { id, type: "approval", label: "Validation", assignee: { type: "requester_manager" } };
    } else if (type === "condition") {
      const fields = conditionFields(formSchema);
      if (fields.length === 0) return;
      node = { id, type: "condition", rules: [makeRule(fields, [])] };
    } else if (type === "fork") {
      node = { id, type: "fork" };
    } else if (type === "join") {
      node = { id, type: "join" };
    } else {
      node = { id, type: "end", outcome };
    }
    onChange({ ...workflow, nodes: [...workflow.nodes, node] });
    setSelectedId(id);
  }

  function addForkBranch(forkId: string, branchCount: number) {
    const nodeIds = workflow.nodes.map((node) => node.id);
    const approvalId = makeId("validation", nodeIds);
    const node: WorkflowNode = {
      id: approvalId,
      type: "approval",
      label: `Validation ${branchCount + 1}`,
      assignee: { type: "requester_manager" },
    };
    const edge = {
      id: makeId("lien", [...workflow.edges.map((item) => item.id), ...nodeIds]),
      from: forkId,
      to: approvalId,
    };
    onChange({ ...workflow, nodes: [...workflow.nodes, node], edges: [...workflow.edges, edge] });
    setSelectedId(approvalId);
  }

  function deleteNode(nodeId: string) {
    const remaining = workflow.nodes.filter((node) => node.id !== nodeId);
    const edges = workflow.edges.filter((edge) => edge.from !== nodeId && edge.to !== nodeId);
    onChange({ nodes: remaining, edges });
    const start = remaining.find((node) => node.type === "start");
    setSelectedId(start?.id ?? remaining[0]?.id ?? null);
    setDeleteOpen(false);
  }

  function updateEdgeTarget(edgeId: string, targetId: string) {
    onChange({
      ...workflow,
      edges: workflow.edges.map((edge) => (edge.id === edgeId ? { ...edge, to: targetId } : edge)),
    });
  }

  function removeEdge(edgeId: string) {
    onChange({ ...workflow, edges: workflow.edges.filter((edge) => edge.id !== edgeId) });
  }

  const palette: Array<{
    type: WorkflowNode["type"];
    outcome?: "approved" | "refused";
    label: string;
    icon: typeof UserCheck;
    disabled?: boolean;
    title?: string;
  }> = [
    { type: "approval", label: "Validation", icon: UserCheck },
    {
      type: "condition",
      label: "Condition",
      icon: GitBranch,
      disabled: !canAddCondition,
      title: canAddCondition
        ? undefined
        : "Ajoutez d’abord un champ au formulaire (hors pièce jointe)",
    },
    { type: "fork", label: "Parallèle", icon: Split },
    { type: "join", label: "Regroupement", icon: Merge },
    { type: "end", outcome: "approved", label: "Fin approuvée", icon: Flag },
    { type: "end", outcome: "refused", label: "Fin refusée", icon: CircleX },
  ];

  return (
    <div className="space-y-5">
      <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_360px]">
        <div className="min-w-0 space-y-4">
          {!readOnly ? (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-line bg-surface px-4 py-3 shadow-card">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="mr-1 text-[12px] font-bold uppercase tracking-[0.1em] text-muted">
                  Ajouter
                </span>
                {palette.map((item) => {
                  const Icon = item.icon;
                  return (
                    <Button
                      key={`${item.type}-${item.outcome ?? ""}`}
                      variant="secondary"
                      size="sm"
                      icon={Icon}
                      disabled={item.disabled}
                      title={item.title}
                      onClick={() => addNode(item.type, item.outcome)}
                    >
                      {item.label}
                    </Button>
                  );
                })}
              </div>
              <Button variant="subtle" size="sm" icon={Play} onClick={onSimulate}>
                Simuler le circuit
              </Button>
            </div>
          ) : (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-line bg-surface px-4 py-3 shadow-card">
              <p className="text-[12.5px] text-muted">
                Lecture seule : seuls les administrateurs peuvent modifier le circuit.
              </p>
              <Button variant="secondary" size="sm" icon={Play} onClick={onSimulate}>
                Simuler le circuit
              </Button>
            </div>
          )}

          <WorkflowGraph
            workflow={workflow}
            formSchema={formSchema}
            selectedNodeId={readOnly ? null : (selectedNode?.id ?? null)}
            onNodeSelect={readOnly ? undefined : setSelectedId}
            errorNodeIds={errorNodeIds}
            nodeHints={nodeHints}
            className="h-[460px] sm:h-[540px]"
            ariaLabel="Éditeur visuel du circuit de validation. Sélectionnez une étape dans la liste à droite pour la modifier."
          />

          <div
            className={cn(
              "rounded-2xl border px-4 py-3.5 shadow-card",
              errors.length > 0
                ? "border-brick-200 bg-brick-50/50"
                : "border-forest-200 bg-forest-50/60",
            )}
          >
            {issues.length === 0 ? (
              <p className="flex items-center gap-2 text-[13px] font-semibold text-forest-800">
                <span
                  className="flex size-5 items-center justify-center rounded-full bg-forest-700 text-[11px] text-cream"
                  aria-hidden
                >
                  ✓
                </span>
                Circuit cohérent : prêt à être enregistré et publié.
              </p>
            ) : (
              <>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-[13px] font-bold text-ink">
                    <CircleAlert className="size-4 text-brick-600" aria-hidden />
                    Contrôles du circuit
                  </div>
                  <div className="flex items-center gap-2 text-[11.5px] font-semibold">
                    {errors.length > 0 ? (
                      <span className="text-brick-700">
                        {errors.length} erreur{errors.length > 1 ? "s" : ""} bloquante
                        {errors.length > 1 ? "s" : ""}
                      </span>
                    ) : null}
                    {warnings.length > 0 ? (
                      <span className="text-amber-700">
                        {warnings.length} avertissement{warnings.length > 1 ? "s" : ""}
                      </span>
                    ) : null}
                  </div>
                </div>
                <ul className="mt-2.5 space-y-1.5">
                  {issues.map((issue, index) => (
                    <li key={`${issue.code}-${issue.nodeId ?? ""}-${index}`}>
                      {issue.nodeId ? (
                        <button
                          type="button"
                          onClick={() => setSelectedId(issue.nodeId!)}
                          className={cn(
                            "flex w-full items-start gap-2 rounded-lg px-2 py-1.5 text-left text-[12.5px] leading-relaxed transition hover:bg-surface/80",
                            issue.level === "error" ? "text-brick-700" : "text-amber-800",
                          )}
                        >
                          {issue.level === "error" ? (
                            <CircleAlert className="mt-0.5 size-3.5 shrink-0" aria-hidden />
                          ) : (
                            <TriangleAlert className="mt-0.5 size-3.5 shrink-0" aria-hidden />
                          )}
                          <span className="flex-1">{issue.message}</span>
                          <span className="shrink-0 text-[11px] font-semibold underline underline-offset-2 opacity-70">
                            Voir l’étape
                          </span>
                        </button>
                      ) : (
                        <div
                          className={cn(
                            "flex items-start gap-2 px-2 py-1.5 text-[12.5px] leading-relaxed",
                            issue.level === "error" ? "text-brick-700" : "text-amber-800",
                          )}
                        >
                          {issue.level === "error" ? (
                            <CircleAlert className="mt-0.5 size-3.5 shrink-0" aria-hidden />
                          ) : (
                            <TriangleAlert className="mt-0.5 size-3.5 shrink-0" aria-hidden />
                          )}
                          <span>{issue.message}</span>
                        </div>
                      )}
                    </li>
                  ))}
                </ul>
              </>
            )}
          </div>
        </div>

        <Card className="h-fit p-5">
          <div>
            <label
              htmlFor="builder-node-select"
              className="text-[11.5px] font-bold uppercase tracking-[0.12em] text-muted"
            >
              Étape sélectionnée
            </label>
            <Select
              id="builder-node-select"
              value={selectedNode?.id ?? ""}
              onChange={(event) => setSelectedId(event.target.value || null)}
              className="mt-1.5 h-10 text-[13px]"
            >
              {workflow.nodes.map((node) => (
                <option key={node.id} value={node.id}>
                  {nodeDisplayLabel(node)} · {nodeTypeLabel(node)}
                </option>
              ))}
            </Select>
          </div>

          {!selectedNode ? (
            <p className="mt-5 rounded-xl border border-dashed border-line px-3.5 py-5 text-center text-[13px] text-muted">
              Ajoutez une étape ou sélectionnez-en une sur le plan pour la configurer.
            </p>
          ) : (
            <div className="mt-5 space-y-4 border-t border-line pt-5">
              <div className="flex items-center justify-between gap-2">
                <h3 className="font-display text-[19px] font-semibold leading-tight text-ink">
                  {nodeTypeLabel(selectedNode)}
                </h3>
                {errorNodeIds.has(selectedNode.id) ? <Badge tone="red">À corriger</Badge> : null}
              </div>

              {selectedNode.type === "end" ? (
                <Alert
                  tone={selectedNode.outcome === "approved" ? "success" : "error"}
                  className="py-2.5 text-[12.5px]"
                >
                  {selectedNode.outcome === "approved"
                    ? "Les parcours qui atteignent cette fin sont approuvés."
                    : "Les parcours qui atteignent cette fin sont automatiquement refusés, sans validation."}
                </Alert>
              ) : null}

              <Field
                label={
                  selectedNode.type === "approval" ? "Libellé de l’étape" : "Libellé (facultatif)"
                }
                htmlFor="builder-node-label"
                error={
                  selectedNode.type === "approval" && selectedNode.label.trim() === ""
                    ? "Le libellé est obligatoire."
                    : undefined
                }
                required={selectedNode.type === "approval"}
              >
                <Input
                  id="builder-node-label"
                  value={selectedNode.label ?? ""}
                  disabled={readOnly}
                  maxLength={120}
                  placeholder={
                    selectedNode.type === "end"
                      ? selectedNode.outcome === "approved"
                        ? "Demande approuvée"
                        : "Demande refusée"
                      : selectedNode.type === "fork"
                        ? "Validations en parallèle"
                        : selectedNode.type === "join"
                          ? "Attendre les validations"
                          : selectedNode.type === "start"
                            ? "Soumission de la demande"
                            : "Ex. Validation du responsable"
                  }
                  onChange={(event) => {
                    const value = event.target.value;
                    const next = { ...selectedNode } as WorkflowNode;
                    next.label = value || undefined;
                    updateNode(next);
                  }}
                />
              </Field>

              {selectedNode.type === "approval" ? (
                <>
                  <Field
                    label="Consigne pour l’approbateur (facultatif)"
                    htmlFor="builder-node-description"
                    hint="Affichée dans la demande au moment de la décision."
                  >
                    <Textarea
                      id="builder-node-description"
                      value={selectedNode.description ?? ""}
                      disabled={readOnly}
                      maxLength={400}
                      rows={2}
                      placeholder="Ex. Vérifiez le devis et le budget disponible."
                      onChange={(event) =>
                        updateNode({
                          ...selectedNode,
                          description: event.target.value || undefined,
                        })
                      }
                    />
                  </Field>

                  <fieldset>
                    <legend className="text-[13px] font-semibold text-ink">
                      Attribuer l’étape à
                    </legend>
                    <div
                      className="mt-1.5 grid grid-cols-3 gap-1 rounded-xl bg-cream p-1"
                      role="radiogroup"
                      aria-label="Attribuer l’étape à"
                    >
                      {ASSIGNEE_MODES.map((mode) => {
                        const active = selectedNode.assignee.type === mode.value;
                        const disabled =
                          readOnly ||
                          (mode.value === "member" && members.length === 0 && !active) ||
                          (mode.value === "role" && roles.length === 0 && !active);
                        return (
                          <button
                            key={mode.value}
                            type="button"
                            role="radio"
                            aria-checked={active}
                            disabled={disabled}
                            title={
                              mode.value === "role" && roles.length === 0
                                ? "Créez d’abord un rôle dans Équipe"
                                : undefined
                            }
                            onClick={() => {
                              if (mode.value === "member") {
                                const first = members[0];
                                if (first)
                                  updateNode({
                                    ...selectedNode,
                                    assignee: { type: "member", membershipId: first.id },
                                  });
                              } else if (mode.value === "role") {
                                const first = roles[0];
                                if (first)
                                  updateNode({
                                    ...selectedNode,
                                    assignee: { type: "role", roleId: first.id },
                                  });
                              } else {
                                updateNode({
                                  ...selectedNode,
                                  assignee: { type: "requester_manager" },
                                });
                              }
                            }}
                            className={cn(
                              "rounded-lg px-1.5 py-1.5 text-[11.5px] font-semibold leading-tight transition",
                              active
                                ? "bg-surface text-ink shadow-[0_1px_3px_rgba(22,36,29,0.14)]"
                                : "text-muted hover:text-ink",
                              disabled && "cursor-not-allowed opacity-45",
                            )}
                          >
                            {mode.value === "requester_manager"
                              ? "Responsable du demandeur"
                              : mode.label}
                          </button>
                        );
                      })}
                    </div>
                    <div className="mt-2.5">
                      {selectedNode.assignee.type === "requester_manager" ? (
                        <p className="rounded-xl border border-line bg-cream/60 px-3.5 py-3 text-[12.5px] leading-relaxed text-muted">
                          L’étape est attribuée au responsable hiérarchique du demandeur, défini
                          dans la page Équipe. S’il est absent ou introuvable, la tâche est confiée
                          aux administrateurs.
                        </p>
                      ) : selectedNode.assignee.type === "role" ? (
                        <Select
                          aria-label="Rôle attributaire"
                          value={selectedNode.assignee.roleId}
                          disabled={readOnly}
                          onChange={(event) =>
                            updateNode({
                              ...selectedNode,
                              assignee: { type: "role", roleId: event.target.value },
                            })
                          }
                          className="h-10 text-[13px]"
                        >
                          {!roleNames.has(selectedNode.assignee.roleId) ? (
                            <option value={selectedNode.assignee.roleId}>
                              Rôle introuvable ou archivé
                            </option>
                          ) : null}
                          {roles.map((role) => (
                            <option key={role.id} value={role.id}>
                              {role.name} ({role.memberCount} membre
                              {role.memberCount > 1 ? "s" : ""})
                            </option>
                          ))}
                        </Select>
                      ) : (
                        <Select
                          aria-label="Collaborateur attributaire"
                          value={selectedNode.assignee.membershipId}
                          disabled={readOnly}
                          onChange={(event) =>
                            updateNode({
                              ...selectedNode,
                              assignee: { type: "member", membershipId: event.target.value },
                            })
                          }
                          className="h-10 text-[13px]"
                        >
                          {!memberNames.has(selectedNode.assignee.membershipId) ? (
                            <option value={selectedNode.assignee.membershipId}>
                              Collaborateur introuvable ou désactivé
                            </option>
                          ) : null}
                          {members.map((member) => (
                            <option key={member.id} value={member.id}>
                              {member.name}
                            </option>
                          ))}
                        </Select>
                      )}
                      {selectedNode.assignee.type === "role" ? (
                        <p className="mt-1.5 text-[12px] leading-relaxed text-muted">
                          Le premier membre actif du rôle qui décide l’emporte ; les autres sont
                          informés.
                        </p>
                      ) : null}
                    </div>
                  </fieldset>

                  <NodeOutputSelect
                    label="Étape suivante"
                    value={workflow.edges.find((edge) => edge.from === selectedNode.id)?.to ?? ""}
                    options={workflow.nodes}
                    excludeId={selectedNode.id}
                    disabled={readOnly}
                    onChange={(targetId) => setSingleOutgoing(selectedNode.id, targetId)}
                  />
                </>
              ) : null}

              {selectedNode.type === "start" ? (
                <NodeOutputSelect
                  label="Première étape"
                  value={workflow.edges.find((edge) => edge.from === selectedNode.id)?.to ?? ""}
                  options={workflow.nodes}
                  excludeId={selectedNode.id}
                  disabled={readOnly}
                  onChange={(targetId) => setSingleOutgoing(selectedNode.id, targetId)}
                />
              ) : null}

              {selectedNode.type === "join" ? (
                <>
                  <p className="rounded-xl border border-line bg-cream/60 px-3.5 py-3 text-[12.5px] leading-relaxed text-muted">
                    Le regroupement attend la fin de toutes les branches issues de la même
                    répartition parallèle avant de poursuivre. Un refus dans une branche arrête
                    immédiatement toute la demande.
                  </p>
                  <NodeOutputSelect
                    label="Étape suivante"
                    value={workflow.edges.find((edge) => edge.from === selectedNode.id)?.to ?? ""}
                    options={workflow.nodes}
                    excludeId={selectedNode.id}
                    disabled={readOnly}
                    onChange={(targetId) => setSingleOutgoing(selectedNode.id, targetId)}
                  />
                </>
              ) : null}

              {selectedNode.type === "condition" ? (
                <>
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[13px] font-semibold text-ink">Règles évaluées</span>
                      <span className="text-[11.5px] text-muted">
                        Toutes doivent être remplies (ET)
                      </span>
                    </div>
                    <div className="mt-2 space-y-2">
                      {selectedNode.rules.map((rule, index) => (
                        <RuleEditor
                          key={rule.id}
                          rule={rule}
                          index={index}
                          fields={conditionFields(formSchema)}
                          allRules={selectedNode.rules}
                          readOnly={readOnly}
                          onChange={(updated) =>
                            updateNode({
                              ...selectedNode,
                              rules: selectedNode.rules.map((item) =>
                                item.id === updated.id ? updated : item,
                              ),
                            })
                          }
                          onRemove={() =>
                            updateNode({
                              ...selectedNode,
                              rules: selectedNode.rules.filter((item) => item.id !== rule.id),
                            })
                          }
                        />
                      ))}
                    </div>
                    {!readOnly ? (
                      <Button
                        variant="secondary"
                        size="sm"
                        icon={Plus}
                        className="mt-2"
                        disabled={
                          selectedNode.rules.length >= LIMITS.conditionRules || !canAddCondition
                        }
                        onClick={() => {
                          const fields = conditionFields(formSchema);
                          if (fields.length === 0) return;
                          updateNode({
                            ...selectedNode,
                            rules: [
                              ...selectedNode.rules,
                              makeRule(
                                fields,
                                selectedNode.rules.map((rule) => rule.id),
                              ),
                            ],
                          });
                        }}
                      >
                        Ajouter une règle
                      </Button>
                    ) : null}
                  </div>

                  <div className="space-y-3 border-t border-line pt-4">
                    <NodeOutputSelect
                      label="Si la condition est remplie (Oui) →"
                      value={
                        workflow.edges.find(
                          (edge) => edge.from === selectedNode.id && edge.branch === "yes",
                        )?.to ?? ""
                      }
                      options={workflow.nodes}
                      excludeId={selectedNode.id}
                      disabled={readOnly}
                      onChange={(targetId) =>
                        setConditionOutgoing(selectedNode.id, "yes", targetId)
                      }
                    />
                    <NodeOutputSelect
                      label="Sinon (Non) →"
                      value={
                        workflow.edges.find(
                          (edge) => edge.from === selectedNode.id && edge.branch === "no",
                        )?.to ?? ""
                      }
                      options={workflow.nodes}
                      excludeId={selectedNode.id}
                      disabled={readOnly}
                      onChange={(targetId) => setConditionOutgoing(selectedNode.id, "no", targetId)}
                    />
                  </div>
                </>
              ) : null}

              {selectedNode.type === "fork" ? (
                <ForkEditor
                  node={selectedNode}
                  workflow={workflow}
                  selectedId={selectedId}
                  readOnly={readOnly}
                  onAddBranch={(count) => addForkBranch(selectedNode.id, count)}
                  onUpdateEdge={updateEdgeTarget}
                  onRemoveEdge={removeEdge}
                />
              ) : null}

              {selectedNode.type !== "start" && !readOnly ? (
                <div className="border-t border-line pt-4">
                  <Button
                    variant="danger-ghost"
                    size="sm"
                    icon={Trash2}
                    onClick={() => setDeleteOpen(true)}
                  >
                    Supprimer l’étape
                  </Button>
                </div>
              ) : null}
            </div>
          )}
        </Card>
      </div>

      <ConfirmDialog
        open={deleteOpen}
        onOpenChange={setDeleteOpen}
        tone="danger"
        title="Supprimer cette étape ?"
        description="L’étape et les liens qui y aboutissent ou qui en partent seront retirés du circuit. Les étapes qui n’étaient reliées qu’à elle devront être reconnectées."
        confirmLabel="Supprimer l’étape"
        onConfirm={() => {
          if (selectedNode && selectedNode.type !== "start") deleteNode(selectedNode.id);
        }}
      />
    </div>
  );
}

function ForkEditor({
  node,
  workflow,
  readOnly,
  onAddBranch,
  onUpdateEdge,
  onRemoveEdge,
}: {
  node: Extract<WorkflowNode, { type: "fork" }>;
  workflow: WorkflowDefinition;
  selectedId: string | null;
  readOnly: boolean;
  onAddBranch: (count: number) => void;
  onUpdateEdge: (edgeId: string, targetId: string) => void;
  onRemoveEdge: (edgeId: string) => void;
}) {
  const branches = workflow.edges.filter((edge) => edge.from === node.id);
  const approvalNodes = workflow.nodes.filter((item) => item.type === "approval");

  return (
    <div>
      <div className="flex items-center justify-between gap-2">
        <span className="text-[13px] font-semibold text-ink">Branches parallèles</span>
        <span className="text-[11.5px] text-muted">{branches.length} / au moins 2</span>
      </div>
      <p className="mt-1 text-[12px] leading-relaxed text-muted">
        Chaque branche commence par une validation. Reliez ensuite la dernière validation de chaque
        branche au même regroupement, puis poursuivez le circuit après ce regroupement.
      </p>
      <div className="mt-3 space-y-2">
        {branches.map((edge, index) => {
          const known = approvalNodes.some((item) => item.id === edge.to);
          return (
            <div key={edge.id}>
              <label
                htmlFor={`fork-branch-${edge.id}`}
                className="mb-1 block text-[11.5px] font-semibold text-muted"
              >
                Branche {index + 1} · première validation
              </label>
              <div className="flex items-center gap-2">
                <Select
                  id={`fork-branch-${edge.id}`}
                  value={known ? edge.to : ""}
                  disabled={readOnly}
                  onChange={(event) => {
                    if (event.target.value) onUpdateEdge(edge.id, event.target.value);
                  }}
                  className="h-10 text-[13px]"
                >
                  {!known ? (
                    <option value="">{edge.to ? "Étape invalide à remplacer" : "Choisir…"}</option>
                  ) : null}
                  {approvalNodes.map((item) => (
                    <option key={item.id} value={item.id}>
                      {nodeDisplayLabel(item)}
                    </option>
                  ))}
                </Select>
                {!readOnly ? (
                  <button
                    type="button"
                    onClick={() => onRemoveEdge(edge.id)}
                    className="flex size-9 shrink-0 items-center justify-center rounded-lg text-muted transition hover:bg-brick-50 hover:text-brick-600"
                    aria-label={`Retirer la branche ${index + 1}`}
                  >
                    <Trash2 className="size-4" aria-hidden />
                  </button>
                ) : null}
              </div>
            </div>
          );
        })}
      </div>
      {!readOnly ? (
        <Button
          variant="secondary"
          size="sm"
          icon={Plus}
          className="mt-3"
          disabled={approvalNodes.length >= LIMITS.workflowNodes - 1}
          onClick={() => onAddBranch(branches.length)}
        >
          Ajouter une validation
        </Button>
      ) : null}
    </div>
  );
}
