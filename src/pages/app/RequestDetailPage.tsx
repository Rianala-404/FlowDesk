import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowLeft,
  BadgeCheck,
  BadgeX,
  Check,
  CheckCircle2,
  CircleDot,
  FileText,
  GitBranch,
  History,
  Lock,
  MessageSquare,
  Pencil,
  Send,
  ShieldAlert,
  Trash2,
  X,
} from "lucide-react";
import { useMemo, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import type { AttachmentDTO, RequestDetailDTO, RequestEventDTO, TaskDTO } from "@shared/api";
import { formatAnswer } from "@shared/form/validate";
import { formatDateTime } from "@shared/format";
import { describeRule } from "@shared/workflow/conditions";
import { WorkflowGraph, type WorkflowNodeStatus } from "@/components/workflow/WorkflowGraph";
import { FileSlot } from "@/components/forms/FileSlot";
import {
  Alert,
  Avatar,
  Badge,
  Button,
  Card,
  ConfirmDialog,
  EmptyState,
  Skeleton,
  StatusBadge,
  Textarea,
} from "@/components/ui";
import { ApiError, apiDownload, apiFetch } from "@/lib/api";
import { useAuth, useAppBase } from "@/lib/auth";
import { toastApiError } from "@/lib/errors";
import { cn, timeAgo, waitSince } from "@/lib/utils";
import { toast } from "sonner";

function eventVisual(type: string): { icon: typeof Send; className: string } {
  switch (type) {
    case "submitted":
      return { icon: Send, className: "bg-sky-50 text-sky-700 ring-sky-100" };
    case "step_approved":
      return { icon: CheckCircle2, className: "bg-forest-50 text-forest-700 ring-forest-100" };
    case "step_refused":
      return { icon: BadgeX, className: "bg-brick-50 text-brick-600 ring-brick-100" };
    case "condition_taken":
      return { icon: GitBranch, className: "bg-ochre-50 text-ochre-600 ring-ochre-100" };
    case "parallel_started":
      return { icon: CircleDot, className: "bg-sky-50 text-sky-700 ring-sky-100" };
    case "parallel_joined":
      return { icon: CheckCircle2, className: "bg-forest-50 text-forest-700 ring-forest-100" };
    case "fallback_assigned":
      return { icon: ShieldAlert, className: "bg-amber-50 text-amber-700 ring-amber-100" };
    case "approved":
      return { icon: BadgeCheck, className: "bg-forest-700 text-cream ring-forest-700" };
    case "refused":
      return { icon: BadgeX, className: "bg-brick-600 text-white ring-brick-600" };
    case "comment_added":
      return { icon: MessageSquare, className: "bg-forest-50 text-forest-800 ring-forest-100" };
    default:
      return { icon: History, className: "bg-stone-100 text-stone-600 ring-stone-200" };
  }
}

function eventTitle(event: RequestEventDTO): string {
  switch (event.type) {
    case "submitted":
      return "Demande soumise";
    case "step_approved":
      return `${event.label ?? "Validation"} approuvée`;
    case "step_refused":
      return `${event.label ?? "Validation"} refusée`;
    case "condition_taken":
      return event.label ?? "Condition évaluée";
    case "parallel_started":
      return "Validations parallèles lancées";
    case "parallel_joined":
      return "Validations parallèles terminées";
    case "fallback_assigned":
      return "Responsable indisponible";
    case "approved":
      return "Demande approuvée";
    case "refused":
      return "Demande refusée";
    case "comment_added":
      return "Commentaire ajouté";
    default:
      return event.label ?? "Événement";
  }
}

function EventItem({ event, isLast }: { event: RequestEventDTO; isLast: boolean }) {
  const visual = eventVisual(event.type);
  const Icon = visual.icon;
  const branch =
    event.payload.branch === "yes" || event.payload.branch === "no" ? event.payload.branch : null;
  const summary = typeof event.payload.summary === "string" ? event.payload.summary : null;
  const branches = typeof event.payload.branches === "number" ? event.payload.branches : null;
  const isRefusalComment = event.type === "step_refused" && Boolean(event.comment);

  return (
    <li className="relative flex gap-3.5 pb-6 last:pb-0">
      {!isLast ? (
        <span className="absolute left-[15px] top-8 bottom-0 w-px bg-line" aria-hidden />
      ) : null}
      <span
        className={cn(
          "relative z-10 flex size-8 shrink-0 items-center justify-center rounded-full ring-4 ring-surface",
          visual.className,
        )}
      >
        <Icon className="size-4" aria-hidden />
      </span>
      <div className="min-w-0 flex-1 pt-0.5">
        <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
          <h3 className="text-[13.5px] font-bold leading-snug text-ink">{eventTitle(event)}</h3>
          <time className="text-[11.5px] text-muted" dateTime={event.createdAt}>
            {formatDateTime(event.createdAt)}
          </time>
        </div>
        {event.actorName ? (
          <p className="mt-0.5 text-[12.5px] text-muted">par {event.actorName}</p>
        ) : event.type !== "submitted" ? (
          <p className="mt-0.5 text-[12.5px] text-muted">action automatique du circuit</p>
        ) : null}

        {event.type === "condition_taken" ? (
          <div className="mt-1.5 flex flex-wrap items-center gap-2">
            <Badge tone={branch === "yes" ? "green" : "neutral"}>
              {branch === "yes" ? "Oui" : "Non"}
            </Badge>
            {summary ? (
              <span className="text-[12.5px] leading-relaxed text-ink-soft">{summary}</span>
            ) : null}
          </div>
        ) : null}
        {event.type === "parallel_started" ? (
          <p className="mt-1 text-[12.5px] leading-relaxed text-ink-soft">
            {event.label ? `« ${event.label} » · ` : ""}
            {branches ?? "Plusieurs"} validation{(branches ?? 2) > 1 ? "s" : ""} lancée
            {(branches ?? 2) > 1 ? "s" : ""} en parallèle.
          </p>
        ) : null}
        {event.type === "parallel_joined" ? (
          <p className="mt-1 text-[12.5px] leading-relaxed text-ink-soft">
            Toutes les branches{event.label ? ` de « ${event.label} »` : ""} sont revenues : le
            parcours continue.
          </p>
        ) : null}
        {event.type === "fallback_assigned" ? (
          <p className="mt-1 text-[12.5px] leading-relaxed text-ink-soft">
            Le responsable prévu était introuvable : l’étape « {event.label ?? "Validation"} » a été
            confiée aux administrateurs de l’espace.
          </p>
        ) : null}
        {event.type === "approved" ? (
          <p className="mt-1 text-[12.5px] leading-relaxed text-ink-soft">
            Toutes les validations requises ont été obtenues.
          </p>
        ) : null}
        {event.type === "refused" ? (
          <p className="mt-1 text-[12.5px] leading-relaxed text-ink-soft">
            Le parcours s’arrête ici ; les validations en attente sont annulées.
          </p>
        ) : null}
        {event.type !== "comment_added" && event.comment ? (
          <blockquote
            className={cn(
              "mt-2 rounded-xl border-l-[3px] px-3.5 py-2.5 text-[13px] leading-relaxed",
              isRefusalComment
                ? "border-brick-500 bg-brick-50/70 text-brick-700"
                : "border-forest-300 bg-cream/70 text-ink-soft",
            )}
          >
            {event.comment}
          </blockquote>
        ) : null}
        {event.type === "comment_added" && event.comment ? (
          <p className="mt-1.5 whitespace-pre-wrap rounded-xl bg-cream/80 px-3.5 py-2.5 text-[13px] leading-relaxed text-ink-soft">
            {event.comment}
          </p>
        ) : null}
      </div>
    </li>
  );
}

interface ProgressInfo {
  statusByNode: Record<string, WorkflowNodeStatus>;
  takenBranches: Record<string, "yes" | "no">;
  nodeHints: Record<string, string>;
}

function computeProgress(detail: RequestDetailDTO): ProgressInfo {
  const { request, tasks, events, workflow } = detail;
  const statusByNode: Record<string, WorkflowNodeStatus> = {};
  const takenBranches: Record<string, "yes" | "no"> = {};
  const nodeHints: Record<string, string> = {};
  const eventTypes = new Map<string, RequestEventDTO[]>();
  for (const event of events) {
    if (!event.nodeId) continue;
    const list = eventTypes.get(event.nodeId) ?? [];
    list.push(event);
    eventTypes.set(event.nodeId, list);
  }
  const startedAt = request.status !== "draft";

  for (const node of workflow.nodes) {
    const nodeEvents = eventTypes.get(node.id) ?? [];
    if (node.type === "start") {
      statusByNode[node.id] = startedAt ? "done" : "upcoming";
    } else if (node.type === "approval") {
      const nodeTasks = tasks.filter((task) => task.nodeId === node.id);
      if (nodeTasks[0]) nodeHints[node.id] = nodeTasks[0].assigneeLabel;
      if (nodeTasks.some((task) => task.status === "refused")) statusByNode[node.id] = "refused";
      else if (nodeTasks.some((task) => task.status === "pending"))
        statusByNode[node.id] = "current";
      else if (nodeTasks.some((task) => task.status === "approved")) statusByNode[node.id] = "done";
      else statusByNode[node.id] = "upcoming";
    } else if (node.type === "condition") {
      const condition = nodeEvents.find((event) => event.type === "condition_taken");
      const branch = condition?.payload.branch;
      if (branch === "yes" || branch === "no") {
        takenBranches[node.id] = branch;
        statusByNode[node.id] = "done";
      } else {
        statusByNode[node.id] = "upcoming";
      }
    } else if (node.type === "fork") {
      statusByNode[node.id] = nodeEvents.some((event) => event.type === "parallel_started")
        ? "done"
        : "upcoming";
    } else if (node.type === "join") {
      if (nodeEvents.some((event) => event.type === "parallel_joined"))
        statusByNode[node.id] = "done";
      else if (
        nodeEvents.some((event) => event.type === "parallel_started") &&
        (request.status === "pending" || request.status === "in_progress")
      ) {
        statusByNode[node.id] = "current";
      } else statusByNode[node.id] = "upcoming";
    } else {
      // Fin : on met en évidence la fin correspondant au résultat réel.
      if (node.outcome === "approved") {
        statusByNode[node.id] = request.status === "approved" ? "done" : "upcoming";
      } else {
        statusByNode[node.id] = request.status === "refused" ? "refused" : "upcoming";
      }
    }
  }
  return { statusByNode, takenBranches, nodeHints };
}

function DetailSkeleton() {
  return (
    <div className="space-y-6" role="status" aria-label="Chargement de la demande">
      <Skeleton className="h-4 w-32" />
      <div className="space-y-3">
        <Skeleton className="h-5 w-52" />
        <Skeleton className="h-10 w-3/4 max-w-xl" />
        <Skeleton className="h-4 w-72" />
      </div>
      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_360px]">
        <div className="space-y-5">
          <Skeleton className="h-72 rounded-2xl" />
          <Skeleton className="h-80 rounded-2xl" />
        </div>
        <Skeleton className="h-64 rounded-2xl" />
      </div>
    </div>
  );
}

export function RequestDetailPage() {
  const base = useAppBase();
  const { me } = useAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { id = "" } = useParams();
  const [selectedTaskId, setSelectedTaskId] = useState<string | null>(null);
  const [comment, setComment] = useState("");
  const [decisionError, setDecisionError] = useState<string | null>(null);
  const [confirmAction, setConfirmAction] = useState<"approved" | "refused" | null>(null);
  const [commentDraft, setCommentDraft] = useState("");
  const [deleteOpen, setDeleteOpen] = useState(false);

  const query = useQuery({
    queryKey: ["request", me?.membership.id, id],
    queryFn: () => apiFetch<RequestDetailDTO>(`/requests/${id}`),
    enabled: Boolean(id),
    refetchInterval: (current) => {
      const detail = current.state.data;
      if (!detail) return false;
      return detail.request.status === "pending" || detail.request.status === "in_progress"
        ? 20_000
        : false;
    },
  });

  const detail = query.data;

  const invalidateAll = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ["request", me?.membership.id, id] }),
      queryClient.invalidateQueries({ queryKey: ["requests"] }),
      queryClient.invalidateQueries({ queryKey: ["dashboard"] }),
      queryClient.invalidateQueries({ queryKey: ["notifications"] }),
    ]);
  };

  const decideMutation = useMutation({
    mutationFn: (vars: { taskId: string; decision: "approved" | "refused"; comment: string }) =>
      apiFetch(`/requests/${id}/decision`, { method: "POST", body: vars }),
  });
  const commentMutation = useMutation({
    mutationFn: (text: string) =>
      apiFetch(`/requests/${id}/comments`, { method: "POST", body: { comment: text } }),
  });
  const deleteMutation = useMutation({
    mutationFn: () => apiFetch(`/requests/${id}`, { method: "DELETE" }),
  });

  const progress = useMemo(() => (detail ? computeProgress(detail) : null), [detail]);
  const focusNodeIds = useMemo(() => {
    if (!detail || !progress) return undefined;
    const ids = Object.entries(progress.statusByNode)
      .filter(([, status]) => status === "current")
      .map(([id]) => id);
    if (ids.length > 0) return ids;
    const terminal = detail.workflow.nodes.find(
      (node) =>
        node.type === "end" &&
        ((detail.request.status === "approved" && node.outcome === "approved") ||
          (detail.request.status === "refused" && node.outcome === "refused")),
    );
    return terminal ? [terminal.id] : undefined;
  }, [detail, progress]);

  if (query.isPending) return <DetailSkeleton />;

  if (query.isError || !detail) {
    const notFound = query.error instanceof ApiError && query.error.status === 404;
    return (
      <div className="mx-auto max-w-2xl">
        <EmptyState
          icon={FileText}
          title={notFound ? "Demande introuvable" : "Impossible de charger la demande"}
          description={
            notFound
              ? "Cette demande n’existe pas, ou vous n’avez pas les droits pour la consulter. Les brouillons restent privés."
              : "Vérifiez votre connexion puis réessayez."
          }
          action={
            <>
              <Button variant="secondary" onClick={() => void query.refetch()}>
                Réessayer
              </Button>
              <Link
                to={`${base}/demandes`}
                className="inline-flex h-10 items-center gap-2 rounded-xl bg-forest-700 px-4 text-sm font-semibold text-cream transition hover:bg-forest-800"
              >
                Retour aux demandes
              </Link>
            </>
          }
        />
      </div>
    );
  }

  const { request, formSchema, workflow, tasks, events, attachments, permissions } = detail;
  const isDraft = request.status === "draft";
  const pendingTasks = tasks.filter((task) => task.status === "pending");
  const myTasks = tasks.filter((task) => task.canAct);
  const activeTask: TaskDTO | undefined =
    myTasks.find((task) => task.id === selectedTaskId) ?? myTasks[0];
  const refusedStep = [...events].reverse().find((event) => event.type === "step_refused");
  const requesterEvent = events.find((event) => event.type === "submitted");
  const attachmentsByField = new Map<string, AttachmentDTO[]>();
  for (const attachment of attachments) {
    const list = attachmentsByField.get(attachment.fieldId) ?? [];
    list.push(attachment);
    attachmentsByField.set(attachment.fieldId, list);
  }

  async function handleDownload(attachment: AttachmentDTO) {
    try {
      await apiDownload(
        `/requests/${id}/attachments/${attachment.id}/download`,
        attachment.fileName,
      );
    } catch (error) {
      toastApiError(error);
    }
  }

  function askDecision(decision: "approved" | "refused") {
    if (!activeTask) return;
    if (decision === "refused" && comment.trim().length === 0) {
      setDecisionError("Le motif est obligatoire pour refuser une demande.");
      document.getElementById("decision-comment")?.focus();
      return;
    }
    setDecisionError(null);
    setConfirmAction(decision);
  }

  async function confirmDecision() {
    if (!activeTask || !confirmAction) return;
    try {
      await decideMutation.mutateAsync({
        taskId: activeTask.id,
        decision: confirmAction,
        comment: comment.trim(),
      });
      toast.success(confirmAction === "approved" ? "Validation approuvée" : "Demande refusée", {
        description:
          confirmAction === "approved"
            ? "Le circuit poursuit son parcours avec votre décision."
            : "Le demandeur est informé et les validations en attente sont annulées.",
      });
      setComment("");
      setSelectedTaskId(null);
      setConfirmAction(null);
      await invalidateAll();
    } catch (error) {
      if (error instanceof ApiError && error.fields?.comment) {
        setDecisionError(error.fields.comment);
      }
      toastApiError(error);
      setConfirmAction(null);
      await invalidateAll();
    }
  }

  async function submitComment() {
    const text = commentDraft.trim();
    if (!text) return;
    try {
      await commentMutation.mutateAsync(text);
      setCommentDraft("");
      toast.success("Commentaire publié");
      await invalidateAll();
    } catch (error) {
      toastApiError(error);
    }
  }

  const metaCreated = isDraft
    ? `Créée ${timeAgo(request.createdAt)}`
    : `Soumise ${formatDateTime(request.submittedAt ?? request.createdAt)}`;

  return (
    <div className="space-y-6">
      <div>
        <Link
          to={`${base}/demandes`}
          className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-muted transition hover:text-forest-800"
        >
          <ArrowLeft className="size-3.5" aria-hidden />
          Toutes les demandes
        </Link>
        <div className="mt-4 flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <Badge tone="green">{request.process.name}</Badge>
              <span className="font-mono text-[12px] font-semibold text-muted">
                {request.reference ?? "Brouillon sans référence"}
              </span>
              <StatusBadge status={request.status} />
            </div>
            <h1 className="mt-3 font-display text-[30px] font-semibold leading-[1.12] tracking-[-0.02em] text-ink sm:text-[38px]">
              {request.title || request.process.name}
            </h1>
            <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 text-[12.5px] text-muted">
              <span className="inline-flex items-center gap-2">
                <Avatar name={request.requester.name} size="xs" />
                <span className="font-semibold text-ink-soft">{request.requester.name}</span>
              </span>
              <span>{metaCreated}</span>
              {request.decidedAt ? (
                <span>Décision : {formatDateTime(request.decidedAt)}</span>
              ) : null}
            </div>
          </div>
          {permissions.canEditDraft ? (
            <div className="flex shrink-0 flex-wrap items-center gap-2">
              <Link
                to={`${base}/demandes/${id}/modifier`}
                className="inline-flex h-10 items-center gap-2 rounded-xl border border-line-strong bg-surface px-4 text-sm font-semibold text-ink shadow-[0_1px_2px_rgba(22,36,29,0.04)] transition hover:border-forest-300 hover:bg-forest-50/70"
              >
                <Pencil className="size-4" aria-hidden />
                Modifier le brouillon
              </Link>
              <Button variant="danger-ghost" icon={Trash2} onClick={() => setDeleteOpen(true)}>
                Supprimer
              </Button>
            </div>
          ) : null}
        </div>
      </div>

      {request.status === "approved" ? (
        <div className="flex items-start gap-3.5 rounded-2xl border border-forest-200 bg-forest-50/80 p-4 sm:p-5">
          <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-forest-700 text-cream">
            <BadgeCheck className="size-5" aria-hidden />
          </span>
          <div>
            <h2 className="font-display text-[21px] font-semibold leading-tight text-forest-900">
              Demande approuvée
            </h2>
            <p className="mt-1 text-[13.5px] leading-relaxed text-forest-800/85">
              Toutes les validations requises ont été obtenues
              {request.decidedAt ? ` le ${formatDateTime(request.decidedAt)}` : ""}. Le demandeur a
              été informé.
            </p>
          </div>
        </div>
      ) : request.status === "refused" ? (
        <div className="rounded-2xl border border-brick-200 bg-brick-50/80 p-4 sm:p-5">
          <div className="flex items-start gap-3.5">
            <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-brick-600 text-white">
              <BadgeX className="size-5" aria-hidden />
            </span>
            <div className="min-w-0 flex-1">
              <h2 className="font-display text-[21px] font-semibold leading-tight text-brick-700">
                Demande refusée
              </h2>
              <p className="mt-1 text-[13.5px] leading-relaxed text-brick-700/85">
                {refusedStep ? (
                  <>
                    Refusée par{" "}
                    <strong className="font-semibold">
                      {refusedStep.actorName ?? "un approbateur"}
                    </strong>{" "}
                    à l’étape « {refusedStep.label ?? "validation"} »
                    {refusedStep.createdAt ? ` le ${formatDateTime(refusedStep.createdAt)}` : ""}.
                  </>
                ) : (
                  "Le parcours s’est arrêté sur un refus."
                )}{" "}
                Les validations en attente ont été annulées.
              </p>
              {refusedStep?.comment ? (
                <blockquote className="mt-3 rounded-xl border-l-[3px] border-brick-500 bg-surface/80 px-3.5 py-2.5 text-[13.5px] leading-relaxed text-brick-700">
                  « {refusedStep.comment} »
                </blockquote>
              ) : null}
            </div>
          </div>
        </div>
      ) : isDraft ? (
        <Alert tone="info" title="Brouillon privé">
          Cette demande n’est pas encore soumise : elle n’est visible que par vous. Complétez-la
          puis soumettez-la pour lancer le circuit de validation.
        </Alert>
      ) : null}

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_360px]">
        <aside className="order-1 space-y-5 lg:sticky lg:top-24 lg:order-2 lg:self-start">
          {myTasks.length > 0 && activeTask ? (
            <Card className="border-forest-200 bg-forest-50/45 p-5 shadow-card">
              <div className="flex items-start gap-3">
                <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-forest-700 text-cream">
                  <CheckCircle2 className="size-4.5" aria-hidden />
                </span>
                <div>
                  <h2 className="font-display text-[21px] font-semibold leading-tight text-ink">
                    Votre décision
                  </h2>
                  <p className="mt-0.5 text-[12.5px] leading-relaxed text-muted">
                    {myTasks.length > 1
                      ? "Plusieurs validations vous sont attribuées sur cette demande."
                      : "Cette demande attend votre validation pour continuer."}
                  </p>
                </div>
              </div>

              {myTasks.length > 1 ? (
                <div className="mt-4">
                  <label
                    htmlFor="decision-task"
                    className="text-[12.5px] font-semibold text-ink-soft"
                  >
                    Étape à traiter
                  </label>
                  <select
                    id="decision-task"
                    value={activeTask.id}
                    onChange={(event) => setSelectedTaskId(event.target.value)}
                    className="mt-1.5 h-10 w-full rounded-xl border border-line-strong bg-surface px-3 text-[13.5px] text-ink focus:border-forest-500 focus:ring-4 focus:ring-forest-500/15 focus-visible:outline-none"
                  >
                    {myTasks.map((task) => (
                      <option key={task.id} value={task.id}>
                        {task.nodeLabel} · {task.assigneeLabel}
                      </option>
                    ))}
                  </select>
                </div>
              ) : null}

              <div className="mt-4 rounded-xl border border-line bg-surface px-3.5 py-3">
                <div className="text-[13.5px] font-bold text-ink">{activeTask.nodeLabel}</div>
                <div className="mt-0.5 text-[12px] text-muted">
                  {activeTask.fallback
                    ? "Confiée aux administrateurs"
                    : `Attribuée à ${activeTask.assigneeLabel}`}
                  {" · "}depuis {waitSince(activeTask.createdAt)}
                </div>
              </div>

              <label
                htmlFor="decision-comment"
                className="mt-4 block text-[13px] font-semibold text-ink"
              >
                Commentaire
              </label>
              <p className="mt-0.5 text-[12px] text-muted">
                Obligatoire pour un refus, facultatif pour une approbation.
              </p>
              <Textarea
                id="decision-comment"
                value={comment}
                onChange={(event) => {
                  setComment(event.target.value);
                  if (decisionError) setDecisionError(null);
                }}
                rows={3}
                maxLength={1500}
                placeholder="Expliquez votre décision…"
                className="mt-2"
                aria-invalid={Boolean(decisionError)}
              />
              {decisionError ? (
                <p className="mt-1.5 text-[12.5px] font-medium text-brick-600" role="alert">
                  {decisionError}
                </p>
              ) : null}

              <div className="mt-4 grid grid-cols-2 gap-2">
                <Button
                  icon={Check}
                  onClick={() => askDecision("approved")}
                  disabled={decideMutation.isPending}
                >
                  Approuver
                </Button>
                <Button
                  variant="secondary"
                  icon={X}
                  onClick={() => askDecision("refused")}
                  disabled={decideMutation.isPending}
                  className="border-brick-200 text-brick-700 hover:border-brick-300 hover:bg-brick-50"
                >
                  Refuser
                </Button>
              </div>
            </Card>
          ) : null}

          {!isDraft && pendingTasks.length > 0 ? (
            <Card className="p-5">
              <h2 className="font-display text-[19px] font-semibold text-ink">
                Validations en attente
              </h2>
              <ul className="mt-3 space-y-2.5" data-testid="pending-list">
                {pendingTasks.map((task) => (
                  <li
                    key={task.id}
                    className="flex items-start gap-2.5 rounded-xl border border-line bg-cream/50 px-3.5 py-2.5"
                  >
                    <span
                      className="mt-1.5 size-2 shrink-0 rounded-full bg-amber-400"
                      aria-hidden
                    />
                    <div className="min-w-0 flex-1">
                      <div className="text-[13px] font-bold leading-snug text-ink">
                        {task.nodeLabel}
                      </div>
                      <div className="mt-0.5 text-[12px] text-muted">
                        {task.fallback ? "Administrateurs" : task.assigneeLabel} · en attente depuis{" "}
                        {waitSince(task.createdAt)}
                      </div>
                    </div>
                  </li>
                ))}
              </ul>
            </Card>
          ) : null}

          {isDraft && permissions.canEditDraft ? (
            <Card className="border-dashed border-line-strong bg-cream/50 p-5">
              <h2 className="font-display text-[19px] font-semibold text-ink">Brouillon</h2>
              <p className="mt-1.5 text-[13px] leading-relaxed text-muted">
                Complétez vos réponses et vos pièces jointes, puis soumettez la demande pour lancer
                le circuit de validation.
              </p>
              <Link
                to={`${base}/demandes/${id}/modifier`}
                className="mt-3 inline-flex h-10 w-full items-center justify-center gap-2 rounded-xl border border-line-strong bg-surface px-4 text-sm font-semibold text-ink transition hover:border-forest-300 hover:bg-forest-50/70"
              >
                <Pencil className="size-4" aria-hidden />
                Modifier le brouillon
              </Link>
            </Card>
          ) : null}
        </aside>

        <div className="order-2 min-w-0 space-y-5 lg:order-1">
          {!isDraft && progress ? (
            <Card className="p-5 sm:p-6">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <h2 className="font-display text-[21px] font-semibold text-ink">
                    Parcours de la demande
                  </h2>
                  <p className="mt-0.5 text-[12.5px] text-muted">
                    Version {request.version.versionNumber} du processus · les étapes validées et
                    l’étape en cours.
                  </p>
                </div>
                <div className="flex flex-wrap gap-x-3 gap-y-1 text-[11.5px] text-muted">
                  <span className="inline-flex items-center gap-1.5">
                    <span className="size-2 rounded-full bg-forest-500" aria-hidden /> Validée
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="size-2 rounded-full bg-amber-400" aria-hidden /> En attente
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="size-2 rounded-full bg-brick-500" aria-hidden /> Refusée
                  </span>
                </div>
              </div>
              <div className="mt-4">
                <WorkflowGraph
                  workflow={workflow}
                  formSchema={formSchema}
                  statusByNode={progress.statusByNode}
                  takenBranches={progress.takenBranches}
                  nodeHints={progress.nodeHints}
                  focusNodeIds={focusNodeIds}
                  className="h-[280px] bg-cream/60 sm:h-[310px]"
                />
              </div>
            </Card>
          ) : null}

          <Card className="p-5 sm:p-6">
            <div className="flex items-center justify-between gap-3">
              <h2 className="font-display text-[21px] font-semibold text-ink">
                Réponses du formulaire
              </h2>
              <span className="text-[12px] text-muted">
                {formSchema.fields.length} champ{formSchema.fields.length > 1 ? "s" : ""}
              </span>
            </div>
            {formSchema.fields.length === 0 ? (
              <p className="mt-4 rounded-xl border border-dashed border-line px-4 py-5 text-center text-[13px] text-muted">
                Ce processus ne demande aucune information complémentaire.
              </p>
            ) : (
              <dl className="mt-3 divide-y divide-line/70">
                {formSchema.fields.map((field) => {
                  const fieldAttachments = attachmentsByField.get(field.id) ?? [];
                  const value = request.data[field.id];
                  return (
                    <div
                      key={field.id}
                      className="grid gap-1 py-3.5 sm:grid-cols-[190px_minmax(0,1fr)] sm:gap-4"
                    >
                      <dt className="text-[13px] font-semibold leading-relaxed text-ink-soft">
                        {field.label}
                        {field.required ? (
                          <span className="ml-0.5 text-brick-500" aria-hidden>
                            *
                          </span>
                        ) : null}
                      </dt>
                      <dd className="min-w-0 text-[14px] leading-relaxed text-ink">
                        {field.type === "file" ? (
                          fieldAttachments.length > 0 ? (
                            <FileSlot
                              inputId={`detail-file-${field.id}`}
                              existing={fieldAttachments}
                              readOnly
                              onPick={() => undefined}
                              onDownloadExisting={(attachment) => void handleDownload(attachment)}
                            />
                          ) : (
                            <span className="text-muted">Aucun fichier</span>
                          )
                        ) : field.type === "long_text" && typeof value === "string" && value ? (
                          <p className="whitespace-pre-wrap">{value}</p>
                        ) : field.type === "checkbox" ? (
                          <span
                            className={cn(
                              "font-semibold",
                              value === true ? "text-forest-700" : "text-muted",
                            )}
                          >
                            {formatAnswer(field, value)}
                          </span>
                        ) : value === undefined || value === null || value === "" ? (
                          <span className="text-muted">Non renseigné</span>
                        ) : (
                          formatAnswer(field, value)
                        )}
                      </dd>
                    </div>
                  );
                })}
              </dl>
            )}
          </Card>

          {!isDraft ? (
            <Card className="p-5 sm:p-6">
              <div className="flex items-center justify-between gap-3">
                <h2 className="font-display text-[21px] font-semibold text-ink">
                  Historique et décisions
                </h2>
                <span className="inline-flex items-center gap-1.5 text-[12px] text-muted">
                  <Lock className="size-3.5" aria-hidden />
                  Traçabilité complète
                </span>
              </div>
              <ol className="mt-5">
                {events.map((event, index) => (
                  <EventItem key={event.id} event={event} isLast={index === events.length - 1} />
                ))}
              </ol>

              {permissions.canComment ? (
                <div className="mt-6 border-t border-line pt-5">
                  <label htmlFor="new-comment" className="text-[13.5px] font-semibold text-ink">
                    Ajouter un commentaire
                  </label>
                  <p className="mt-0.5 text-[12.5px] text-muted">
                    Le commentaire est visible par le demandeur et les approbateurs concernés.
                  </p>
                  <Textarea
                    id="new-comment"
                    value={commentDraft}
                    onChange={(event) => setCommentDraft(event.target.value)}
                    maxLength={1500}
                    rows={3}
                    placeholder="Une précision, une question, un élément à transmettre…"
                    className="mt-2"
                  />
                  <div className="mt-2.5 flex items-center justify-between gap-3">
                    <span className="text-[11.5px] text-muted">{commentDraft.length} / 1500</span>
                    <Button
                      size="sm"
                      variant="secondary"
                      icon={MessageSquare}
                      loading={commentMutation.isPending}
                      disabled={commentDraft.trim().length === 0}
                      onClick={() => void submitComment()}
                    >
                      Publier le commentaire
                    </Button>
                  </div>
                </div>
              ) : null}
            </Card>
          ) : null}

          <Card className="p-5">
            <h2 className="font-display text-[19px] font-semibold text-ink">Informations</h2>
            <dl className="mt-3 space-y-2.5 text-[13px]">
              <div className="flex items-start justify-between gap-3">
                <dt className="text-muted">Processus</dt>
                <dd className="text-right font-semibold text-ink">{request.process.name}</dd>
              </div>
              <div className="flex items-start justify-between gap-3">
                <dt className="text-muted">Version</dt>
                <dd className="text-right font-semibold text-ink">
                  v{request.version.versionNumber}
                  {request.version.publishedAt ? (
                    <span className="block text-[11.5px] font-medium text-muted">
                      publiée le {formatDateTime(request.version.publishedAt)}
                    </span>
                  ) : null}
                </dd>
              </div>
              <div className="flex items-start justify-between gap-3">
                <dt className="text-muted">Demandeur</dt>
                <dd className="flex items-center gap-2 text-right font-semibold text-ink">
                  <Avatar name={request.requester.name} size="xs" />
                  {request.requester.name}
                </dd>
              </div>
              {request.submittedAt ? (
                <div className="flex items-start justify-between gap-3">
                  <dt className="text-muted">Soumise le</dt>
                  <dd className="text-right font-medium text-ink">
                    {formatDateTime(request.submittedAt)}
                  </dd>
                </div>
              ) : null}
              {request.decidedAt ? (
                <div className="flex items-start justify-between gap-3">
                  <dt className="text-muted">Décision finale</dt>
                  <dd className="text-right font-medium text-ink">
                    {formatDateTime(request.decidedAt)}
                  </dd>
                </div>
              ) : null}
              {request.reference ? (
                <div className="flex items-start justify-between gap-3">
                  <dt className="text-muted">Référence</dt>
                  <dd className="font-mono text-[12px] font-semibold text-ink">
                    {request.reference}
                  </dd>
                </div>
              ) : null}
            </dl>
            {requesterEvent?.createdAt ? (
              <p className="mt-3 border-t border-line pt-3 text-[11.5px] text-muted">
                Circuit calculé d’après la version {request.version.versionNumber} en vigueur à la
                soumission.
              </p>
            ) : null}
          </Card>

          {!isDraft && workflow.nodes.some((node) => node.type === "condition") ? (
            <Card className="p-5">
              <h2 className="font-display text-[19px] font-semibold text-ink">Règles évaluées</h2>
              <ul className="mt-3 space-y-2.5">
                {workflow.nodes
                  .filter((node) => node.type === "condition")
                  .map((node) => (
                    <li key={node.id} className="text-[12.5px] leading-relaxed text-ink-soft">
                      <span className="block font-semibold text-ink">
                        {node.label || "Condition"}
                      </span>
                      {node.type === "condition"
                        ? node.rules
                            .map((rule) => {
                              const field = formSchema.fields.find(
                                (item) => item.id === rule.fieldId,
                              );
                              return field ? describeRule(rule, field) : "Champ introuvable";
                            })
                            .join(" et ")
                        : null}
                    </li>
                  ))}
              </ul>
            </Card>
          ) : null}
        </div>
      </div>

      <ConfirmDialog
        open={confirmAction !== null}
        onOpenChange={(open) => {
          if (!open) setConfirmAction(null);
        }}
        tone={confirmAction === "refused" ? "danger" : "default"}
        title={
          confirmAction === "refused"
            ? "Refuser cette demande ?"
            : confirmAction === "approved"
              ? "Approuver cette étape ?"
              : ""
        }
        description={
          confirmAction === "refused"
            ? "Le parcours s’arrête immédiatement : les autres validations en attente sont annulées et le demandeur est informé."
            : "Votre approbation est enregistrée et le circuit passe à l’étape suivante."
        }
        confirmLabel={confirmAction === "refused" ? "Refuser la demande" : "Approuver"}
        onConfirm={confirmDecision}
      >
        {activeTask ? (
          <div className="space-y-3">
            <div className="rounded-xl border border-line bg-cream/60 px-3.5 py-2.5 text-[13px]">
              <div className="font-bold text-ink">{activeTask.nodeLabel}</div>
              <div className="mt-0.5 text-[12px] text-muted">
                {request.title || request.process.name} · {request.reference}
              </div>
            </div>
            {comment.trim() ? (
              <blockquote
                className={cn(
                  "rounded-xl border-l-[3px] px-3.5 py-2.5 text-[13px] leading-relaxed",
                  confirmAction === "refused"
                    ? "border-brick-500 bg-brick-50 text-brick-700"
                    : "border-forest-300 bg-cream/70 text-ink-soft",
                )}
              >
                {comment.trim()}
              </blockquote>
            ) : (
              <p className="text-[12.5px] text-muted">
                Aucun commentaire ne sera ajouté à cette décision.
              </p>
            )}
          </div>
        ) : null}
      </ConfirmDialog>

      <ConfirmDialog
        open={deleteOpen}
        onOpenChange={setDeleteOpen}
        tone="danger"
        title="Supprimer ce brouillon ?"
        description="Le brouillon et ses pièces jointes seront définitivement supprimés. Cette action est irréversible."
        confirmLabel="Supprimer le brouillon"
        onConfirm={async () => {
          try {
            await deleteMutation.mutateAsync();
            toast.success("Brouillon supprimé");
            await Promise.all([
              queryClient.invalidateQueries({ queryKey: ["requests"] }),
              queryClient.invalidateQueries({ queryKey: ["dashboard"] }),
            ]);
            navigate(`${base}/demandes`, { replace: true });
          } catch (error) {
            toastApiError(error);
          }
        }}
      >
        <p className="text-[13px] text-ink-soft">
          {request.title || request.process.name} — {formSchema.fields.length} champ
          {formSchema.fields.length > 1 ? "s" : ""} renseigné
          {formSchema.fields.length > 1 ? "s" : ""}.
        </p>
      </ConfirmDialog>
    </div>
  );
}
