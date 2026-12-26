import { BadgeCheck, BadgeX, Flag, GitBranch, Merge, Play, Split, UserCheck } from "lucide-react";
import { useMemo, useState } from "react";
import type { RoleDTO } from "@shared/api";
import { describeAssignee, nodeDisplayLabel } from "@shared/labels";
import type { FormAnswers, FormSchema, WorkflowDefinition } from "@shared/schemas";
import { getDefaultAnswers } from "@shared/form/validate";
import { simulateWorkflow, type SimulationResult } from "@shared/workflow/engine";
import { validateWorkflow } from "@shared/workflow/validate";
import { DynamicFields } from "@/components/forms/DynamicFields";
import { Alert, Badge, Button, Dialog, DialogContent, inputClass } from "@/components/ui";
import { cn } from "@/lib/utils";

interface MemberOption {
  id: string;
  name: string;
}

export interface SimulationDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  workflow: WorkflowDefinition;
  formSchema: FormSchema;
  members: MemberOption[];
  roles: RoleDTO[];
}

export function SimulationDialog({
  open,
  onOpenChange,
  workflow,
  formSchema,
  members,
  roles,
}: SimulationDialogProps) {
  const [values, setValues] = useState<FormAnswers>(() => getDefaultAnswers(formSchema));
  const [result, setResult] = useState<SimulationResult | null>(null);
  const [engineError, setEngineError] = useState<string | null>(null);

  const issues = useMemo(() => validateWorkflow(workflow, formSchema), [workflow, formSchema]);
  const errors = issues.filter((issue) => issue.level === "error");
  const memberNames = useMemo(
    () => new Map(members.map((member) => [member.id, member.name])),
    [members],
  );
  const roleNames = useMemo(() => new Map(roles.map((role) => [role.id, role.name])), [roles]);
  const nodeLabels = useMemo(
    () => new Map(workflow.nodes.map((node) => [node.id, nodeDisplayLabel(node)])),
    [workflow.nodes],
  );

  function updateValue(fieldId: string, value: unknown) {
    setValues((previous) => ({ ...previous, [fieldId]: value as FormAnswers[string] }));
    setResult(null);
    setEngineError(null);
  }

  function run() {
    setEngineError(null);
    try {
      setResult(simulateWorkflow(workflow, formSchema, values));
    } catch (error) {
      setResult(null);
      setEngineError(error instanceof Error ? error.message : "La simulation a échoué.");
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        title="Simuler le circuit"
        description="Testez le parcours avec des réponses d’exemple. Toutes les validations humaines sont supposées approuvées ; les refus automatiques sont pris en compte."
        size="xl"
        footer={
          <>
            <Button variant="secondary" onClick={() => onOpenChange(false)}>
              Fermer
            </Button>
            <Button icon={Play} onClick={run} disabled={errors.length > 0}>
              Lancer la simulation
            </Button>
          </>
        }
      >
        <div className="space-y-5">
          {errors.length > 0 ? (
            <Alert tone="error" title="Le circuit contient des erreurs à corriger">
              <ul className="mt-1 list-disc space-y-1 pl-4">
                {errors.slice(0, 6).map((issue, index) => (
                  <li key={`${issue.code}-${index}`}>{issue.message}</li>
                ))}
                {errors.length > 6 ? (
                  <li>
                    … et {errors.length - 6} autre{errors.length - 6 > 1 ? "s" : ""}.
                  </li>
                ) : null}
              </ul>
            </Alert>
          ) : null}

          <div className="grid gap-5 lg:grid-cols-2">
            <div>
              <h3 className="font-display text-[19px] font-semibold text-ink">
                Réponses d’exemple
              </h3>
              <p className="mt-0.5 text-[12.5px] leading-relaxed text-muted">
                Renseignez les réponses comme le ferait un demandeur pour voir le chemin obtenu.
              </p>
              <div className="mt-4 rounded-2xl border border-line bg-cream/40 p-4">
                {formSchema.fields.length === 0 ? (
                  <p className="text-[13px] text-muted">
                    Ce formulaire ne contient aucun champ : la simulation peut être lancée
                    directement.
                  </p>
                ) : (
                  <DynamicFields
                    fields={formSchema.fields}
                    values={values}
                    onChange={(fieldId, value) => updateValue(fieldId, value)}
                    idPrefix="sim"
                    fileSlot={() => (
                      <div
                        className={cn(
                          inputClass,
                          "flex items-center bg-paper text-[13px] text-muted",
                        )}
                      >
                        Pièce jointe ignorée pendant la simulation
                      </div>
                    )}
                  />
                )}
              </div>
            </div>

            <div>
              <h3 className="font-display text-[19px] font-semibold text-ink">Parcours obtenu</h3>
              <p className="mt-0.5 text-[12.5px] leading-relaxed text-muted">
                Les étapes s’affichent dans l’ordre où elles seraient activées.
              </p>
              <div className="mt-4 rounded-2xl border border-line bg-cream/40 p-4">
                {engineError ? (
                  <Alert tone="error">{engineError}</Alert>
                ) : !result ? (
                  <div className="flex min-h-[180px] flex-col items-center justify-center rounded-xl border border-dashed border-line-strong bg-surface/60 px-5 py-8 text-center">
                    <span className="flex size-10 items-center justify-center rounded-xl bg-forest-50 text-forest-700">
                      <Play className="size-4.5" aria-hidden />
                    </span>
                    <p className="mt-3 text-[13px] font-semibold text-ink">
                      Aucune simulation lancée
                    </p>
                    <p className="mt-1 max-w-xs text-[12.5px] leading-relaxed text-muted">
                      Renseignez les réponses à gauche puis cliquez sur « Lancer la simulation ».
                    </p>
                  </div>
                ) : (
                  <div>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-[12px] font-bold uppercase tracking-[0.1em] text-muted">
                        Résultat
                      </span>
                      {result.outcome === "approved" ? (
                        <Badge tone="green" dot>
                          <BadgeCheck className="size-3.5" aria-hidden />
                          Parcours approuvé
                        </Badge>
                      ) : (
                        <Badge tone="red" dot>
                          <BadgeX className="size-3.5" aria-hidden />
                          Parcours refusé
                        </Badge>
                      )}
                    </div>
                    <ol className="mt-4 space-y-2.5">
                      {result.steps.map((step, index) => {
                        if (step.kind === "approval") {
                          return (
                            <li
                              key={`approval-${index}`}
                              className="flex items-start gap-3 rounded-xl border border-line bg-surface px-3.5 py-3"
                            >
                              <span className="flex size-7 shrink-0 items-center justify-center rounded-lg bg-forest-50 text-forest-700">
                                <UserCheck className="size-3.5" aria-hidden />
                              </span>
                              <div className="min-w-0 flex-1">
                                <div className="text-[13px] font-bold leading-snug text-ink">
                                  {step.label}
                                </div>
                                <div className="mt-0.5 text-[12px] text-muted">
                                  {step.assignee
                                    ? describeAssignee(step.assignee, {
                                        memberName:
                                          step.assignee.type === "member"
                                            ? memberNames.get(step.assignee.membershipId)
                                            : undefined,
                                        roleName:
                                          step.assignee.type === "role"
                                            ? roleNames.get(step.assignee.roleId)
                                            : undefined,
                                      })
                                    : "Validation"}{" "}
                                  · supposée approuvée
                                </div>
                              </div>
                            </li>
                          );
                        }
                        const event = step.event!;
                        if (event.type === "condition_taken") {
                          return (
                            <li
                              key={`event-${index}`}
                              className="rounded-xl border border-ochre-200 bg-ochre-50/60 px-3.5 py-2.5"
                            >
                              <div className="flex items-center gap-2">
                                <GitBranch
                                  className="size-3.5 shrink-0 text-ochre-600"
                                  aria-hidden
                                />
                                <span className="text-[12.5px] font-bold text-ink">
                                  {nodeLabels.get(event.nodeId) ?? "Condition"}
                                </span>
                                <Badge
                                  tone={event.branch === "yes" ? "green" : "neutral"}
                                  className="ml-auto"
                                >
                                  {event.branch === "yes" ? "Oui" : "Non"}
                                </Badge>
                              </div>
                              <p className="mt-1 text-[12px] leading-relaxed text-ink-soft">
                                {event.summary}
                              </p>
                            </li>
                          );
                        }
                        if (event.type === "parallel_started") {
                          return (
                            <li
                              key={`event-${index}`}
                              className="flex items-center gap-2 rounded-xl border border-sky-200 bg-sky-50/70 px-3.5 py-2.5 text-[12.5px] text-sky-900"
                            >
                              <Split className="size-3.5 shrink-0" aria-hidden />
                              <span>
                                <strong className="font-bold">{event.label}</strong> ·{" "}
                                {event.branches} branches lancées en parallèle
                              </span>
                            </li>
                          );
                        }
                        if (event.type === "parallel_joined") {
                          return (
                            <li
                              key={`event-${index}`}
                              className="flex items-center gap-2 rounded-xl border border-forest-200 bg-forest-50/70 px-3.5 py-2.5 text-[12.5px] text-forest-900"
                            >
                              <Merge className="size-3.5 shrink-0" aria-hidden />
                              <span>
                                <strong className="font-bold">{event.label}</strong> · toutes les
                                branches se rejoignent
                              </span>
                            </li>
                          );
                        }
                        return (
                          <li
                            key={`event-${index}`}
                            className={cn(
                              "flex items-center gap-2 rounded-xl border px-3.5 py-2.5 text-[12.5px] font-semibold",
                              event.type === "end_refused"
                                ? "border-brick-200 bg-brick-50 text-brick-700"
                                : "border-forest-200 bg-forest-50 text-forest-800",
                            )}
                          >
                            <Flag className="size-3.5 shrink-0" aria-hidden />
                            {event.label}
                          </li>
                        );
                      })}
                    </ol>
                    <p className="mt-3 text-[11.5px] leading-relaxed text-muted">
                      Simulation indicative : lors d’une vraie demande, un refus à n’importe quelle
                      validation arrête le parcours et annule les branches en attente.
                    </p>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
