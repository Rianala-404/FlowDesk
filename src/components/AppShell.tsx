import * as DialogPrimitive from "@radix-ui/react-dialog";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import {
  ArrowLeft,
  BadgeCheck,
  BadgeX,
  Bell,
  Building2,
  CheckCircle2,
  CircleHelp,
  CircleSlash,
  ClipboardCheck,
  FlaskConical,
  LayoutDashboard,
  ListChecks,
  LogOut,
  MessageSquare,
  Menu,
  Plus,
  Settings2,
  ShieldAlert,
  Users,
  Workflow,
  X,
  type LucideIcon,
} from "lucide-react";
import { Suspense, useEffect, useState, type ReactNode } from "react";
import { Link, Navigate, Outlet, useLocation, useNavigate } from "react-router-dom";
import type { NotificationDTO } from "@shared/api";
import { Logo, LogoMark } from "@/components/Logo";
import { apiFetch } from "@/lib/api";
import { useAuth, useAppBase } from "@/lib/auth";
import { useDashboard, useNotifications } from "@/lib/queries";
import { cn, firstName, timeAgo } from "@/lib/utils";
import { Avatar, Button, buttonStyles, Spinner } from "./ui";

/* --------------------------------- Gardes ---------------------------------- */

export function FullScreenError({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div className="flex min-h-dvh flex-col items-center justify-center bg-paper px-6 text-center">
      <div className="flex size-12 items-center justify-center rounded-2xl bg-brick-50 text-brick-600">
        <ShieldAlert className="size-5" aria-hidden />
      </div>
      <h1 className="mt-4 font-display text-2xl font-semibold text-ink">
        Impossible de charger l’espace
      </h1>
      <p className="mt-2 max-w-md text-sm leading-relaxed text-muted">{message}</p>
      <div className="mt-5 flex flex-wrap items-center justify-center gap-2">
        {onRetry ? (
          <Button onClick={onRetry} variant="primary">
            Réessayer
          </Button>
        ) : null}
        <Link to="/" className={buttonStyles("secondary")}>
          Retour à l’accueil
        </Link>
      </div>
    </div>
  );
}

export function RequireUser({ children }: { children: ReactNode }) {
  const { status, me, error, retry } = useAuth();
  const location = useLocation();
  if (status === "loading") {
    return (
      <div className="flex min-h-dvh items-center justify-center bg-paper text-muted" role="status">
        <div className="flex flex-col items-center gap-3">
          <Spinner className="size-6 text-forest-700" />
          <span className="text-sm font-medium">Chargement de votre espace…</span>
        </div>
      </div>
    );
  }
  if (status === "error")
    return <FullScreenError message={error ?? "Erreur inconnue."} onRetry={retry} />;
  if (status !== "ready" || !me) {
    return (
      <Navigate to="/connexion" replace state={{ from: location.pathname + location.search }} />
    );
  }
  return <>{children}</>;
}

export function SandboxGate({ children }: { children: ReactNode }) {
  const { status, me, error, retry } = useAuth();
  if (status === "loading") {
    return (
      <div
        className="flex min-h-dvh flex-col items-center justify-center gap-4 bg-forest-900 px-6 text-center text-cream"
        role="status"
      >
        <LogoMark className="size-12 animate-pulse text-forest-600" />
        <div>
          <div className="font-display text-2xl font-semibold">Préparation de la démonstration</div>
          <p className="mt-1 text-sm text-forest-100/75">
            Nous ouvrons l’espace fictif de Miaraka Distribution…
          </p>
        </div>
        <Spinner className="size-5 text-forest-200" />
      </div>
    );
  }
  if (status === "error" || !me) {
    return (
      <FullScreenError
        message={error ?? "La démonstration n’a pas pu être chargée."}
        onRetry={retry}
      />
    );
  }
  return <>{children}</>;
}

/* ------------------------------ Notifications ------------------------------ */

export function notificationVisual(type: string): { icon: LucideIcon; className: string } {
  switch (type) {
    case "task_assigned":
      return { icon: ClipboardCheck, className: "bg-forest-50 text-forest-700" };
    case "request_approved":
      return { icon: BadgeCheck, className: "bg-forest-50 text-forest-700" };
    case "request_refused":
      return { icon: BadgeX, className: "bg-brick-50 text-brick-600" };
    case "step_approved":
      return { icon: CheckCircle2, className: "bg-sky-50 text-sky-700" };
    case "task_cancelled":
      return { icon: CircleSlash, className: "bg-stone-100 text-stone-600" };
    case "comment_added":
      return { icon: MessageSquare, className: "bg-sky-50 text-sky-700" };
    default:
      return { icon: Bell, className: "bg-forest-50 text-forest-700" };
  }
}

export function NotificationRow({
  notification,
  onOpen,
  compact = false,
}: {
  notification: NotificationDTO;
  onOpen: (notification: NotificationDTO) => void;
  compact?: boolean;
}) {
  const visual = notificationVisual(notification.type);
  const Icon = visual.icon;
  const unread = !notification.readAt;
  return (
    <button
      type="button"
      onClick={() => onOpen(notification)}
      className={cn(
        "group flex w-full items-start gap-3 rounded-xl px-3 py-2.5 text-left transition hover:bg-forest-50/70 focus-visible:bg-forest-50",
        unread && "bg-forest-50/40",
      )}
    >
      <span
        className={cn(
          "mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-lg",
          visual.className,
        )}
      >
        <Icon className="size-4" aria-hidden />
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex items-start justify-between gap-2">
          <span
            className={cn(
              "text-[13.5px] leading-snug text-ink",
              unread ? "font-bold" : "font-semibold text-ink-soft",
            )}
          >
            {notification.title}
          </span>
          {unread ? (
            <span
              className="mt-1.5 size-2 shrink-0 rounded-full bg-ochre-500"
              aria-label="Non lue"
            />
          ) : null}
        </span>
        <span
          className={cn(
            "mt-0.5 block text-[13px] leading-relaxed text-muted",
            compact && "line-clamp-2",
          )}
        >
          {notification.body}
        </span>
        <span className="mt-1 block text-[11.5px] font-medium text-muted">
          {timeAgo(notification.createdAt)}
        </span>
      </span>
    </button>
  );
}

function NotificationBell({ base }: { base: string }) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { me } = useAuth();
  const { data } = useNotifications(8);
  const markAll = useMutation({
    mutationFn: () => apiFetch("/notifications/read-all", { method: "POST" }),
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: ["notifications", me?.membership.id] }),
  });
  const markOne = useMutation({
    mutationFn: (id: string) => apiFetch(`/notifications/${id}/read`, { method: "POST" }),
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: ["notifications", me?.membership.id] }),
  });
  const unread = data?.unreadCount ?? 0;
  const notifications = data?.notifications ?? [];

  const openNotification = (notification: NotificationDTO) => {
    if (!notification.readAt) markOne.mutate(notification.id);
    if (notification.requestId) navigate(`${base}/demandes/${notification.requestId}`);
  };

  return (
    <NotificationBellMenu
      unread={unread}
      notifications={notifications}
      onMarkAll={() => markAll.mutate()}
      markingAll={markAll.isPending}
      onOpen={openNotification}
      onViewAll={() => navigate(`${base}/notifications`)}
    />
  );
}

function NotificationBellMenu({
  unread,
  notifications,
  onMarkAll,
  markingAll,
  onOpen,
  onViewAll,
}: {
  unread: number;
  notifications: NotificationDTO[];
  onMarkAll: () => void;
  markingAll: boolean;
  onOpen: (notification: NotificationDTO) => void;
  onViewAll: () => void;
}) {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!open) return;
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [open]);
  return (
    <div className="relative">
      <button
        type="button"
        aria-label={
          unread > 0 ? `Notifications, ${unread} non lue${unread > 1 ? "s" : ""}` : "Notifications"
        }
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
        className="relative flex size-10 items-center justify-center rounded-xl border border-line bg-surface text-ink-soft transition hover:border-forest-200 hover:text-ink"
      >
        <Bell className="size-[18px]" aria-hidden />
        {unread > 0 ? (
          <span className="absolute -right-1 -top-1 flex h-5 min-w-5 items-center justify-center rounded-full bg-ochre-500 px-1 text-[10.5px] font-bold text-white ring-2 ring-paper">
            {unread > 99 ? "99+" : unread}
          </span>
        ) : null}
      </button>
      {open ? (
        <>
          <button
            type="button"
            className="fixed inset-0 z-40 cursor-default"
            aria-label="Fermer les notifications"
            onClick={() => setOpen(false)}
          />
          <div className="absolute right-0 top-12 z-50 w-[min(380px,calc(100vw-1.5rem))] overflow-hidden rounded-2xl border border-line bg-surface shadow-pop animate-scale-in">
            <div className="flex items-center justify-between border-b border-line px-4 py-3">
              <div className="font-display text-lg font-semibold text-ink">Notifications</div>
              {unread > 0 ? (
                <button
                  type="button"
                  onClick={onMarkAll}
                  disabled={markingAll}
                  className="text-[12.5px] font-semibold text-forest-700 hover:text-forest-900 disabled:opacity-50"
                >
                  Tout marquer comme lu
                </button>
              ) : null}
            </div>
            <div className="max-h-[min(420px,60dvh)] overflow-y-auto p-2">
              {notifications.length === 0 ? (
                <div className="px-4 py-8 text-center text-sm text-muted">
                  Aucune notification pour le moment.
                </div>
              ) : (
                notifications.map((notification) => (
                  <NotificationRow
                    key={notification.id}
                    notification={notification}
                    compact
                    onOpen={(item) => {
                      setOpen(false);
                      onOpen(item);
                    }}
                  />
                ))
              )}
            </div>
            <div className="border-t border-line p-2">
              <button
                type="button"
                onClick={() => {
                  setOpen(false);
                  onViewAll();
                }}
                className="w-full rounded-lg px-3 py-2 text-center text-[13px] font-semibold text-forest-700 transition hover:bg-forest-50"
              >
                Voir toutes les notifications
              </button>
            </div>
          </div>
        </>
      ) : null}
    </div>
  );
}

/* -------------------------------- Navigation ------------------------------- */

interface NavItem {
  label: string;
  to: string;
  icon: LucideIcon;
  badge?: number;
  exact?: boolean;
  match?: (pathname: string, base: string) => boolean;
}

function useNavItems(base: string): NavItem[] {
  const { me } = useAuth();
  const { data: dashboard } = useDashboard();
  const { data: notifications } = useNotifications(8);
  const isAdmin = me?.membership.isAdmin ?? false;
  const toTreat = dashboard?.myTasks.length ?? 0;
  const unread = notifications?.unreadCount ?? 0;
  const items: NavItem[] = [
    { label: "Vue d’ensemble", to: base, icon: LayoutDashboard, exact: true },
    {
      label: "Demandes",
      to: `${base}/demandes`,
      icon: ListChecks,
      badge: toTreat,
      match: (pathname, root) => pathname.startsWith(`${root}/demandes`),
    },
  ];
  if (isAdmin) {
    items.push({
      label: "Processus",
      to: `${base}/processus`,
      icon: Workflow,
      match: (pathname, root) => pathname.startsWith(`${root}/processus`),
    });
  }
  items.push({
    label: "Équipe",
    to: `${base}/equipe`,
    icon: Users,
    match: (pathname, root) => pathname.startsWith(`${root}/equipe`),
  });
  items.push({
    label: "Notifications",
    to: `${base}/notifications`,
    icon: Bell,
    badge: unread,
    match: (pathname, root) => pathname.startsWith(`${root}/notifications`),
  });
  if (me && !me.membership.sandbox) {
    items.push({
      label: "Mon compte",
      to: `${base}/compte`,
      icon: Settings2,
      match: (pathname, root) => pathname.startsWith(`${root}/compte`),
    });
  }
  return items;
}

function isNavActive(item: NavItem, pathname: string, base: string): boolean {
  if (item.exact) return pathname === base || pathname === `${base}/`;
  if (item.match) return item.match(pathname, base);
  return pathname.startsWith(item.to);
}

function NavLinks({ base, onNavigate }: { base: string; onNavigate?: () => void }) {
  const location = useLocation();
  const items = useNavItems(base);
  return (
    <nav className="flex flex-col gap-1" aria-label="Navigation principale">
      {items.map((item) => {
        const active = isNavActive(item, location.pathname, base);
        const Icon = item.icon;
        return (
          <Link
            key={item.to}
            to={item.to}
            onClick={onNavigate}
            aria-current={active ? "page" : undefined}
            className={cn(
              "group flex items-center gap-3 rounded-xl px-3 py-2.5 text-[14px] font-semibold transition",
              active
                ? "bg-forest-700 text-cream shadow-[0_8px_18px_-12px_rgba(20,49,39,0.9)]"
                : "text-ink-soft hover:bg-forest-50 hover:text-forest-900",
            )}
          >
            <Icon
              className={cn(
                "size-[18px] shrink-0",
                active ? "text-cream" : "text-muted group-hover:text-forest-700",
              )}
              aria-hidden
            />
            <span className="flex-1">{item.label}</span>
            {item.badge && item.badge > 0 ? (
              <span
                className={cn(
                  "flex h-5 min-w-5 items-center justify-center rounded-full px-1.5 text-[11px] font-bold",
                  active ? "bg-cream/20 text-cream" : "bg-ochre-100 text-ochre-700",
                )}
              >
                {item.badge > 99 ? "99+" : item.badge}
              </span>
            ) : null}
          </Link>
        );
      })}
    </nav>
  );
}

function WorkspaceBadge() {
  const { me } = useAuth();
  if (!me) return null;
  return (
    <div className="flex items-center gap-2.5 rounded-xl border border-line bg-surface/80 px-3 py-2.5">
      <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-forest-700 text-cream">
        <Building2 className="size-4" aria-hidden />
      </span>
      <span className="min-w-0">
        <span className="block truncate text-[13.5px] font-bold leading-tight text-ink">
          {me.membership.organizationName}
        </span>
        <span className="block text-[11.5px] font-medium text-muted">
          {me.membership.sandbox ? "Espace de démonstration" : "Espace de travail"}
        </span>
      </span>
    </div>
  );
}

function roleLabel(me: { membership: { isAdmin: boolean; roleNames: string[] } }): string {
  if (me.membership.isAdmin) {
    return ["Administrateur", ...me.membership.roleNames].join(" · ");
  }
  if (me.membership.roleNames.length > 0) return me.membership.roleNames.join(" · ");
  return "Collaborateur";
}

function UserCard({ onNavigate }: { onNavigate?: () => void }) {
  const { me, logout, mode } = useAuth();
  const navigate = useNavigate();
  if (!me) return null;
  return (
    <div className="rounded-2xl border border-line bg-surface/80 p-3">
      <div className="flex items-center gap-2.5">
        <Avatar name={me.user.name} size="md" />
        <div className="min-w-0 flex-1">
          <div className="truncate text-[13.5px] font-bold leading-tight text-ink">
            {me.user.name}
          </div>
          <div className="truncate text-[11.5px] font-medium text-muted">{roleLabel(me)}</div>
        </div>
      </div>
      <div className="mt-2.5 flex flex-col gap-0.5 border-t border-line/80 pt-2.5">
        {mode === "user" ? (
          <>
            <Link
              to="/app/compte"
              onClick={onNavigate}
              className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-[12.5px] font-semibold text-ink-soft transition hover:bg-forest-50 hover:text-forest-800"
            >
              <Settings2 className="size-3.5" aria-hidden />
              Mon compte
            </Link>
            <button
              type="button"
              onClick={async () => {
                onNavigate?.();
                await logout();
                navigate("/connexion", { replace: true });
              }}
              className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-[12.5px] font-semibold text-ink-soft transition hover:bg-brick-50 hover:text-brick-600"
            >
              <LogOut className="size-3.5" aria-hidden />
              Se déconnecter
            </button>
          </>
        ) : (
          <Link
            to="/"
            onClick={onNavigate}
            className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-[12.5px] font-semibold text-ink-soft transition hover:bg-forest-50 hover:text-forest-800"
          >
            <ArrowLeft className="size-3.5" aria-hidden />
            Quitter la démonstration
          </Link>
        )}
      </div>
    </div>
  );
}

function SandboxBanner() {
  const { me, switchPersona } = useAuth();
  if (!me?.membership.sandbox) return null;
  return (
    <div className="relative z-40 bg-forest-900 text-cream">
      <div className="mx-auto flex max-w-[1600px] flex-col gap-2 px-4 py-2.5 sm:px-6 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-2 text-[12.5px]">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-cream/10 px-2.5 py-1 font-bold uppercase tracking-[0.1em] text-ochre-200">
              <FlaskConical className="size-3.5" aria-hidden />
              Démonstration
            </span>
            <span className="truncate text-forest-100/80">
              Miaraka Distribution<span className="hidden sm:inline"> · données fictives</span>
            </span>
          </div>
          <Link
            to="/"
            className="inline-flex items-center gap-1 text-[12px] font-semibold text-forest-100/80 hover:text-cream lg:hidden"
          >
            Quitter
            <X className="size-3.5" aria-hidden />
          </Link>
        </div>
        <div className="flex items-center gap-2">
          <span className="hidden shrink-0 items-center gap-1 text-[11.5px] font-semibold uppercase tracking-[0.1em] text-forest-200/80 xl:inline-flex">
            <CircleHelp className="size-3.5" aria-hidden />
            Incarnez :
          </span>
          <div
            className="flex min-w-0 flex-1 items-center gap-1 overflow-x-auto rounded-xl bg-forest-950/40 p-1 scrollbar-none lg:flex-none"
            role="group"
            aria-label="Changer de rôle dans la démonstration"
          >
            {me.personas.map((persona) => {
              const active = persona.membershipId === me.membership.id;
              const label = persona.isAdmin ? "Admin" : (persona.roleNames[0] ?? "Collaborateur");
              return (
                <button
                  key={persona.membershipId}
                  type="button"
                  aria-pressed={active}
                  onClick={() => {
                    if (!active) void switchPersona(persona.membershipId);
                  }}
                  className={cn(
                    "inline-flex shrink-0 items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-[12px] font-semibold transition",
                    active
                      ? "bg-cream text-forest-900 shadow-sm"
                      : "text-forest-100/85 hover:bg-cream/10 hover:text-cream",
                  )}
                >
                  <span
                    className={cn(
                      "flex size-5 items-center justify-center rounded-md text-[10px] font-bold",
                      active ? "bg-forest-700 text-cream" : "bg-cream/10 text-cream",
                    )}
                    aria-hidden
                  >
                    {firstName(persona.name).charAt(0)}
                  </span>
                  <span>{firstName(persona.name)}</span>
                  <span
                    className={cn(
                      "hidden font-medium sm:inline",
                      active ? "text-forest-700" : "text-forest-200/80",
                    )}
                  >
                    · {label}
                  </span>
                </button>
              );
            })}
          </div>
          <Link
            to="/"
            className="hidden shrink-0 items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-[12px] font-semibold text-forest-100/80 transition hover:bg-cream/10 hover:text-cream lg:inline-flex"
          >
            Quitter
            <X className="size-3.5" aria-hidden />
          </Link>
        </div>
      </div>
    </div>
  );
}

function MobileDrawer({
  open,
  onOpenChange,
  base,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  base: string;
}) {
  const { me } = useAuth();
  return (
    <DialogPrimitive.Root open={open} onOpenChange={onOpenChange}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-ink/45 backdrop-blur-[3px] data-[state=open]:animate-fade-in lg:hidden" />
        <DialogPrimitive.Content className="fixed inset-y-0 left-0 z-50 flex w-[300px] max-w-[86vw] flex-col bg-cream shadow-pop focus:outline-none data-[state=open]:animate-fade-in lg:hidden">
          <DialogPrimitive.Title className="sr-only">Navigation FlowDesk</DialogPrimitive.Title>
          <DialogPrimitive.Description className="sr-only">
            Accéder aux sections de votre espace de travail
          </DialogPrimitive.Description>
          <div className="flex items-center justify-between border-b border-line px-4 py-3.5">
            <Logo />
            <DialogPrimitive.Close
              className="rounded-lg p-2 text-muted hover:bg-ink/5 hover:text-ink"
              aria-label="Fermer le menu"
            >
              <X className="size-4.5" aria-hidden />
            </DialogPrimitive.Close>
          </div>
          <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-4 py-4">
            <WorkspaceBadge />
            <Link
              to={`${base}/demandes/nouvelle`}
              onClick={() => onOpenChange(false)}
              className={buttonStyles("primary", "md", "w-full")}
            >
              <Plus className="size-4" aria-hidden />
              Nouvelle demande
            </Link>
            <NavLinks base={base} onNavigate={() => onOpenChange(false)} />
          </div>
          <div className="border-t border-line p-4">
            {me ? (
              <div className="mb-3 flex items-center gap-2.5">
                <Avatar name={me.user.name} size="sm" />
                <div className="min-w-0">
                  <div className="truncate text-[13px] font-bold text-ink">{me.user.name}</div>
                  <div className="truncate text-[11.5px] text-muted">{roleLabel(me)}</div>
                </div>
              </div>
            ) : null}
            <UserCard onNavigate={() => onOpenChange(false)} />
          </div>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}

function sectionLabel(pathname: string, base: string): string {
  const rest = pathname.slice(base.length).replace(/^\//, "");
  if (!rest) return "Vue d’ensemble";
  if (rest.startsWith("demandes")) return "Demandes";
  if (rest.startsWith("processus")) return "Processus";
  if (rest.startsWith("equipe")) return "Équipe";
  if (rest.startsWith("notifications")) return "Notifications";
  if (rest.startsWith("compte")) return "Mon compte";
  return "FlowDesk";
}

export function AppShell() {
  const base = useAppBase();
  const location = useLocation();
  const [mobileOpen, setMobileOpen] = useState(false);

  return (
    <div className="min-h-dvh bg-paper">
      <SandboxBanner />
      <div className="mx-auto flex w-full max-w-[1600px]">
        <aside className="sticky top-0 hidden h-dvh w-[268px] shrink-0 flex-col gap-4 border-r border-line bg-cream/75 px-4 py-5 lg:flex">
          <Link to={base} className="px-1" aria-label="FlowDesk — Vue d’ensemble">
            <Logo />
          </Link>
          <WorkspaceBadge />
          <Link
            to={`${base}/demandes/nouvelle`}
            className={buttonStyles("primary", "md", "w-full")}
          >
            <Plus className="size-4" aria-hidden />
            Nouvelle demande
          </Link>
          <div className="min-h-0 flex-1 overflow-y-auto">
            <NavLinks base={base} />
          </div>
          <UserCard />
        </aside>

        <div className="flex min-h-dvh min-w-0 flex-1 flex-col">
          <header className="sticky top-0 z-30 border-b border-line/70 bg-paper/85 backdrop-blur-md">
            <div className="flex h-16 items-center justify-between gap-3 px-4 sm:px-6 lg:px-8">
              <div className="flex min-w-0 items-center gap-3">
                <button
                  type="button"
                  onClick={() => setMobileOpen(true)}
                  className="flex size-10 items-center justify-center rounded-xl border border-line bg-surface text-ink lg:hidden"
                  aria-label="Ouvrir le menu"
                >
                  <Menu className="size-5" aria-hidden />
                </button>
                <div className="min-w-0">
                  <div className="hidden text-[11px] font-bold uppercase tracking-[0.14em] text-muted sm:block">
                    FlowDesk
                  </div>
                  <div className="truncate font-display text-[19px] font-semibold leading-tight text-ink">
                    {sectionLabel(location.pathname, base)}
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <Link
                  to={`${base}/demandes/nouvelle`}
                  className={buttonStyles("secondary", "sm", "hidden sm:inline-flex lg:hidden")}
                >
                  <Plus className="size-4" aria-hidden />
                  Nouvelle demande
                </Link>
                <NotificationBell base={base} />
              </div>
            </div>
          </header>
          <main className="mx-auto w-full max-w-[1320px] flex-1 px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
            <Suspense
              fallback={
                <div
                  className="flex min-h-[40dvh] items-center justify-center gap-2.5 text-sm font-medium text-muted"
                  role="status"
                >
                  <Spinner className="size-4 text-forest-700" />
                  Chargement de la page…
                </div>
              }
            >
              <Outlet />
            </Suspense>
          </main>
        </div>
      </div>
      <MobileDrawer open={mobileOpen} onOpenChange={setMobileOpen} base={base} />
    </div>
  );
}
