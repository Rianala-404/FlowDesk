import {
  ArrowRight,
  ArrowUpRight,
  BadgeCheck,
  BadgeX,
  CheckCircle2,
  ClipboardCheck,
  Clock3,
  FileText,
  Gauge,
  Inbox,
  Plus,
  Send,
  Sparkles,
  X,
} from "lucide-react";
import { useState } from "react";
import { Link } from "react-router-dom";
import type {
  ActivityItemDTO,
  DashboardResponse,
  RequestListItemDTO,
  TaskQueueItemDTO,
} from "@shared/api";
import { formatDateTime } from "@shared/format";
import { Avatar, Badge, Button, Card, Skeleton, StatusBadge } from "@/components/ui";
import { useAuth, useAppBase } from "@/lib/auth";
import { useDashboard } from "@/lib/queries";
import {
  cn,
  firstName,
  formatHours,
  formatPercent,
  greeting,
  todayLabel,
  waitSince,
  timeAgo,
} from "@/lib/utils";

const DEMO_GUIDE_KEY = "flowdesk.demo-guide-dismissed";

function activityText(item: ActivityItemDTO): string {
  const actor = item.actorName ?? "Un collaborateur";
  switch (item.type) {
    case "submitted":
      return `${actor} a soumis « ${item.title} »`;
    case "step_approved":
      return `${actor} a approuvé « ${item.label ?? "une validation"} »`;
    case "step_refused":
      return `${actor} a refusé « ${item.label ?? "une validation"} »`;
    case "approved":
      return `« ${item.title} » a été approuvée`;
    case "refused":
      return `« ${item.title} » a été refusée`;
    default:
      return `${actor} a mis à jour « ${item.title} »`;
  }
}

function activityIcon(type: string) {
  if (type === "submitted") return { icon: Send, className: "bg-sky-50 text-sky-700" };
  if (type === "step_approved")
    return { icon: CheckCircle2, className: "bg-forest-50 text-forest-700" };
  if (type === "step_refused" || type === "refused")
    return { icon: BadgeX, className: "bg-brick-50 text-brick-600" };
  return { icon: BadgeCheck, className: "bg-forest-50 text-forest-700" };
}

function DemoGuide({ base }: { base: string }) {
  const [dismissed, setDismissed] = useState(() => {
    try {
      return localStorage.getItem(DEMO_GUIDE_KEY) === "1";
    } catch {
      return false;
    }
  });
  if (dismissed) return null;
  const steps = [
    "Ouvrez « Processus » et parcourez le circuit de la note de frais.",
    "Basculez sur Hery (Employé) et soumettez une note de frais supérieure à 500 000 Ar.",
    "Basculez sur Rado, puis Fanja et Aina pour valider les étapes.",
    "Revenez sur Aina : la demande, l’historique et les statistiques sont à jour.",
  ];
  return (
    <Card className="relative overflow-hidden border-forest-200 bg-forest-50/70 p-5 sm:p-6">
      <div className="flex items-start justify-between gap-4">
        <div className="flex items-center gap-2.5">
          <span className="flex size-8 items-center justify-center rounded-lg bg-forest-700 text-cream">
            <Sparkles className="size-4" aria-hidden />
          </span>
          <div>
            <h2 className="font-display text-[19px] font-semibold leading-tight text-ink">
              Parcours conseillé dans la démo
            </h2>
            <p className="text-[12.5px] text-muted">Environ 3 minutes, sans inscription.</p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => {
            setDismissed(true);
            try {
              localStorage.setItem(DEMO_GUIDE_KEY, "1");
            } catch {
              // Stockage local indisponible : le guide reste simplement masqué pour cette visite.
            }
          }}
          className="rounded-lg p-1.5 text-muted transition hover:bg-forest-100 hover:text-ink"
          aria-label="Masquer le parcours conseillé"
        >
          <X className="size-4" aria-hidden />
        </button>
      </div>
      <ol className="mt-4 grid gap-2.5 sm:grid-cols-2">
        {steps.map((step, index) => (
          <li
            key={step}
            className="flex items-start gap-2.5 rounded-xl border border-forest-100 bg-surface/80 px-3.5 py-2.5 text-[13px] leading-relaxed text-ink-soft"
          >
            <span className="flex size-5 shrink-0 items-center justify-center rounded-full bg-forest-700 font-display text-[11.5px] font-bold text-cream">
              {index + 1}
            </span>
            {step}
          </li>
        ))}
      </ol>
      <div className="mt-4 flex flex-wrap gap-3 text-[12.5px] font-semibold text-forest-800">
        <Link to={`${base}/processus`} className="inline-flex items-center gap-1 hover:underline">
          Voir les processus <ArrowUpRight className="size-3.5" aria-hidden />
        </Link>
        <Link
          to={`${base}/demandes/nouvelle`}
          className="inline-flex items-center gap-1 hover:underline"
        >
          Nouvelle demande <ArrowUpRight className="size-3.5" aria-hidden />
        </Link>
      </div>
    </Card>
  );
}

function SimpleRequestRow({ item, base }: { item: RequestListItemDTO; base: string }) {
  const pending = item.pendingTasks[0];
  return (
    <Link
      to={`${base}/demandes/${item.id}`}
      className="group flex items-start gap-3 rounded-xl px-3 py-3 transition hover:bg-forest-50/70"
    >
      <span className="mt-0.5">
        <StatusBadge status={item.status} />
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
          <span className="truncate text-[14px] font-bold text-ink group-hover:text-forest-900">
            {item.title}
          </span>
          <span className="font-mono text-[11px] font-medium text-muted">
            {item.reference ?? "Sans référence"}
          </span>
        </span>
        <span className="mt-1 block text-[12.5px] text-muted">
          {item.processName}
          {item.status === "draft"
            ? " · brouillon à compléter"
            : pending
              ? ` · en attente : ${pending.nodeLabel} (${pending.assigneeLabel})`
              : ` · mis à jour ${timeAgo(item.updatedAt)}`}
        </span>
      </span>
      <ArrowUpRight
        className="mt-1 size-4 shrink-0 text-muted transition group-hover:text-forest-700"
        aria-hidden
      />
    </Link>
  );
}

function TaskCard({ task, base }: { task: TaskQueueItemDTO; base: string }) {
  return (
    <Link
      to={`${base}/demandes/${task.requestId}`}
      className="group flex flex-col rounded-2xl border border-amber-200 bg-surface p-4 shadow-card transition hover:-translate-y-0.5 hover:border-amber-300 hover:shadow-lift"
    >
      <div className="flex items-center justify-between gap-2">
        <span className="inline-flex min-w-0 items-center gap-1.5 text-[12px] font-semibold text-muted">
          <ClipboardCheck className="size-3.5 shrink-0 text-forest-600" aria-hidden />
          <span className="truncate">{task.processName}</span>
        </span>
        <span className="shrink-0 font-mono text-[11px] font-semibold text-muted">
          {task.reference}
        </span>
      </div>
      <h3 className="mt-2 line-clamp-2 font-display text-[19px] font-semibold leading-snug text-ink group-hover:text-forest-900">
        {task.title}
      </h3>
      <div className="mt-2 flex items-center gap-2 text-[12.5px] text-muted">
        <Avatar name={task.requesterName} size="xs" />
        <span className="truncate">{task.requesterName}</span>
        <span aria-hidden>·</span>
        <span className="inline-flex items-center gap-1 whitespace-nowrap">
          <Clock3 className="size-3" aria-hidden />
          depuis {waitSince(task.submittedAt)}
        </span>
      </div>
      <div className="mt-3 flex items-center justify-between gap-2 border-t border-line pt-3">
        <Badge tone={task.fallback ? "amber" : "ochre"}>
          {task.fallback ? "Responsable indisponible" : task.nodeLabel}
        </Badge>
        <span className="inline-flex items-center gap-1 text-[12.5px] font-bold text-forest-700 group-hover:text-forest-900">
          Traiter
          <ArrowRight className="size-3.5 transition group-hover:translate-x-0.5" aria-hidden />
        </span>
      </div>
    </Link>
  );
}

function AdminOverview({ data, base }: { data: DashboardResponse; base: string }) {
  const stats = data.stats!;
  const kpis = [
    {
      key: "submitted",
      label: "Demandes soumises",
      value: String(stats.submitted),
      hint:
        stats.submitted > 0
          ? `${stats.pending} en attente · ${stats.inProgress} en cours`
          : "Aucune demande pour le moment",
      icon: FileText,
      tone: "bg-forest-50 text-forest-700",
    },
    {
      key: "rate",
      label: "Taux d’approbation",
      value: formatPercent(stats.approvalRate),
      hint:
        stats.decided > 0
          ? `${stats.approved} approuvée${stats.approved > 1 ? "s" : ""} · ${stats.refused} refusée${stats.refused > 1 ? "s" : ""}`
          : "Aucune décision finale",
      icon: Gauge,
      tone: "bg-ochre-50 text-ochre-600",
    },
    {
      key: "delay",
      label: "Délai moyen",
      value: formatHours(stats.avgProcessingHours),
      hint:
        stats.avgProcessingHours !== null
          ? "Entre soumission et décision finale"
          : "Pas encore de demande décidée",
      icon: Clock3,
      tone: "bg-sky-50 text-sky-700",
    },
    {
      key: "circulation",
      label: "En circulation",
      value: String(stats.pending + stats.inProgress),
      hint: "Demandes en attente d’une validation",
      icon: Inbox,
      tone: "bg-amber-50 text-amber-700",
    },
  ];

  const maxSubmitted = Math.max(1, ...data.byProcess.map((item) => item.submitted));

  return (
    <div className="space-y-5">
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {kpis.map((kpi) => {
          const Icon = kpi.icon;
          return (
            <Card key={kpi.label} className="p-5">
              <div className="flex items-start justify-between gap-3">
                <span className="text-[12.5px] font-bold uppercase tracking-[0.08em] text-muted">
                  {kpi.label}
                </span>
                <span
                  className={cn("flex size-8 items-center justify-center rounded-lg", kpi.tone)}
                >
                  <Icon className="size-4" aria-hidden />
                </span>
              </div>
              <div
                className="mt-3 font-display text-[36px] font-semibold leading-none tracking-[-0.02em] text-ink"
                data-testid={`kpi-${kpi.key}`}
              >
                {kpi.value}
              </div>
              <p className="mt-2 text-[12.5px] leading-snug text-muted">{kpi.hint}</p>
            </Card>
          );
        })}
      </div>

      <div className="grid gap-5 xl:grid-cols-[1.05fr_0.95fr]">
        <Card className="p-5 sm:p-6">
          <div className="flex items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-[21px] font-semibold text-ink">
                Répartition par processus
              </h2>
              <p className="mt-0.5 text-[12.5px] text-muted">
                Demandes soumises, tous statuts confondus.
              </p>
            </div>
          </div>
          {data.byProcess.length === 0 ? (
            <p className="mt-6 rounded-xl border border-dashed border-line px-4 py-6 text-center text-[13px] text-muted">
              Les statistiques apparaîtront dès la première demande soumise.
            </p>
          ) : (
            <>
              <div className="mt-5 space-y-4">
                {data.byProcess.map((item) => {
                  const segments = [
                    { value: item.approved, className: "bg-forest-600", label: "approuvées" },
                    { value: item.refused, className: "bg-brick-500", label: "refusées" },
                    { value: item.inProgress, className: "bg-sky-500", label: "en cours" },
                    { value: item.pending, className: "bg-amber-400", label: "en attente" },
                  ];
                  return (
                    <Link
                      key={item.processId}
                      to={`${base}/demandes?scope=all&processId=${item.processId}`}
                      className="group block rounded-xl px-2 py-1.5 transition hover:bg-forest-50/60"
                    >
                      <div className="flex items-baseline justify-between gap-3">
                        <span className="truncate text-[13.5px] font-bold text-ink group-hover:text-forest-900">
                          {item.name}
                        </span>
                        <span className="shrink-0 text-[12.5px] font-semibold text-muted">
                          {item.submitted} demande{item.submitted > 1 ? "s" : ""}
                        </span>
                      </div>
                      <div
                        className="mt-2 flex h-2.5 w-full overflow-hidden rounded-full bg-cream"
                        aria-hidden
                      >
                        {segments.map((segment) =>
                          segment.value > 0 ? (
                            <span
                              key={segment.label}
                              className={cn("h-full", segment.className)}
                              style={{ width: `${(segment.value / maxSubmitted) * 100}%` }}
                            />
                          ) : null,
                        )}
                      </div>
                      <div className="mt-1.5 flex flex-wrap gap-x-3 gap-y-0.5 text-[11.5px] text-muted">
                        {segments
                          .filter((segment) => segment.value > 0)
                          .map((segment) => (
                            <span key={segment.label} className="inline-flex items-center gap-1">
                              <span
                                className={cn("size-1.5 rounded-full", segment.className)}
                                aria-hidden
                              />
                              {segment.value} {segment.label}
                            </span>
                          ))}
                      </div>
                    </Link>
                  );
                })}
              </div>
              <div className="mt-5 flex flex-wrap gap-x-4 gap-y-1 border-t border-line pt-3 text-[11.5px] text-muted">
                <span className="inline-flex items-center gap-1.5">
                  <span className="size-2 rounded-full bg-forest-600" aria-hidden /> Approuvées
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="size-2 rounded-full bg-brick-500" aria-hidden /> Refusées
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="size-2 rounded-full bg-sky-500" aria-hidden /> En cours
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="size-2 rounded-full bg-amber-400" aria-hidden /> En attente
                </span>
              </div>
            </>
          )}
        </Card>

        <Card className="p-5 sm:p-6">
          <h2 className="font-display text-[21px] font-semibold text-ink">Activité récente</h2>
          <p className="mt-0.5 text-[12.5px] text-muted">
            Les dernières soumissions et décisions de l’espace.
          </p>
          {data.recentActivity.length === 0 ? (
            <p className="mt-6 rounded-xl border border-dashed border-line px-4 py-6 text-center text-[13px] text-muted">
              Aucune activité pour le moment.
            </p>
          ) : (
            <ul className="mt-4 space-y-1">
              {data.recentActivity.slice(0, 7).map((item) => {
                const visual = activityIcon(item.type);
                const Icon = visual.icon;
                return (
                  <li key={item.id}>
                    <Link
                      to={`${base}/demandes/${item.requestId}`}
                      className="group flex items-start gap-3 rounded-xl px-2 py-2.5 transition hover:bg-forest-50/60"
                    >
                      <span
                        className={cn(
                          "mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-lg",
                          visual.className,
                        )}
                      >
                        <Icon className="size-3.5" aria-hidden />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block text-[13px] leading-snug text-ink-soft group-hover:text-ink">
                          {activityText(item)}
                        </span>
                        <span className="mt-0.5 block text-[11.5px] text-muted">
                          {item.reference ? (
                            <span className="font-mono">{item.reference}</span>
                          ) : null}
                          {" · "}
                          {timeAgo(item.createdAt)}
                        </span>
                      </span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
        </Card>
      </div>
    </div>
  );
}

function DashboardSkeleton() {
  return (
    <div className="space-y-6" aria-label="Chargement du tableau de bord" role="status">
      <div className="space-y-2">
        <Skeleton className="h-4 w-40" />
        <Skeleton className="h-10 w-72" />
        <Skeleton className="h-4 w-56" />
      </div>
      <Skeleton className="h-36 w-full rounded-2xl" />
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {Array.from({ length: 4 }).map((_, index) => (
          <Skeleton key={index} className="h-36 rounded-2xl" />
        ))}
      </div>
      <div className="grid gap-5 xl:grid-cols-2">
        <Skeleton className="h-80 rounded-2xl" />
        <Skeleton className="h-80 rounded-2xl" />
      </div>
    </div>
  );
}

export function DashboardPage() {
  const base = useAppBase();
  const { me } = useAuth();
  const { data, isPending, isError, refetch } = useDashboard();

  if (isPending) return <DashboardSkeleton />;
  if (isError || !data) {
    return (
      <Card className="p-8 text-center">
        <h1 className="font-display text-2xl font-semibold text-ink">
          Le tableau de bord n’a pas pu être chargé
        </h1>
        <p className="mt-1.5 text-sm text-muted">Vérifiez votre connexion puis réessayez.</p>
        <Button className="mt-4" onClick={() => void refetch()}>
          Réessayer
        </Button>
      </Card>
    );
  }

  const openRequests = data.myRequests.open.slice(0, 5);
  const recentRequests = data.myRequests.recent.slice(0, 4);

  return (
    <div className="space-y-7">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-[12px] font-bold uppercase tracking-[0.14em] text-forest-600">
            {todayLabel()}
          </p>
          <h1 className="mt-1 font-display text-[32px] font-semibold leading-tight tracking-[-0.02em] text-ink sm:text-[38px]">
            {greeting()}, {me ? firstName(me.user.name) : ""}.
          </h1>
          <p className="mt-1.5 text-[14.5px] text-muted">
            {data.isAdmin
              ? "Voici l’activité réelle de votre espace de travail."
              : data.myTasks.length > 0
                ? "Des demandes attendent votre décision, et vos propres demandes avancent."
                : "Retrouvez vos demandes en cours et démarrez un nouveau parcours."}
          </p>
        </div>
        <Link
          to={`${base}/demandes/nouvelle`}
          className="inline-flex h-10 w-fit items-center gap-2 rounded-xl bg-forest-700 px-4 text-sm font-semibold text-cream shadow-[inset_0_1px_0_rgba(255,255,255,0.12),0_8px_18px_-10px_rgba(20,49,39,0.75)] transition hover:bg-forest-800"
        >
          <Plus className="size-4" aria-hidden />
          Nouvelle demande
        </Link>
      </div>

      {me?.membership.sandbox ? <DemoGuide base={base} /> : null}

      {data.myTasks.length > 0 ? (
        <section aria-labelledby="tasks-title">
          <div className="mb-3 flex items-end justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <h2 id="tasks-title" className="font-display text-[23px] font-semibold text-ink">
                À traiter
              </h2>
              <Badge tone="amber">{data.myTasks.length}</Badge>
            </div>
            <Link
              to={`${base}/demandes?scope=assigned`}
              className="text-[13px] font-semibold text-forest-700 hover:text-forest-900"
            >
              Voir la file →
            </Link>
          </div>
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {data.myTasks.slice(0, 6).map((task) => (
              <TaskCard key={task.taskId} task={task} base={base} />
            ))}
          </div>
        </section>
      ) : null}

      {data.stats ? <AdminOverview data={data} base={base} /> : null}

      <div className="grid gap-5 xl:grid-cols-[1.05fr_0.95fr]">
        <Card className="p-5 sm:p-6">
          <div className="flex items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-[21px] font-semibold text-ink">
                Mes demandes en cours
              </h2>
              <p className="mt-0.5 text-[12.5px] text-muted">
                {data.myRequests.counts.draft +
                  data.myRequests.counts.pending +
                  data.myRequests.counts.in_progress >
                0
                  ? `${data.myRequests.counts.draft} brouillon${data.myRequests.counts.draft > 1 ? "s" : ""} · ${data.myRequests.counts.pending} en attente · ${data.myRequests.counts.in_progress} en cours`
                  : "Aucune demande ouverte pour le moment."}
              </p>
            </div>
            <Link
              to={`${base}/demandes?scope=mine`}
              className="shrink-0 text-[13px] font-semibold text-forest-700 hover:text-forest-900"
            >
              Tout voir →
            </Link>
          </div>
          {openRequests.length === 0 ? (
            <div className="mt-5 rounded-xl border border-dashed border-line px-4 py-6 text-center">
              <p className="text-[13px] text-muted">Vous n’avez pas de demande en cours.</p>
              <Link
                to={`${base}/demandes/nouvelle`}
                className="mt-2 inline-flex items-center gap-1 text-[13px] font-semibold text-forest-700 hover:text-forest-900"
              >
                Créer une demande <ArrowRight className="size-3.5" aria-hidden />
              </Link>
            </div>
          ) : (
            <div className="-mx-1 mt-3 divide-y divide-line/70">
              {openRequests.map((item) => (
                <SimpleRequestRow key={item.id} item={item} base={base} />
              ))}
            </div>
          )}
          {recentRequests.length > 0 ? (
            <div className="mt-4 border-t border-line pt-4">
              <div className="px-1 text-[11.5px] font-bold uppercase tracking-[0.12em] text-muted">
                Décisions récentes
              </div>
              <div className="-mx-1 mt-1.5 divide-y divide-line/70">
                {recentRequests.map((item) => (
                  <SimpleRequestRow key={item.id} item={item} base={base} />
                ))}
              </div>
            </div>
          ) : null}
        </Card>

        <div className="space-y-5">
          <Card className="p-5 sm:p-6">
            <div className="flex items-center justify-between gap-3">
              <div>
                <h2 className="font-display text-[21px] font-semibold text-ink">
                  Démarrer une demande
                </h2>
                <p className="mt-0.5 text-[12.5px] text-muted">
                  Les processus publiés à votre disposition.
                </p>
              </div>
            </div>
            {data.processesToStart.length === 0 ? (
              <p className="mt-4 rounded-xl border border-dashed border-line px-4 py-5 text-center text-[13px] text-muted">
                Aucun processus publié pour le moment.
              </p>
            ) : (
              <div className="mt-4 grid gap-3 sm:grid-cols-2">
                {data.processesToStart.map((process, index) => (
                  <Link
                    key={process.id}
                    to={`${base}/demandes/nouvelle/${process.id}`}
                    className="group flex flex-col rounded-xl border border-line bg-cream/50 p-3.5 transition hover:border-forest-300 hover:bg-forest-50/60"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className={cn(
                          "flex size-8 items-center justify-center rounded-lg font-display text-[15px] font-bold",
                          index % 3 === 0
                            ? "bg-forest-100 text-forest-800"
                            : index % 3 === 1
                              ? "bg-ochre-100 text-ochre-700"
                              : "bg-sky-100 text-sky-800",
                        )}
                        aria-hidden
                      >
                        {process.name.charAt(0)}
                      </span>
                      <ArrowUpRight
                        className="size-4 text-muted transition group-hover:text-forest-700"
                        aria-hidden
                      />
                    </div>
                    <span className="mt-2.5 text-[13.5px] font-bold leading-snug text-ink group-hover:text-forest-900">
                      {process.name}
                    </span>
                    <span className="mt-1 line-clamp-2 text-[12px] leading-relaxed text-muted">
                      {process.description}
                    </span>
                  </Link>
                ))}
              </div>
            )}
          </Card>

          {data.myRecentDecisions.length > 0 ? (
            <Card className="p-5 sm:p-6">
              <h2 className="font-display text-[21px] font-semibold text-ink">
                Mes dernières décisions
              </h2>
              <ul className="mt-3 space-y-1">
                {data.myRecentDecisions.map((decision) => (
                  <li key={decision.eventId}>
                    <Link
                      to={`${base}/demandes/${decision.requestId}`}
                      className="group flex items-start gap-3 rounded-xl px-2 py-2.5 transition hover:bg-forest-50/60"
                    >
                      <span
                        className={cn(
                          "mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-lg",
                          decision.decision === "approved"
                            ? "bg-forest-50 text-forest-700"
                            : "bg-brick-50 text-brick-600",
                        )}
                      >
                        {decision.decision === "approved" ? (
                          <CheckCircle2 className="size-3.5" aria-hidden />
                        ) : (
                          <BadgeX className="size-3.5" aria-hidden />
                        )}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                          <span className="truncate text-[13px] font-bold text-ink">
                            {decision.title}
                          </span>
                          <Badge tone={decision.decision === "approved" ? "green" : "red"}>
                            {decision.decision === "approved" ? "Approuvée" : "Refusée"}
                          </Badge>
                        </span>
                        <span className="mt-0.5 block text-[12px] text-muted">
                          {decision.nodeLabel ?? "Validation"} ·{" "}
                          {formatDateTime(decision.createdAt)}
                        </span>
                        {decision.comment ? (
                          <span className="mt-1 block line-clamp-2 text-[12px] italic text-ink-soft">
                            « {decision.comment} »
                          </span>
                        ) : null}
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            </Card>
          ) : null}
        </div>
      </div>
    </div>
  );
}
