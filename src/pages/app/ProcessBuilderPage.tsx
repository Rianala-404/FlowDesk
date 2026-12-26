import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Archive,
  ArrowLeft,
  CircleAlert,
  Eye,
  FilePlus2,
  History,
  Layers,
  MoreHorizontal,
  Pencil,
  RotateCcw,
  Save,
  Send,
  Trash2,
  TriangleAlert,
  Workflow,
} from "lucide-react";
import { useEffect, useMemo, useState, type FormEvent } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import type { ProcessDetailDTO, VersionSummaryDTO } from "@shared/api";
import { formatDateTime } from "@shared/format";
import { VERSION_STATUS_LABELS } from "@shared/labels";
import {
  formSchemaSchema,
  workflowSchema,
  type FormAnswers,
  type FormSchema,
  type WorkflowDefinition,
} from "@shared/schemas";
import { getDefaultAnswers } from "@shared/form/validate";
import { validateWorkflow, type WorkflowIssue } from "@shared/workflow/validate";
import { FormBuilder } from "@/components/builder/FormBuilder";
import { SimulationDialog } from "@/components/builder/SimulationDialog";
import { WorkflowBuilder } from "@/components/builder/WorkflowBuilder";
import { DynamicFields } from "@/components/forms/DynamicFields";
import {
  Alert,
  Badge,
  Button,
  Card,
  ConfirmDialog,
  Dialog,
  DialogContent,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  EmptyState,
  Field,
  Input,
  Skeleton,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
  Textarea,
  VERSION_STATUS_TONES,
  inputClass,
} from "@/components/ui";
import { ApiError, apiFetch } from "@/lib/api";
import { useAuth, useAppBase } from "@/lib/auth";
import { toastApiError } from "@/lib/errors";
import { useTeam } from "@/lib/queries";
import { cn, timeAgo } from "@/lib/utils";
import { toast } from "sonner";

interface DraftState {
  versionId: string;
  versionNumber: number;
  formSchema: FormSchema;
  workflow: WorkflowDefinition;
  savedJson: string;
}

function jsonOf(formSchema: FormSchema, workflow: WorkflowDefinition): string {
  return JSON.stringify({ formSchema, workflow });
}

function FormPreviewDialog({
  formSchema,
  onClose,
}: {
  formSchema: FormSchema;
  onClose: () => void;
}) {
  const [values, setValues] = useState<FormAnswers>(() => getDefaultAnswers(formSchema));
  return (
    <Dialog open onOpenChange={(open) => (!open ? onClose() : undefined)}>
      <DialogContent
        title="Aperçu du formulaire"
        description="Voici ce que verra un collaborateur qui démarre une demande avec ce formulaire."
        size="lg"
        footer={
          <Button variant="secondary" onClick={onClose}>
            Fermer l’aperçu
          </Button>
        }
      >
        <div className="rounded-2xl border border-line bg-cream/40 p-5">
          {formSchema.fields.length === 0 ? (
            <p className="py-6 text-center text-[13px] text-muted">
              Ce formulaire ne contient encore aucun champ.
            </p>
          ) : (
            <DynamicFields
              fields={formSchema.fields}
              values={values}
              onChange={(fieldId, value) =>
                setValues((previous) => ({ ...previous, [fieldId]: value ?? null }))
              }
              idPrefix="preview"
              fileSlot={() => (
                <div
                  className={cn(inputClass, "flex items-center bg-paper text-[13px] text-muted")}
                >
                  <span className="inline-flex items-center gap-2">
                    <span className="size-1.5 rounded-full bg-muted" aria-hidden />
                    Aucun fichier sélectionné (aperçu)
                  </span>
                </div>
              )}
            />
          )}
        </div>
        <p className="mt-3 text-[12px] leading-relaxed text-muted">
          Cet aperçu est interactif mais n’enregistre rien. Les pièces jointes ne sont pas envoyées.
        </p>
      </DialogContent>
    </Dialog>
  );
}

function RenameDialog({
  process,
  onClose,
  onSaved,
}: {
  process: { id: string; name: string; description: string };
  onClose: () => void;
  onSaved: () => Promise<void>;
}) {
  const queryClient = useQueryClient();
  const { me } = useAuth();
  const [name, setName] = useState(process.name);
  const [description, setDescription] = useState(process.description);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (name.trim().length < 2) {
      setErrors({ name: "Le nom doit contenir au moins 2 caractères." });
      return;
    }
    setPending(true);
    setFormError(null);
    try {
      await apiFetch(`/processes/${process.id}`, {
        method: "PATCH",
        body: { name: name.trim(), description: description.trim() },
      });
      await Promise.all([
        onSaved(),
        queryClient.invalidateQueries({ queryKey: ["processes", me?.membership.id] }),
      ]);
      toast.success("Processus mis à jour");
      onClose();
    } catch (error) {
      if (error instanceof ApiError) {
        if (error.fields) setErrors(error.fields);
        setFormError(error.message);
      } else {
        setFormError("La mise à jour a échoué.");
      }
    } finally {
      setPending(false);
    }
  }

  return (
    <Dialog open onOpenChange={(open) => (!open && !pending ? onClose() : undefined)}>
      <DialogContent
        title="Informations du processus"
        description="Le nom et la description sont visibles par les collaborateurs lorsqu’ils choisissent un processus."
        size="md"
        footer={
          <>
            <Button variant="secondary" onClick={onClose} disabled={pending}>
              Annuler
            </Button>
            <Button type="submit" form="rename-process-form" loading={pending}>
              Enregistrer
            </Button>
          </>
        }
      >
        <form id="rename-process-form" onSubmit={submit} noValidate className="space-y-4">
          {formError ? <Alert tone="error">{formError}</Alert> : null}
          <Field label="Nom du processus" htmlFor="rename-name" error={errors.name} required>
            <Input
              id="rename-name"
              value={name}
              maxLength={120}
              onChange={(event) => setName(event.target.value)}
              aria-invalid={Boolean(errors.name)}
            />
          </Field>
          <Field label="Description" htmlFor="rename-description">
            <Textarea
              id="rename-description"
              value={description}
              maxLength={600}
              rows={3}
              onChange={(event) => setDescription(event.target.value)}
            />
          </Field>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function PublishDialog({
  open,
  onOpenChange,
  versionNumber,
  formSchema,
  workflow,
  clientIssues,
  serverIssues,
  publishing,
  onConfirm,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  versionNumber: number;
  formSchema: FormSchema;
  workflow: WorkflowDefinition;
  clientIssues: WorkflowIssue[];
  serverIssues: WorkflowIssue[] | null;
  publishing: boolean;
  onConfirm: () => Promise<void>;
}) {
  const errors = [
    ...clientIssues.filter((issue) => issue.level === "error"),
    ...(serverIssues ?? []).filter((issue) => issue.level === "error"),
  ];
  const warnings = [
    ...clientIssues.filter((issue) => issue.level === "warning"),
    ...(serverIssues ?? []).filter((issue) => issue.level === "warning"),
  ];
  const uniqueErrors = errors.filter(
    (issue, index, list) => list.findIndex((item) => item.message === issue.message) === index,
  );
  const blocked = uniqueErrors.length > 0;

  return (
    <Dialog open={open} onOpenChange={(next) => (!publishing ? onOpenChange(next) : undefined)}>
      <DialogContent
        title={`Publier la version ${versionNumber}`}
        description="La version publiée devient immédiatement disponible pour les nouvelles demandes. Les demandes déjà soumises restent sur la version qui leur est rattachée."
        size="md"
        footer={
          <>
            <Button variant="secondary" onClick={() => onOpenChange(false)} disabled={publishing}>
              Annuler
            </Button>
            <Button
              icon={Send}
              onClick={() => void onConfirm()}
              loading={publishing}
              disabled={blocked}
            >
              Publier la version {versionNumber}
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          {blocked ? (
            <Alert tone="error" title="La publication est bloquée">
              <p className="mt-0.5">Corrigez les erreurs suivantes avant de publier :</p>
              <ul className="mt-2 list-disc space-y-1 pl-4">
                {uniqueErrors.map((issue, index) => (
                  <li key={`${issue.code}-${index}`}>{issue.message}</li>
                ))}
              </ul>
            </Alert>
          ) : (
            <Alert tone="success" title="Le circuit est cohérent">
              Le formulaire et le circuit ont passé tous les contrôles. Les destinataires des étapes
              existent et sont actifs.
            </Alert>
          )}

          <dl className="grid grid-cols-3 gap-3">
            <div className="rounded-xl border border-line bg-cream/50 p-3.5">
              <dt className="text-[11.5px] font-bold uppercase tracking-[0.1em] text-muted">
                Formulaire
              </dt>
              <dd className="mt-1 font-display text-[24px] font-semibold leading-none text-ink">
                {formSchema.fields.length}
                <span className="ml-1.5 font-sans text-[12px] font-medium text-muted">
                  champ{formSchema.fields.length > 1 ? "s" : ""}
                </span>
              </dd>
            </div>
            <div className="rounded-xl border border-line bg-cream/50 p-3.5">
              <dt className="text-[11.5px] font-bold uppercase tracking-[0.1em] text-muted">
                Circuit
              </dt>
              <dd className="mt-1 font-display text-[24px] font-semibold leading-none text-ink">
                {workflow.nodes.length}
                <span className="ml-1.5 font-sans text-[12px] font-medium text-muted">
                  étape{workflow.nodes.length > 1 ? "s" : ""}
                </span>
              </dd>
            </div>
            <div className="rounded-xl border border-line bg-cream/50 p-3.5">
              <dt className="text-[11.5px] font-bold uppercase tracking-[0.1em] text-muted">
                Version
              </dt>
              <dd className="mt-1 font-display text-[24px] font-semibold leading-none text-ink">
                v{versionNumber}
              </dd>
            </div>
          </dl>

          {warnings.length > 0 ? (
            <div className="rounded-xl border border-amber-200 bg-amber-50/70 px-3.5 py-3 text-[13px] text-amber-900">
              <div className="flex items-center gap-2 font-semibold">
                <TriangleAlert className="size-4" aria-hidden />
                Points d’attention (non bloquants)
              </div>
              <ul className="mt-1.5 list-disc space-y-1 pl-5">
                {warnings.map((issue, index) => (
                  <li key={`${issue.code}-${index}`}>{issue.message}</li>
                ))}
              </ul>
            </div>
          ) : null}

          {!blocked && formSchema.fields.length === 0 ? null : null}

          <p className="text-[12.5px] leading-relaxed text-muted">
            Le brouillon est enregistré automatiquement avant la publication. Une fois publiée,
            cette version est figée : pour la modifier plus tard, vous créerez une nouvelle version.
          </p>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function VersionsPanel({
  versions,
  currentVersionNumber,
}: {
  versions: VersionSummaryDTO[];
  currentVersionNumber: number | null;
}) {
  return (
    <div className="space-y-4">
      <Alert tone="info" title="Comment fonctionne le versionnement">
        Publier une nouvelle version n’affecte pas les demandes déjà soumises : chacune reste
        attachée au formulaire et au circuit en vigueur le jour de sa soumission. Seules les
        nouvelles demandes utilisent la dernière version publiée.
      </Alert>
      <Card className="overflow-hidden">
        <ul className="divide-y divide-line/70">
          {versions.map((version) => (
            <li
              key={version.id}
              className={cn(
                "flex flex-col gap-3 px-4 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-5",
                version.versionNumber === currentVersionNumber &&
                  version.status === "draft" &&
                  "bg-ochre-50/40",
              )}
            >
              <div className="flex items-start gap-3">
                <span
                  className={cn(
                    "flex size-10 shrink-0 items-center justify-center rounded-xl font-display text-[17px] font-semibold",
                    version.status === "published"
                      ? "bg-forest-700 text-cream"
                      : version.status === "draft"
                        ? "bg-ochre-100 text-ochre-700"
                        : "bg-stone-100 text-stone-600",
                  )}
                >
                  v{version.versionNumber}
                </span>
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-[14px] font-bold text-ink">
                      Version {version.versionNumber}
                    </span>
                    <Badge tone={VERSION_STATUS_TONES[version.status] ?? "neutral"} dot>
                      {VERSION_STATUS_LABELS[version.status] ?? version.status}
                    </Badge>
                    {version.status === "draft" ? (
                      <span className="text-[12px] text-muted">en cours de préparation</span>
                    ) : null}
                  </div>
                  <div className="mt-1 flex flex-wrap gap-x-3 gap-y-0.5 text-[12px] text-muted">
                    {version.publishedAt ? (
                      <span>
                        Publiée le {formatDateTime(version.publishedAt)}
                        {version.publishedByName ? ` par ${version.publishedByName}` : ""}
                      </span>
                    ) : (
                      <span>Créée {timeAgo(version.createdAt)}</span>
                    )}
                    <span>
                      {version.requestCount} demande{version.requestCount > 1 ? "s" : ""} rattachée
                      {version.requestCount > 1 ? "s" : ""}
                    </span>
                  </div>
                </div>
              </div>
              {version.status === "draft" ? (
                <Badge tone="ochre" className="w-fit">
                  Brouillon actuel
                </Badge>
              ) : version.status === "published" ? (
                <Badge tone="green" className="w-fit">
                  Version active
                </Badge>
              ) : null}
            </li>
          ))}
        </ul>
      </Card>
    </div>
  );
}

function BuilderSkeleton() {
  return (
    <div className="space-y-6" role="status" aria-label="Chargement du processus">
      <Skeleton className="h-4 w-28" />
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-2.5">
          <Skeleton className="h-5 w-48" />
          <Skeleton className="h-10 w-72" />
          <Skeleton className="h-4 w-56" />
        </div>
        <Skeleton className="h-10 w-64" />
      </div>
      <Skeleton className="h-10 w-80 rounded-xl" />
      <div className="grid gap-5 lg:grid-cols-[minmax(0,340px)_minmax(0,1fr)]">
        <Skeleton className="h-96 rounded-2xl" />
        <Skeleton className="h-[460px] rounded-2xl" />
      </div>
    </div>
  );
}

export function ProcessBuilderPage() {
  const { id = "" } = useParams();
  const base = useAppBase();
  const { me } = useAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const detailQuery = useQuery({
    queryKey: ["process-detail", me?.membership.id, id],
    queryFn: () => apiFetch<ProcessDetailDTO>(`/processes/${id}`),
    enabled: Boolean(id),
    retry: (failureCount, error) =>
      !(error instanceof ApiError && error.status === 404) && failureCount < 1,
  });
  const teamQuery = useTeam();
  const detail = detailQuery.data;
  const members = useMemo(
    () =>
      (teamQuery.data?.members ?? [])
        .filter((member) => member.status === "active")
        .map((member) => ({ id: member.id, name: member.name })),
    [teamQuery.data],
  );
  const roles = useMemo(
    () => (teamQuery.data?.roles ?? []).filter((role) => !role.archived),
    [teamQuery.data],
  );

  const [draftState, setDraftState] = useState<DraftState | null>(null);
  const [tab, setTab] = useState("formulaire");
  const [saving, setSaving] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [publishOpen, setPublishOpen] = useState(false);
  const [publishServerIssues, setPublishServerIssues] = useState<WorkflowIssue[] | null>(null);
  const [simOpen, setSimOpen] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [discardOpen, setDiscardOpen] = useState(false);
  const [renameOpen, setRenameOpen] = useState(false);
  const [archiveOpen, setArchiveOpen] = useState(false);
  const [creatingDraft, setCreatingDraft] = useState(false);

  useEffect(() => {
    if (!detail) return;
    const target = detail.draft ?? detail.published;
    if (!target) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- synchronisation avec la version chargée.
      setDraftState(null);
      return;
    }
    // Synchronisation volontaire : le brouillon local suit la version chargée par le serveur.
    setDraftState((previous) => {
      if (previous && previous.versionId === target.id) return previous;
      return {
        versionId: target.id,
        versionNumber: target.versionNumber,
        formSchema: target.formSchema,
        workflow: target.workflow,
        savedJson: jsonOf(target.formSchema, target.workflow),
      };
    });
  }, [detail]);

  const editable = Boolean(
    detail &&
    detail.canEdit &&
    detail.draft &&
    draftState &&
    draftState.versionId === detail.draft.id &&
    !detail.process.archivedAt,
  );
  const dirty = Boolean(
    editable &&
    draftState &&
    jsonOf(draftState.formSchema, draftState.workflow) !== draftState.savedJson,
  );

  useEffect(() => {
    if (!dirty) return;
    const handler = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", handler);
    return () => window.removeEventListener("beforeunload", handler);
  }, [dirty]);

  const clientIssues = useMemo(
    () => (draftState ? validateWorkflow(draftState.workflow, draftState.formSchema) : []),
    [draftState],
  );

  async function invalidateLists() {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ["processes", me?.membership.id] }),
      queryClient.invalidateQueries({ queryKey: ["process-options", me?.membership.id] }),
      queryClient.invalidateQueries({ queryKey: ["request-processes", me?.membership.id] }),
      queryClient.invalidateQueries({ queryKey: ["dashboard", me?.membership.id] }),
    ]);
  }

  async function putDraft(): Promise<boolean> {
    if (!draftState || !editable) return false;
    const parsedForm = formSchemaSchema.safeParse(draftState.formSchema);
    if (!parsedForm.success) {
      toast.error("Le formulaire contient une erreur à corriger.", {
        description: parsedForm.error.issues[0]?.message,
      });
      return false;
    }
    const parsedWorkflow = workflowSchema.safeParse(draftState.workflow);
    if (!parsedWorkflow.success) {
      toast.error("Le circuit contient une erreur à corriger.", {
        description: parsedWorkflow.error.issues[0]?.message,
      });
      return false;
    }
    const versionId = draftState.versionId;
    await apiFetch(`/processes/${id}/draft`, {
      method: "PUT",
      body: { formSchema: parsedForm.data, workflow: parsedWorkflow.data },
    });
    setDraftState((previous) =>
      previous && previous.versionId === versionId
        ? {
            ...previous,
            formSchema: parsedForm.data,
            workflow: parsedWorkflow.data,
            savedJson: jsonOf(parsedForm.data, parsedWorkflow.data),
          }
        : previous,
    );
    return true;
  }

  async function handleSave() {
    if (!editable || !dirty || saving) return;
    setSaving(true);
    try {
      const ok = await putDraft();
      if (ok) {
        toast.success("Brouillon enregistré");
        await invalidateLists();
      }
    } catch (error) {
      toastApiError(error);
    } finally {
      setSaving(false);
    }
  }

  async function handleConfirmPublish() {
    if (!draftState || publishing) return;
    setPublishing(true);
    setPublishServerIssues(null);
    try {
      if (dirty) {
        const ok = await putDraft();
        if (!ok) return;
      }
      await apiFetch(`/processes/${id}/draft/publish`, { method: "POST" });
      const versionNumber = draftState.versionNumber;
      toast.success(`Version ${versionNumber} publiée`, {
        description: "Les nouvelles demandes utiliseront désormais ce formulaire et ce circuit.",
      });
      setPublishOpen(false);
      setDraftState(null);
      await Promise.all([detailQuery.refetch(), invalidateLists()]);
    } catch (error) {
      if (error instanceof ApiError && error.code === "VALIDATION_FAILED" && error.issues) {
        setPublishServerIssues(error.issues);
      } else {
        toastApiError(error);
      }
    } finally {
      setPublishing(false);
    }
  }

  async function handleCreateDraft() {
    if (creatingDraft) return;
    setCreatingDraft(true);
    try {
      await apiFetch(`/processes/${id}/draft`, { method: "POST" });
      setDraftState(null);
      await detailQuery.refetch();
      await invalidateLists();
      toast.success("Nouvelle version en brouillon", {
        description:
          "La version publiée reste active pour les nouvelles demandes jusqu’à sa publication.",
      });
      setTab("formulaire");
    } catch (error) {
      toastApiError(error);
    } finally {
      setCreatingDraft(false);
    }
  }

  async function handleDiscardDraft() {
    try {
      await apiFetch(`/processes/${id}/draft`, { method: "DELETE" });
      setDraftState(null);
      await detailQuery.refetch();
      await invalidateLists();
      toast.success("Brouillon supprimé");
    } catch (error) {
      toastApiError(error);
    }
  }

  async function handleToggleArchive(archive: boolean) {
    try {
      await apiFetch(`/processes/${id}/${archive ? "archive" : "restore"}`, { method: "POST" });
      await Promise.all([detailQuery.refetch(), invalidateLists()]);
      setArchiveOpen(false);
      toast.success(archive ? "Processus archivé" : "Processus restauré");
    } catch (error) {
      toastApiError(error);
    }
  }

  if (detailQuery.isPending) return <BuilderSkeleton />;

  if (detailQuery.isError || !detail) {
    const notFound = detailQuery.error instanceof ApiError && detailQuery.error.status === 404;
    return (
      <div className="mx-auto max-w-2xl">
        <EmptyState
          icon={Workflow}
          title={notFound ? "Processus introuvable" : "Impossible de charger le processus"}
          description={
            notFound
              ? "Ce processus n’existe pas dans votre espace, ou vous n’avez pas les droits pour le consulter."
              : "Vérifiez votre connexion puis réessayez."
          }
          action={
            <>
              <Button variant="secondary" onClick={() => void detailQuery.refetch()}>
                Réessayer
              </Button>
              <Link
                to={`${base}/processus`}
                className="inline-flex h-10 items-center gap-2 rounded-xl bg-forest-700 px-4 text-sm font-semibold text-cream transition hover:bg-forest-800"
              >
                Retour aux processus
              </Link>
            </>
          }
        />
      </div>
    );
  }

  const process = detail.process;
  const archived = Boolean(process.archivedAt);
  const published = detail.published;
  const hasDraft = Boolean(detail.draft);

  function confirmLeave(event: React.MouseEvent) {
    if (
      dirty &&
      !window.confirm("Des modifications ne sont pas enregistrées. Quitter quand même ?")
    ) {
      event.preventDefault();
    }
  }

  if (!draftState) {
    if (hasDraft || published) return <BuilderSkeleton />;
    return (
      <div className="mx-auto max-w-2xl space-y-6">
        <Link
          to={`${base}/processus`}
          className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-muted transition hover:text-forest-800"
        >
          <ArrowLeft className="size-3.5" aria-hidden />
          Processus
        </Link>
        <EmptyState
          icon={Workflow}
          title={process.name}
          description={
            detail.canEdit
              ? "Ce processus n’a pas encore de version. Créez un brouillon pour composer son formulaire et son circuit."
              : "Ce processus ne possède aucune version publiée pour le moment."
          }
          action={
            detail.canEdit ? (
              <Button
                icon={FilePlus2}
                loading={creatingDraft}
                onClick={() => void handleCreateDraft()}
              >
                Créer le brouillon
              </Button>
            ) : undefined
          }
        />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <Link
          to={`${base}/processus`}
          onClick={confirmLeave}
          className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-muted transition hover:text-forest-800"
        >
          <ArrowLeft className="size-3.5" aria-hidden />
          Processus
        </Link>

        <div className="mt-4 flex flex-col gap-4 xl:flex-row xl:items-start xl:justify-between">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <Badge tone="outline" className="font-mono tracking-wider">
                {process.prefix}
              </Badge>
              {archived ? <Badge tone="neutral">Archivé</Badge> : null}
              {detail.draft ? (
                <Badge tone="ochre" dot>
                  Brouillon v{detail.draft.versionNumber}
                </Badge>
              ) : null}
              {published ? (
                <Badge tone="green" dot>
                  v{published.versionNumber} publiée
                </Badge>
              ) : (
                <Badge tone="neutral">Jamais publié</Badge>
              )}
              {dirty ? (
                <span className="inline-flex items-center gap-1.5 text-[12px] font-semibold text-amber-700">
                  <span className="size-1.5 rounded-full bg-amber-500" aria-hidden />
                  Modifications non enregistrées
                </span>
              ) : null}
            </div>
            <div className="mt-3 flex items-center gap-2">
              <h1 className="min-w-0 break-words font-display text-[30px] font-semibold leading-tight tracking-[-0.02em] text-ink sm:text-[36px]">
                {process.name}
              </h1>
              {detail.canEdit && !archived ? (
                <button
                  type="button"
                  onClick={() => setRenameOpen(true)}
                  className="flex size-8 shrink-0 items-center justify-center rounded-lg text-muted transition hover:bg-ink/5 hover:text-ink"
                  aria-label="Renommer ou modifier la description du processus"
                >
                  <Pencil className="size-4" aria-hidden />
                </button>
              ) : null}
            </div>
            <p className="mt-1.5 text-[12.5px] text-muted">
              {process.description ? `${process.description} · ` : ""}
              Dernière modification {timeAgo(process.updatedAt)}
            </p>
          </div>

          <div className="flex shrink-0 flex-wrap items-center gap-2">
            {editable ? (
              <>
                <Button
                  variant="secondary"
                  icon={Save}
                  loading={saving}
                  disabled={!dirty || saving || publishing}
                  onClick={() => void handleSave()}
                >
                  Enregistrer
                </Button>
                <Button
                  icon={Send}
                  disabled={saving || publishing}
                  onClick={() => {
                    setPublishServerIssues(null);
                    setPublishOpen(true);
                  }}
                >
                  Publier
                </Button>
              </>
            ) : null}
            {!archived && detail.canCreateDraft ? (
              <Button
                icon={FilePlus2}
                loading={creatingDraft}
                onClick={() => void handleCreateDraft()}
              >
                Créer une nouvelle version
              </Button>
            ) : null}
            {archived && detail.canEdit ? (
              <Button icon={RotateCcw} onClick={() => void handleToggleArchive(false)}>
                Restaurer le processus
              </Button>
            ) : null}
            {detail.canEdit && !archived ? (
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <button
                    type="button"
                    className="flex size-10 items-center justify-center rounded-xl border border-line bg-surface text-ink-soft transition hover:border-forest-200 hover:text-ink"
                    aria-label="Plus d’actions sur le processus"
                  >
                    <MoreHorizontal className="size-4" aria-hidden />
                  </button>
                </DropdownMenuTrigger>
                <DropdownMenuContent>
                  <DropdownMenuItem icon={Pencil} onSelect={() => setRenameOpen(true)}>
                    Renommer le processus
                  </DropdownMenuItem>
                  {detail.draft && published ? (
                    <DropdownMenuItem icon={Trash2} danger onSelect={() => setDiscardOpen(true)}>
                      Supprimer le brouillon
                    </DropdownMenuItem>
                  ) : null}
                  <DropdownMenuSeparator />
                  <DropdownMenuItem icon={Archive} danger onSelect={() => setArchiveOpen(true)}>
                    Archiver le processus
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            ) : null}
          </div>
        </div>
      </div>

      {archived ? (
        <Alert tone="warning" title="Ce processus est archivé">
          Il n’accepte plus de nouvelles demandes. Les demandes existantes continuent leur parcours
          avec la version qui leur est rattachée. Restaurez-le pour le modifier ou le publier à
          nouveau.
        </Alert>
      ) : null}

      {!archived && detail.canEdit && !detail.draft && published ? (
        <Alert tone="info" title={`Version ${published.versionNumber} publiée — lecture seule`}>
          Cette version est figée pour garantir la traçabilité des demandes. Créez une nouvelle
          version en brouillon pour modifier le formulaire ou le circuit : la version publiée reste
          active pour les nouvelles demandes jusqu’à la publication de la suivante.
        </Alert>
      ) : null}

      {!archived && detail.canEdit && detail.draft && published ? (
        <div className="flex items-start gap-2.5 rounded-xl border border-ochre-200 bg-ochre-50/70 px-4 py-3 text-[13px] leading-relaxed text-ochre-700">
          <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
          <span>
            Le brouillon <strong>v{detail.draft.versionNumber}</strong> est en cours de préparation.
            La version <strong>v{published.versionNumber}</strong> reste active pour les nouvelles
            demandes jusqu’à sa publication ; les demandes déjà soumises ne sont pas affectées.
          </span>
        </div>
      ) : null}

      {!archived && detail.canEdit && detail.draft && !published ? (
        <Alert tone="info">
          Ce brouillon n’a jamais été publié : il n’est pas encore visible par les collaborateurs.
          Publiez-le lorsque le formulaire et le circuit sont prêts.
        </Alert>
      ) : null}

      {!detail.canEdit ? (
        <Alert tone="info">
          Consultation seule : seuls les administrateurs de l’espace peuvent modifier ou publier ce
          processus.
        </Alert>
      ) : null}

      <Tabs value={tab} onValueChange={setTab}>
        <TabsList>
          <TabsTrigger value="formulaire">
            <Layers className="size-4" aria-hidden />
            Formulaire
          </TabsTrigger>
          <TabsTrigger value="circuit">
            <Workflow className="size-4" aria-hidden />
            Circuit
            {clientIssues.some((issue) => issue.level === "error") ? (
              <span
                className="size-1.5 rounded-full bg-brick-500"
                aria-label="Erreurs à corriger"
              />
            ) : null}
          </TabsTrigger>
          <TabsTrigger value="versions">
            <History className="size-4" aria-hidden />
            Versions
            <span className="rounded-full bg-paper px-1.5 text-[11px] font-bold text-muted">
              {detail.versions.length}
            </span>
          </TabsTrigger>
        </TabsList>

        <TabsContent value="formulaire" className="mt-5">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <p className="text-[13px] text-muted">
              {editable
                ? "Composez les champs, leur ordre et leurs règles de validation."
                : "Formulaire de la version affichée."}
            </p>
            <Button variant="secondary" size="sm" icon={Eye} onClick={() => setPreviewOpen(true)}>
              Aperçu du formulaire
            </Button>
          </div>
          <FormBuilder
            formSchema={draftState.formSchema}
            workflow={draftState.workflow}
            readOnly={!editable}
            onChange={(schema) =>
              setDraftState((previous) =>
                previous ? { ...previous, formSchema: schema } : previous,
              )
            }
          />
        </TabsContent>

        <TabsContent value="circuit" className="mt-5">
          <WorkflowBuilder
            workflow={draftState.workflow}
            formSchema={draftState.formSchema}
            readOnly={!editable}
            members={members}
            roles={roles}
            onSimulate={() => setSimOpen(true)}
            onChange={(workflow) =>
              setDraftState((previous) => (previous ? { ...previous, workflow } : previous))
            }
          />
        </TabsContent>

        <TabsContent value="versions" className="mt-5">
          <VersionsPanel
            versions={detail.versions}
            currentVersionNumber={detail.draft?.versionNumber ?? null}
          />
        </TabsContent>
      </Tabs>

      {previewOpen ? (
        <FormPreviewDialog
          formSchema={draftState.formSchema}
          onClose={() => setPreviewOpen(false)}
        />
      ) : null}

      {simOpen ? (
        <SimulationDialog
          open={simOpen}
          onOpenChange={(open) => {
            if (!open) setSimOpen(false);
          }}
          workflow={draftState.workflow}
          formSchema={draftState.formSchema}
          members={members}
          roles={roles}
        />
      ) : null}

      <PublishDialog
        open={publishOpen}
        onOpenChange={(open) => {
          if (!publishing) {
            setPublishOpen(open);
            if (!open) setPublishServerIssues(null);
          }
        }}
        versionNumber={draftState.versionNumber}
        formSchema={draftState.formSchema}
        workflow={draftState.workflow}
        clientIssues={clientIssues}
        serverIssues={publishServerIssues}
        publishing={publishing}
        onConfirm={handleConfirmPublish}
      />

      {renameOpen ? (
        <RenameDialog
          process={{ id: process.id, name: process.name, description: process.description }}
          onClose={() => setRenameOpen(false)}
          onSaved={async () => {
            await detailQuery.refetch();
          }}
        />
      ) : null}

      <ConfirmDialog
        open={discardOpen}
        onOpenChange={setDiscardOpen}
        tone="danger"
        title="Supprimer le brouillon de nouvelle version ?"
        description="Les modifications en cours seront perdues. La version publiée actuelle reste inchangée et active pour les nouvelles demandes."
        confirmLabel="Supprimer le brouillon"
        onConfirm={async () => {
          await handleDiscardDraft();
        }}
      >
        <p className="text-[13px] text-ink-soft">
          Brouillon v{draftState.versionNumber} · {draftState.formSchema.fields.length} champ
          {draftState.formSchema.fields.length > 1 ? "s" : ""} · {draftState.workflow.nodes.length}{" "}
          étape
          {draftState.workflow.nodes.length > 1 ? "s" : ""}
        </p>
      </ConfirmDialog>

      <ConfirmDialog
        open={archiveOpen}
        onOpenChange={setArchiveOpen}
        tone="danger"
        title={`Archiver « ${process.name} » ?`}
        description="Le processus n’acceptera plus de nouvelles demandes. Les demandes existantes continuent normalement et vous pourrez le restaurer à tout moment."
        confirmLabel="Archiver le processus"
        onConfirm={() => handleToggleArchive(true)}
      />

      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line pt-4 text-[12px] text-muted">
        <span>
          {hasDraft ? `Brouillon v${detail.draft?.versionNumber} · ` : ""}
          {published ? `Version ${published.versionNumber} publiée` : "Aucune version publiée"}
        </span>
        <button
          type="button"
          onClick={() => navigate(`${base}/processus`)}
          className="font-semibold text-forest-700 hover:text-forest-900"
        >
          Retour à la liste des processus
        </button>
      </div>
    </div>
  );
}
