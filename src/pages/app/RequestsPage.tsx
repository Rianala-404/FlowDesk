import { keepPreviousData, useQuery } from "@tanstack/react-query";
import {
  ArrowUpRight,
  ChevronRight,
  Inbox,
  Plus,
  Search,
  SlidersHorizontal,
  X,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import type { ProcessListItemDTO, RequestListItemDTO, RequestListResponse } from "@shared/api";
import { REQUEST_STATUS_LABELS } from "@shared/labels";
import { Avatar, Button, Card, EmptyState, Select, Skeleton, StatusBadge } from "@/components/ui";
import { apiFetch, buildQuery } from "@/lib/api";
import { useAuth, useAppBase } from "@/lib/auth";
import { cn, timeAgo } from "@/lib/utils";

type Scope = "mine" | "assigned" | "all";

function useDebouncedValue<T>(value: T, delay = 300): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), delay);
    return () => clearTimeout(timer);
  }, [value, delay]);
  return debounced;
}

function RequestRow({
  item,
  base,
  showRequester,
}: {
  item: RequestListItemDTO;
  base: string;
  showRequester: boolean;
}) {
  const pending = item.pendingTasks.find((entry) => entry.mine) ?? item.pendingTasks[0];
  return (
    <tr className="group border-t border-line/70 transition hover:bg-forest-50/50">
      <td className="py-3.5 pl-5 pr-3">
        <div className="flex items-start gap-2">
          <span className="min-w-0">
            <Link
              to={`${base}/demandes/${item.id}`}
              className="block truncate text-[14px] font-bold text-ink outline-offset-4 group-hover:text-forest-900"
            >
              {item.title}
            </Link>
            <span className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11.5px] text-muted">
              <span className="font-mono font-semibold">{item.reference ?? "Brouillon"}</span>
              <span aria-hidden>·</span>
              <span>{item.processName}</span>
            </span>
          </span>
        </div>
      </td>
      {showRequester ? (
        <td className="px-3 py-3.5">
          <span className="flex items-center gap-2">
            <Avatar name={item.requesterName} size="xs" />
            <span className="truncate text-[13px] font-medium text-ink-soft">
              {item.requesterName}
            </span>
          </span>
        </td>
      ) : null}
      <td className="px-3 py-3.5">
        <StatusBadge status={item.status} />
      </td>
      <td className="max-w-[240px] px-3 py-3.5">
        <span
          className={cn(
            "block truncate text-[13px]",
            pending?.mine ? "font-bold text-amber-800" : "text-ink-soft",
          )}
        >
          {pending ? pending.nodeLabel : item.status === "draft" ? "À compléter et soumettre" : "—"}
        </span>
        <span className="mt-0.5 block truncate text-[11.5px] text-muted">
          {item.status === "pending" || item.status === "in_progress"
            ? pending
              ? pending.assigneeLabel
              : "—"
            : item.status === "draft"
              ? "Visible uniquement par vous"
              : `Mise à jour ${timeAgo(item.updatedAt)}`}
        </span>
      </td>
      <td className="px-3 py-3.5 text-right text-[12px] text-muted whitespace-nowrap">
        {timeAgo(item.submittedAt ?? item.updatedAt)}
      </td>
      <td className="py-3.5 pl-1 pr-4 text-right">
        <Link
          to={`${base}/demandes/${item.id}`}
          aria-label={`Ouvrir la demande ${item.title}`}
          className="inline-flex size-8 items-center justify-center rounded-lg text-muted transition group-hover:bg-forest-700 group-hover:text-cream"
        >
          <ChevronRight className="size-4" aria-hidden />
        </Link>
      </td>
    </tr>
  );
}

function RequestMobileCard({ item, base }: { item: RequestListItemDTO; base: string }) {
  const pending = item.pendingTasks.find((entry) => entry.mine) ?? item.pendingTasks[0];
  return (
    <Link
      to={`${base}/demandes/${item.id}`}
      className="block rounded-2xl border border-line bg-surface p-4 shadow-card transition active:scale-[0.995]"
    >
      <div className="flex items-center justify-between gap-2">
        <span className="font-mono text-[11.5px] font-semibold text-muted">
          {item.reference ?? "Brouillon"}
        </span>
        <StatusBadge status={item.status} />
      </div>
      <div className="mt-2 text-[15px] font-bold leading-snug text-ink">{item.title}</div>
      <div className="mt-1 text-[12.5px] text-muted">{item.processName}</div>
      <div className="mt-3 flex items-center justify-between gap-3 border-t border-line/70 pt-3">
        <span className="flex min-w-0 items-center gap-2 text-[12.5px] text-ink-soft">
          <Avatar name={item.requesterName} size="xs" />
          <span className="truncate">{item.requesterName}</span>
        </span>
        <span className="shrink-0 text-[11.5px] text-muted">
          {timeAgo(item.submittedAt ?? item.updatedAt)}
        </span>
      </div>
      {pending || item.status === "draft" ? (
        <div
          className={cn(
            "mt-3 rounded-lg px-3 py-2 text-[12px] font-medium",
            pending?.mine ? "bg-amber-50 text-amber-800" : "bg-cream text-muted",
          )}
        >
          {pending ? `${pending.nodeLabel} · ${pending.assigneeLabel}` : "À compléter et soumettre"}
        </div>
      ) : null}
    </Link>
  );
}

export function RequestsPage() {
  const base = useAppBase();
  const { me } = useAuth();
  const isAdmin = me?.membership.isAdmin ?? false;
  const [searchParams, setSearchParams] = useSearchParams();
  const requestedScope = searchParams.get("scope");
  const scope: Scope =
    requestedScope === "assigned"
      ? "assigned"
      : requestedScope === "mine"
        ? "mine"
        : requestedScope === "all" && isAdmin
          ? "all"
          : isAdmin
            ? "all"
            : "mine";
  const status = searchParams.get("status") ?? "";
  const processId = searchParams.get("processId") ?? "";
  const searchParam = searchParams.get("search") ?? "";
  const [searchInput, setSearchInput] = useState(searchParam);
  const debouncedSearch = useDebouncedValue(searchInput, 300);

  const updateParams = (patch: Record<string, string | null>) => {
    const next = new URLSearchParams(searchParams);
    for (const [key, value] of Object.entries(patch)) {
      if (value === null || value === "") next.delete(key);
      else next.set(key, value);
    }
    setSearchParams(next, { replace: true });
  };

  useEffect(() => {
    if (debouncedSearch !== searchParam) {
      updateParams({ search: debouncedSearch || null });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [debouncedSearch]);

  const query = useQuery({
    queryKey: ["requests", me?.membership.id, scope, status, processId, debouncedSearch],
    queryFn: () =>
      apiFetch<RequestListResponse>(
        `/requests${buildQuery({
          scope,
          status: status || undefined,
          processId: processId || undefined,
          search: debouncedSearch || undefined,
        })}`,
      ),
    enabled: Boolean(me),
    placeholderData: keepPreviousData,
  });

  const processOptionsQuery = useQuery({
    queryKey: ["process-options", me?.membership.id],
    queryFn: async () => {
      if (isAdmin) {
        const result = await apiFetch<{ processes: ProcessListItemDTO[] }>("/processes");
        return result.processes.map((process) => ({ id: process.id, name: process.name }));
      }
      const result = await apiFetch<{ processes: { id: string; name: string }[] }>(
        "/requests/processes",
      );
      return result.processes.map((process) => ({ id: process.id, name: process.name }));
    },
    enabled: Boolean(me),
    staleTime: 60_000,
  });

  const processOptions = useMemo(() => {
    const map = new Map<string, string>();
    for (const option of processOptionsQuery.data ?? []) map.set(option.id, option.name);
    for (const item of query.data?.requests ?? []) {
      if (!map.has(item.processId)) map.set(item.processId, item.processName);
    }
    return [...map.entries()].map(([id, name]) => ({ id, name }));
  }, [processOptionsQuery.data, query.data]);

  const hasFilters = Boolean(status || processId || debouncedSearch);
  const requests = query.data?.requests ?? [];
  const summary = query.data?.summary ?? { toTreat: 0, mineOpen: 0 };
  const showRequester = scope !== "mine" || requests.some((item) => !item.isMine);
  const requestedTabs: Array<{ key: Scope; label: string; count?: number }> = isAdmin
    ? [
        { key: "all", label: "Toutes les demandes" },
        { key: "assigned", label: "À traiter", count: summary.toTreat },
        { key: "mine", label: "Mes demandes", count: summary.mineOpen },
      ]
    : [
        { key: "mine", label: "Mes demandes", count: summary.mineOpen },
        { key: "assigned", label: "À traiter", count: summary.toTreat },
      ];

  const emptyTitle =
    scope === "assigned"
      ? "Aucune validation en attente"
      : scope === "all"
        ? "Aucune demande dans l’espace"
        : "Aucune demande pour le moment";
  const emptyDescription =
    scope === "assigned"
      ? "Les demandes qui vous sont attribuées, directement ou via vos rôles, apparaîtront ici."
      : hasFilters
        ? "Aucune demande ne correspond à ces filtres. Essayez une autre recherche ou réinitialisez les filtres."
        : scope === "all"
          ? "Les demandes soumises par les collaborateurs apparaîtront ici dès leur première soumission."
          : "Créez une demande à partir d’un processus publié : elle apparaîtra ici et vous pourrez suivre chaque validation.";

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="font-display text-[32px] font-semibold leading-tight tracking-[-0.02em] text-ink sm:text-[36px]">
            Demandes
          </h1>
          <p className="mt-1.5 max-w-2xl text-[14.5px] text-muted">
            Suivez vos demandes, retrouvez celles à valider et recherchez par référence, titre ou
            demandeur.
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

      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div
          className="flex w-fit max-w-full items-center gap-1 overflow-x-auto rounded-xl border border-line bg-cream/80 p-1 scrollbar-none"
          role="tablist"
          aria-label="Vue des demandes"
        >
          {requestedTabs.map((tab) => {
            const active = scope === tab.key;
            return (
              <button
                key={tab.key}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => updateParams({ scope: tab.key, status: null, processId: null })}
                className={cn(
                  "inline-flex h-9 shrink-0 items-center gap-2 whitespace-nowrap rounded-lg px-3.5 text-[13.5px] font-semibold transition",
                  active
                    ? "bg-surface text-ink shadow-[0_1px_3px_rgba(22,36,29,0.12)]"
                    : "text-muted hover:text-ink",
                )}
              >
                {tab.label}
                {tab.count !== undefined ? (
                  <span
                    className={cn(
                      "flex h-5 min-w-5 items-center justify-center rounded-full px-1.5 text-[11px] font-bold",
                      tab.key === "assigned" && tab.count > 0
                        ? "bg-ochre-100 text-ochre-700"
                        : "bg-paper text-muted",
                    )}
                  >
                    {tab.count}
                  </span>
                ) : null}
              </button>
            );
          })}
        </div>

        <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center lg:flex-nowrap">
          <div className="relative min-w-0 flex-1 sm:w-[230px] sm:flex-none">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted"
              aria-hidden
            />
            <input
              type="search"
              value={searchInput}
              onChange={(event) => setSearchInput(event.target.value)}
              placeholder="Référence, titre, demandeur…"
              aria-label="Rechercher une demande"
              className="h-10 w-full rounded-xl border border-line-strong bg-surface pl-9 pr-3 text-[13.5px] text-ink shadow-[inset_0_1px_2px_rgba(22,36,29,0.04)] placeholder:text-muted/60 focus:border-forest-500 focus:ring-4 focus:ring-forest-500/15 focus-visible:outline-none"
            />
          </div>
          <div className="grid w-full grid-cols-2 gap-2 sm:flex sm:w-auto sm:flex-wrap">
            <Select
              aria-label="Filtrer par statut"
              value={status}
              onChange={(event) => updateParams({ status: event.target.value || null })}
              className="h-10 w-full text-[13px] sm:w-[162px]"
            >
              <option value="">Tous les statuts</option>
              {Object.entries(REQUEST_STATUS_LABELS).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </Select>
            <Select
              aria-label="Filtrer par processus"
              value={processId}
              onChange={(event) => updateParams({ processId: event.target.value || null })}
              className="h-10 w-full text-[13px] sm:w-[204px]"
            >
              <option value="">Tous les processus</option>
              {processOptions.map((option) => (
                <option key={option.id} value={option.id}>
                  {option.name}
                </option>
              ))}
            </Select>
            {hasFilters ? (
              <Button
                variant="ghost"
                size="sm"
                className="h-10 shrink-0 px-2.5"
                aria-label="Réinitialiser les filtres"
                onClick={() => {
                  setSearchInput("");
                  updateParams({ status: null, processId: null, search: null });
                }}
              >
                <X className="size-4" aria-hidden />
                <span className="hidden xl:inline">Effacer</span>
              </Button>
            ) : null}
          </div>
        </div>
      </div>

      {query.isPending ? (
        <Card className="divide-y divide-line/70 overflow-hidden">
          {Array.from({ length: 6 }).map((_, index) => (
            <div key={index} className="flex items-center gap-4 px-5 py-4">
              <div className="min-w-0 flex-1 space-y-2">
                <Skeleton className="h-4 w-1/2 max-w-xs" />
                <Skeleton className="h-3 w-1/3 max-w-[180px]" />
              </div>
              <Skeleton className="hidden h-6 w-20 rounded-full sm:block" />
              <Skeleton className="hidden h-4 w-28 md:block" />
            </div>
          ))}
        </Card>
      ) : query.isError ? (
        <Card className="p-8 text-center">
          <h2 className="font-display text-xl font-semibold text-ink">
            Impossible de charger les demandes
          </h2>
          <p className="mt-1 text-sm text-muted">Vérifiez votre connexion puis réessayez.</p>
          <Button className="mt-4" onClick={() => void query.refetch()}>
            Réessayer
          </Button>
        </Card>
      ) : requests.length === 0 ? (
        <EmptyState
          icon={hasFilters ? SlidersHorizontal : Inbox}
          title={hasFilters ? "Aucun résultat" : emptyTitle}
          description={emptyDescription}
          action={
            hasFilters ? (
              <Button
                variant="secondary"
                onClick={() => {
                  setSearchInput("");
                  updateParams({ status: null, processId: null, search: null });
                }}
              >
                Réinitialiser les filtres
              </Button>
            ) : scope === "mine" ? (
              <Link
                to={`${base}/demandes/nouvelle`}
                className="inline-flex h-10 items-center gap-2 rounded-xl bg-forest-700 px-4 text-sm font-semibold text-cream transition hover:bg-forest-800"
              >
                <Plus className="size-4" aria-hidden />
                Nouvelle demande
              </Link>
            ) : undefined
          }
        />
      ) : (
        <>
          <div className="hidden overflow-hidden rounded-2xl border border-line bg-surface shadow-card md:block">
            <table className="w-full border-collapse text-left">
              <thead>
                <tr className="bg-cream/70 text-[11px] font-bold uppercase tracking-[0.1em] text-muted">
                  <th scope="col" className="py-3 pl-5 pr-3 font-bold">
                    Demande
                  </th>
                  {showRequester ? (
                    <th scope="col" className="px-3 py-3 font-bold">
                      Demandeur
                    </th>
                  ) : null}
                  <th scope="col" className="px-3 py-3 font-bold">
                    Statut
                  </th>
                  <th scope="col" className="px-3 py-3 font-bold">
                    Étape en cours
                  </th>
                  <th scope="col" className="px-3 py-3 text-right font-bold">
                    Souvenue
                  </th>
                  <th scope="col" className="py-3 pr-4">
                    <span className="sr-only">Ouvrir</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {requests.map((item) => (
                  <RequestRow key={item.id} item={item} base={base} showRequester={showRequester} />
                ))}
              </tbody>
            </table>
          </div>
          <div className="grid gap-3 md:hidden">
            {requests.map((item) => (
              <RequestMobileCard key={item.id} item={item} base={base} />
            ))}
          </div>
          {requests.length >= 100 ? (
            <p className="text-center text-[12.5px] text-muted">
              100 premières demandes affichées. Affinez avec les filtres pour retrouver les plus
              anciennes.
            </p>
          ) : null}
          <div className="flex items-center justify-between text-[12px] text-muted">
            <span>
              {requests.length} demande{requests.length > 1 ? "s" : ""} affichée
              {requests.length > 1 ? "s" : ""}
            </span>
            <span className="inline-flex items-center gap-1">
              <ArrowUpRight className="size-3.5" aria-hidden />
              Cliquez sur une demande pour ouvrir son parcours
            </span>
          </div>
        </>
      )}
    </div>
  );
}
