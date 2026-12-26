import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Bell, CheckCheck } from "lucide-react";
import { useNavigate } from "react-router-dom";
import type { NotificationDTO } from "@shared/api";
import { NotificationRow } from "@/components/AppShell";
import { Button, Card, EmptyState, Skeleton } from "@/components/ui";
import { apiFetch } from "@/lib/api";
import { useAuth, useAppBase } from "@/lib/auth";
import { useNotifications } from "@/lib/queries";
import { toastApiError } from "@/lib/errors";

function bucketOf(iso: string): "today" | "week" | "older" {
  const age = Date.now() - new Date(iso).getTime();
  if (age < 24 * 60 * 60 * 1000) return "today";
  if (age < 7 * 24 * 60 * 60 * 1000) return "week";
  return "older";
}

const BUCKET_LABELS: Record<string, string> = {
  today: "Dernières 24 heures",
  week: "Cette semaine",
  older: "Plus tôt",
};

export function NotificationsPage() {
  const base = useAppBase();
  const { me } = useAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const query = useNotifications(50);

  const invalidate = () =>
    queryClient.invalidateQueries({ queryKey: ["notifications", me?.membership.id] });

  const markAll = useMutation({
    mutationFn: () => apiFetch("/notifications/read-all", { method: "POST" }),
    onSuccess: () => void invalidate(),
    onError: (error) => toastApiError(error),
  });

  const markOne = useMutation({
    mutationFn: (id: string) => apiFetch(`/notifications/${id}/read`, { method: "POST" }),
    onSuccess: () => void invalidate(),
  });

  function openNotification(notification: NotificationDTO) {
    if (!notification.readAt) markOne.mutate(notification.id);
    if (notification.requestId) navigate(`${base}/demandes/${notification.requestId}`);
  }

  const notifications = query.data?.notifications ?? [];
  const grouped = (["today", "week", "older"] as const)
    .map((key) => ({
      key,
      items: notifications.filter((item) => bucketOf(item.createdAt) === key),
    }))
    .filter((group) => group.items.length > 0);

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="font-display text-[32px] font-semibold leading-tight tracking-[-0.02em] text-ink sm:text-[36px]">
            Notifications
          </h1>
          <p className="mt-1.5 text-[14.5px] leading-relaxed text-muted">
            Les validations à traiter, les décisions et les commentaires qui vous concernent.
          </p>
        </div>
        <Button
          variant="secondary"
          icon={CheckCheck}
          onClick={() => markAll.mutate()}
          loading={markAll.isPending}
          disabled={(query.data?.unreadCount ?? 0) === 0}
        >
          Tout marquer comme lu
        </Button>
      </div>

      {query.isPending ? (
        <Card className="space-y-4 p-5">
          {Array.from({ length: 5 }).map((_, index) => (
            <div key={index} className="flex items-start gap-3">
              <Skeleton className="size-8 rounded-lg" />
              <div className="flex-1 space-y-2">
                <Skeleton className="h-4 w-1/3" />
                <Skeleton className="h-3 w-2/3" />
              </div>
            </div>
          ))}
        </Card>
      ) : query.isError ? (
        <Card className="p-8 text-center">
          <h2 className="font-display text-xl font-semibold text-ink">
            Impossible de charger les notifications
          </h2>
          <Button className="mt-4" onClick={() => void query.refetch()}>
            Réessayer
          </Button>
        </Card>
      ) : notifications.length === 0 ? (
        <EmptyState
          icon={Bell}
          title="Aucune notification"
          description="Lorsqu’une demande attend votre validation, qu’une décision est prise ou qu’un commentaire est ajouté, vous le retrouverez ici."
        />
      ) : (
        <div className="space-y-5">
          {grouped.map((group) => (
            <section key={group.key} aria-label={BUCKET_LABELS[group.key]}>
              <h2 className="mb-2 px-1 text-[11.5px] font-bold uppercase tracking-[0.12em] text-muted">
                {BUCKET_LABELS[group.key]}
              </h2>
              <Card className="divide-y divide-line/60 p-1.5">
                {group.items.map((notification) => (
                  <NotificationRow
                    key={notification.id}
                    notification={notification}
                    onOpen={openNotification}
                  />
                ))}
              </Card>
            </section>
          ))}
          <p className="px-1 text-[12px] text-muted">
            Cliquer sur une notification non lue la marque comme lue et ouvre la demande concernée.
          </p>
        </div>
      )}
    </div>
  );
}
