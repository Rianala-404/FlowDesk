import { useMutation, useQueryClient } from "@tanstack/react-query";
import {
  Archive,
  Lock,
  Mail,
  MoreHorizontal,
  Pencil,
  Plus,
  ShieldCheck,
  UserCheck,
  UserPlus,
  UserX,
  Users,
} from "lucide-react";
import { useState, type FormEvent } from "react";
import type { InvitationDTO, MemberDTO, RoleDTO, TeamResponse } from "@shared/api";
import { formatDateTime } from "@shared/format";
import { DevMailNotice } from "@/pages/auth/AuthLayout";
import {
  Alert,
  Avatar,
  Badge,
  Button,
  Card,
  ConfirmDialog,
  Dialog,
  DialogContent,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  EmptyState,
  Field,
  Input,
  NativeCheckbox,
  PageTitle,
  Select,
  Skeleton,
  Switch,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
  Textarea,
} from "@/components/ui";
import { ApiError, apiFetch } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { toastApiError } from "@/lib/errors";
import { useTeam } from "@/lib/queries";
import { cn, timeAgo } from "@/lib/utils";
import { toast } from "sonner";

function DialogFooter({
  onCancel,
  formId,
  submitLabel,
  loading,
  danger = false,
}: {
  onCancel: () => void;
  formId: string;
  submitLabel: string;
  loading: boolean;
  danger?: boolean;
}) {
  return (
    <>
      <Button variant="secondary" onClick={onCancel} disabled={loading}>
        Annuler
      </Button>
      <Button type="submit" form={formId} variant={danger ? "danger" : "primary"} loading={loading}>
        {submitLabel}
      </Button>
    </>
  );
}

function InviteDialog({
  open,
  onOpenChange,
  roles,
  organizationName,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  roles: RoleDTO[];
  organizationName: string;
}) {
  const queryClient = useQueryClient();
  const { me } = useAuth();
  const [values, setValues] = useState({
    name: "",
    email: "",
    roleIds: [] as string[],
    isAdmin: false,
  });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  function toggleRole(roleId: string, checked: boolean) {
    setValues((previous) => ({
      ...previous,
      roleIds: checked
        ? [...previous.roleIds, roleId]
        : previous.roleIds.filter((id) => id !== roleId),
    }));
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    const nextErrors: Record<string, string> = {};
    if (values.name.trim().length < 2) nextErrors.name = "Indiquez le nom du collaborateur.";
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(values.email.trim()))
      nextErrors.email = "Adresse e-mail invalide.";
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) return;
    setPending(true);
    setFormError(null);
    try {
      await apiFetch("/team/invitations", {
        method: "POST",
        body: {
          name: values.name.trim(),
          email: values.email.trim(),
          roleIds: values.roleIds,
          isAdmin: values.isAdmin,
        },
      });
      await queryClient.invalidateQueries({ queryKey: ["team", me?.membership.id] });
      toast.success("Invitation envoyée", {
        description: `${values.name.trim()} recevra un lien pour créer son accès (valable 7 jours).`,
      });
      setValues({ name: "", email: "", roleIds: [], isAdmin: false });
      onOpenChange(false);
    } catch (error) {
      if (error instanceof ApiError) {
        if (error.fields) setErrors(error.fields);
        setFormError(error.message);
      } else {
        setFormError("L’invitation n’a pas pu être envoyée.");
      }
    } finally {
      setPending(false);
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (pending) return;
        if (!next) setFormError(null);
        onOpenChange(next);
      }}
    >
      <DialogContent
        title="Inviter un collaborateur"
        description={`Invitez une personne à rejoindre « ${organizationName} ». Elle recevra un e-mail avec un lien pour définir son mot de passe.`}
        size="md"
        footer={
          <DialogFooter
            onCancel={() => onOpenChange(false)}
            formId="invite-form"
            submitLabel="Envoyer l’invitation"
            loading={pending}
          />
        }
      >
        <form id="invite-form" onSubmit={submit} noValidate className="space-y-4">
          {formError ? <Alert tone="error">{formError}</Alert> : null}
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Nom complet" htmlFor="invite-name" error={errors.name} required>
              <Input
                id="invite-name"
                value={values.name}
                placeholder="Fanja Rasoanaivo"
                onChange={(event) =>
                  setValues((previous) => ({ ...previous, name: event.target.value }))
                }
                aria-invalid={Boolean(errors.name)}
              />
            </Field>
            <Field label="Adresse e-mail" htmlFor="invite-email" error={errors.email} required>
              <Input
                id="invite-email"
                type="email"
                value={values.email}
                placeholder="prenom@entreprise.mg"
                onChange={(event) =>
                  setValues((previous) => ({ ...previous, email: event.target.value }))
                }
                aria-invalid={Boolean(errors.email)}
              />
            </Field>
          </div>

          <fieldset>
            <legend className="text-[13.5px] font-semibold text-ink">
              Rôles et responsabilités
            </legend>
            <p className="mt-0.5 text-[12.5px] leading-relaxed text-muted">
              Les rôles permettent d’attribuer une validation à un groupe. Vous pourrez les modifier
              plus tard.
            </p>
            {roles.length === 0 ? (
              <p className="mt-3 rounded-xl border border-dashed border-line px-3.5 py-3 text-[13px] text-muted">
                Aucun rôle créé pour le moment. Vous pourrez en ajouter depuis l’onglet « Rôles ».
              </p>
            ) : (
              <div className="mt-3 grid gap-2 sm:grid-cols-2">
                {roles.map((role) => (
                  <label
                    key={role.id}
                    htmlFor={`invite-role-${role.id}`}
                    className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-line bg-cream/50 px-3 py-2.5 transition hover:border-forest-300"
                  >
                    <NativeCheckbox
                      id={`invite-role-${role.id}`}
                      checked={values.roleIds.includes(role.id)}
                      onChange={(event) => toggleRole(role.id, event.target.checked)}
                      className="mt-0.5"
                    />
                    <span className="min-w-0">
                      <span className="block text-[13px] font-semibold text-ink">{role.name}</span>
                      {role.description ? (
                        <span className="mt-0.5 block text-[11.5px] leading-snug text-muted">
                          {role.description}
                        </span>
                      ) : null}
                    </span>
                  </label>
                ))}
              </div>
            )}
          </fieldset>

          <div className="flex items-start justify-between gap-4 rounded-xl border border-line bg-cream/50 px-4 py-3">
            <div>
              <label htmlFor="invite-admin" className="text-[13.5px] font-semibold text-ink">
                Administrateur de l’espace
              </label>
              <p className="mt-0.5 text-[12.5px] leading-relaxed text-muted">
                Peut gérer l’équipe, les processus et consulter toutes les demandes.
              </p>
            </div>
            <Switch
              id="invite-admin"
              checked={values.isAdmin}
              onCheckedChange={(checked) =>
                setValues((previous) => ({ ...previous, isAdmin: checked }))
              }
            />
          </div>

          <DevMailNotice />
        </form>
      </DialogContent>
    </Dialog>
  );
}

function RoleDialog({
  role,
  onOpenChange,
}: {
  role: RoleDTO | null;
  onOpenChange: (open: boolean) => void;
}) {
  const queryClient = useQueryClient();
  const { me } = useAuth();
  const [name, setName] = useState(role?.name ?? "");
  const [description, setDescription] = useState(role?.description ?? "");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    const nextErrors: Record<string, string> = {};
    if (name.trim().length < 2) nextErrors.name = "Le nom du rôle est trop court.";
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) return;
    setPending(true);
    setFormError(null);
    try {
      if (role) {
        await apiFetch(`/team/roles/${role.id}`, {
          method: "PATCH",
          body: { name: name.trim(), description: description.trim() },
        });
        toast.success("Rôle mis à jour");
      } else {
        await apiFetch("/team/roles", {
          method: "POST",
          body: { name: name.trim(), description: description.trim() },
        });
        toast.success("Rôle créé");
      }
      await queryClient.invalidateQueries({ queryKey: ["team", me?.membership.id] });
      onOpenChange(false);
    } catch (error) {
      if (error instanceof ApiError) {
        if (error.fields) setErrors(error.fields);
        setFormError(error.message);
      } else {
        setFormError("Le rôle n’a pas pu être enregistré.");
      }
    } finally {
      setPending(false);
    }
  }

  return (
    <Dialog open onOpenChange={(next) => (!pending ? onOpenChange(next) : undefined)}>
      <DialogContent
        title={role ? "Modifier le rôle" : "Nouveau rôle"}
        description="Un rôle regroupe des collaborateurs qui peuvent valider la même étape d’un processus. Une étape attribuée à un rôle peut être traitée par n’importe lequel de ses membres actifs."
        size="sm"
        footer={
          <DialogFooter
            onCancel={() => onOpenChange(false)}
            formId="role-form"
            submitLabel={role ? "Enregistrer" : "Créer le rôle"}
            loading={pending}
          />
        }
      >
        <form id="role-form" onSubmit={submit} noValidate className="space-y-4">
          {formError ? <Alert tone="error">{formError}</Alert> : null}
          <Field label="Nom du rôle" htmlFor="role-name" error={errors.name} required>
            <Input
              id="role-name"
              value={name}
              placeholder="Ex. Comptabilité"
              maxLength={60}
              onChange={(event) => setName(event.target.value)}
              aria-invalid={Boolean(errors.name)}
            />
          </Field>
          <Field
            label="Description"
            htmlFor="role-description"
            hint="Facultatif : à quoi sert ce rôle dans l’entreprise ?"
          >
            <Textarea
              id="role-description"
              value={description}
              placeholder="Contrôle les justificatifs et les remboursements."
              maxLength={200}
              rows={3}
              onChange={(event) => setDescription(event.target.value)}
            />
          </Field>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function EditMemberDialog({
  member,
  roles,
  members,
  onClose,
}: {
  member: MemberDTO;
  roles: RoleDTO[];
  members: MemberDTO[];
  onClose: () => void;
}) {
  const queryClient = useQueryClient();
  const { me } = useAuth();
  const [roleIds, setRoleIds] = useState<string[]>(member.roleIds);
  const [managerId, setManagerId] = useState(member.managerId ?? "");
  const [isAdmin, setIsAdmin] = useState(member.isAdmin);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  const managerOptions = members.filter(
    (item) => item.id !== member.id && item.status === "active",
  );

  async function submit(event: FormEvent) {
    event.preventDefault();
    setPending(true);
    setFormError(null);
    setErrors({});
    try {
      await apiFetch(`/team/members/${member.id}`, {
        method: "PATCH",
        body: {
          roleIds,
          managerId: managerId || null,
          isAdmin: member.isSelf ? undefined : isAdmin,
        },
      });
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["team", me?.membership.id] }),
        queryClient.invalidateQueries({ queryKey: ["dashboard", me?.membership.id] }),
      ]);
      toast.success("Collaborateur mis à jour");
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
    <Dialog open onOpenChange={(next) => (!pending && !next ? onClose() : undefined)}>
      <DialogContent
        title={`Modifier ${member.name}`}
        description={`${member.email} · ${member.status === "active" ? "Compte actif" : "Compte désactivé"}`}
        size="md"
        footer={
          <DialogFooter
            onCancel={onClose}
            formId="edit-member-form"
            submitLabel="Enregistrer"
            loading={pending}
          />
        }
      >
        <form id="edit-member-form" onSubmit={submit} noValidate className="space-y-4">
          {formError ? <Alert tone="error">{formError}</Alert> : null}
          <fieldset>
            <legend className="text-[13.5px] font-semibold text-ink">
              Rôles et responsabilités
            </legend>
            <div className="mt-2.5 grid gap-2 sm:grid-cols-2">
              {roles.map((role) => (
                <label
                  key={role.id}
                  htmlFor={`edit-role-${role.id}`}
                  className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-line bg-cream/50 px-3 py-2.5 transition hover:border-forest-300"
                >
                  <NativeCheckbox
                    id={`edit-role-${role.id}`}
                    checked={roleIds.includes(role.id)}
                    onChange={(event) =>
                      setRoleIds((previous) =>
                        event.target.checked
                          ? [...previous, role.id]
                          : previous.filter((id) => id !== role.id),
                      )
                    }
                    className="mt-0.5"
                  />
                  <span className="min-w-0">
                    <span className="block text-[13px] font-semibold text-ink">{role.name}</span>
                    {role.description ? (
                      <span className="mt-0.5 block text-[11.5px] leading-snug text-muted">
                        {role.description}
                      </span>
                    ) : null}
                  </span>
                </label>
              ))}
            </div>
          </fieldset>

          <Field
            label="Responsable hiérarchique"
            htmlFor="edit-manager"
            error={errors.managerId}
            description="Utilisé lorsqu’une étape est attribuée au « responsable du demandeur »."
          >
            <Select
              id="edit-manager"
              value={managerId}
              onChange={(event) => setManagerId(event.target.value)}
            >
              <option value="">Aucun responsable</option>
              {managerOptions.map((option) => (
                <option key={option.id} value={option.id}>
                  {option.name}
                </option>
              ))}
            </Select>
          </Field>

          <div className="flex items-start justify-between gap-4 rounded-xl border border-line bg-cream/50 px-4 py-3">
            <div>
              <label
                htmlFor="edit-admin"
                className="inline-flex items-center gap-1.5 text-[13.5px] font-semibold text-ink"
              >
                <ShieldCheck className="size-4 text-forest-600" aria-hidden />
                Administrateur de l’espace
              </label>
              <p className="mt-0.5 text-[12.5px] leading-relaxed text-muted">
                {member.isSelf
                  ? "Vous ne pouvez pas retirer vos propres droits d’administration. Un autre administrateur peut le faire."
                  : "Peut gérer l’équipe, les processus et consulter toutes les demandes."}
              </p>
            </div>
            <Switch
              id="edit-admin"
              checked={isAdmin}
              disabled={member.isSelf}
              onCheckedChange={setIsAdmin}
              ariaLabel="Administrateur de l’espace"
            />
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function TeamSkeleton() {
  return (
    <div className="space-y-5">
      <div className="flex items-end justify-between gap-4">
        <div className="space-y-2">
          <Skeleton className="h-9 w-40" />
          <Skeleton className="h-4 w-80" />
        </div>
        <Skeleton className="h-10 w-44" />
      </div>
      <Skeleton className="h-160 w-full rounded-2xl" />
    </div>
  );
}

function MembersTab({
  team,
  onEdit,
  onToggle,
}: {
  team: TeamResponse;
  onEdit: (member: MemberDTO) => void;
  onToggle: (member: MemberDTO) => void;
}) {
  const roleName = new Map(team.roles.map((role) => [role.id, role.name]));
  const active = team.members.filter((member) => member.status === "active");
  const disabled = team.members.filter((member) => member.status === "disabled");
  const renderRow = (member: MemberDTO) => (
    <li
      key={member.id}
      className={cn(
        "flex flex-col gap-3 px-4 py-4 sm:flex-row sm:items-center sm:gap-4 sm:px-5",
        member.status === "disabled" && "bg-cream/40",
      )}
    >
      <div className="flex min-w-0 flex-1 items-start gap-3">
        <Avatar
          name={member.name}
          size="md"
          className={cn(member.status === "disabled" && "opacity-60")}
        />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <span
              className={cn(
                "text-[14px] font-bold text-ink",
                member.status === "disabled" && "text-muted",
              )}
            >
              {member.name}
            </span>
            {member.isSelf ? <Badge tone="outline">Vous</Badge> : null}
            {member.isAdmin ? <Badge tone="green">Administrateur</Badge> : null}
            {member.status === "disabled" ? <Badge tone="neutral">Désactivé</Badge> : null}
          </div>
          <div className="mt-0.5 truncate text-[12.5px] text-muted">{member.email}</div>
          <div className="mt-2 flex flex-wrap items-center gap-1.5">
            {member.roleIds.length === 0 ? (
              <span className="text-[12px] text-muted">Aucun rôle particulier</span>
            ) : (
              member.roleIds.map((roleId) =>
                roleName.has(roleId) ? (
                  <Badge key={roleId} tone="ochre" className="font-semibold">
                    {roleName.get(roleId)}
                  </Badge>
                ) : null,
              )
            )}
            {member.managerName ? (
              <span className="text-[12px] text-muted">· Responsable : {member.managerName}</span>
            ) : (
              <span className="text-[12px] text-muted">· Sans responsable</span>
            )}
          </div>
        </div>
      </div>
      {team.canManage ? (
        <div className="flex shrink-0 items-center justify-end gap-1.5">
          <Button variant="secondary" size="sm" icon={Pencil} onClick={() => onEdit(member)}>
            Modifier
          </Button>
          {!member.isSelf ? (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button
                  type="button"
                  className="flex size-8 items-center justify-center rounded-lg text-muted transition hover:bg-ink/5 hover:text-ink"
                  aria-label={`Plus d’actions pour ${member.name}`}
                >
                  <MoreHorizontal className="size-4" aria-hidden />
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent>
                <DropdownMenuItem
                  icon={member.status === "active" ? UserX : UserCheck}
                  danger={member.status === "active"}
                  onSelect={() => onToggle(member)}
                >
                  {member.status === "active" ? "Désactiver l’accès" : "Réactiver l’accès"}
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          ) : null}
        </div>
      ) : null}
    </li>
  );

  return (
    <div className="space-y-4">
      <Card className="overflow-hidden">
        <ul className="divide-y divide-line/70">{active.map(renderRow)}</ul>
      </Card>
      {disabled.length > 0 ? (
        <div>
          <h3 className="mb-2 px-1 text-[11.5px] font-bold uppercase tracking-[0.12em] text-muted">
            Accès désactivés ({disabled.length})
          </h3>
          <Card className="overflow-hidden">
            <ul className="divide-y divide-line/70">{disabled.map(renderRow)}</ul>
          </Card>
        </div>
      ) : null}
      {!team.canManage ? (
        <p className="flex items-center gap-2 px-1 text-[12.5px] text-muted">
          <Lock className="size-3.5" aria-hidden />
          Seuls les administrateurs de l’espace peuvent inviter ou modifier des collaborateurs.
        </p>
      ) : null}
    </div>
  );
}

export function TeamPage() {
  const { me } = useAuth();
  const queryClient = useQueryClient();
  const query = useTeam();
  const [tab, setTab] = useState("members");
  const [inviteOpen, setInviteOpen] = useState(false);
  const [roleDialog, setRoleDialog] = useState<{ role: RoleDTO | null } | null>(null);
  const [editMember, setEditMember] = useState<MemberDTO | null>(null);
  const [toggleMember, setToggleMember] = useState<MemberDTO | null>(null);
  const [archiveRole, setArchiveRole] = useState<RoleDTO | null>(null);
  const [revokeInvite, setRevokeInvite] = useState<InvitationDTO | null>(null);

  const toggleMutation = useMutation({
    mutationFn: (member: MemberDTO) =>
      apiFetch(`/team/members/${member.id}`, {
        method: "PATCH",
        body: { status: member.status === "active" ? "disabled" : "active" },
      }),
    onSuccess: async (_data, member) => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["team", me?.membership.id] }),
        queryClient.invalidateQueries({ queryKey: ["dashboard", me?.membership.id] }),
        queryClient.invalidateQueries({ queryKey: ["requests", me?.membership.id] }),
      ]);
      toast.success(member.status === "active" ? "Accès désactivé" : "Accès réactivé", {
        description:
          member.status === "active"
            ? "Les sessions du collaborateur sont fermées et ses tâches en attente sont réattribuées aux administrateurs."
            : `${member.name} peut à nouveau se connecter.`,
      });
    },
    onError: (error) => toastApiError(error),
  });

  if (query.isPending) return <TeamSkeleton />;
  if (query.isError) {
    return (
      <Card className="p-8 text-center">
        <h1 className="font-display text-2xl font-semibold text-ink">
          Impossible de charger l’équipe
        </h1>
        <Button className="mt-4" onClick={() => void query.refetch()}>
          Réessayer
        </Button>
      </Card>
    );
  }

  const team = query.data;
  const activeRoles = team.roles;
  const roleName = new Map(activeRoles.map((role) => [role.id, role.name]));
  const pendingInvites = team.invitations;

  return (
    <div className="space-y-6">
      <PageTitle
        title="Équipe"
        description="Invitez vos collaborateurs, définissez leurs responsabilités et leur responsable hiérarchique. Les rôles servent à attribuer des validations à un groupe."
        actions={
          team.canManage ? (
            <>
              <Button variant="secondary" icon={Plus} onClick={() => setRoleDialog({ role: null })}>
                Nouveau rôle
              </Button>
              <Button icon={UserPlus} onClick={() => setInviteOpen(true)}>
                Inviter un collaborateur
              </Button>
            </>
          ) : undefined
        }
      />

      {me?.membership.sandbox ? (
        <Alert tone="info" title="Gestion de l’équipe en lecture seule">
          Dans la démonstration, vous pouvez explorer les collaborateurs, les rôles et les
          invitations en attente. L’invitation de nouveaux membres est réservée aux vrais espaces de
          travail.
        </Alert>
      ) : null}

      <Tabs value={tab} onValueChange={setTab}>
        <TabsList>
          <TabsTrigger value="members">
            <Users className="size-4" aria-hidden />
            Collaborateurs
            <span className="rounded-full bg-paper px-1.5 text-[11px] font-bold text-muted">
              {team.members.length}
            </span>
          </TabsTrigger>
          <TabsTrigger value="roles">
            <ShieldCheck className="size-4" aria-hidden />
            Rôles
            <span className="rounded-full bg-paper px-1.5 text-[11px] font-bold text-muted">
              {activeRoles.length}
            </span>
          </TabsTrigger>
          {pendingInvites.length > 0 ? (
            <TabsTrigger value="invitations">
              <Mail className="size-4" aria-hidden />
              Invitations
              <span className="rounded-full bg-ochre-100 px-1.5 text-[11px] font-bold text-ochre-700">
                {pendingInvites.length}
              </span>
            </TabsTrigger>
          ) : null}
        </TabsList>

        <TabsContent value="members" className="mt-4">
          <MembersTab team={team} onEdit={setEditMember} onToggle={setToggleMember} />
        </TabsContent>

        <TabsContent value="roles" className="mt-4">
          {activeRoles.length === 0 ? (
            <EmptyState
              icon={ShieldCheck}
              title="Aucun rôle défini"
              description="Créez des rôles comme « Direction », « Comptabilité » ou « RH » pour attribuer une étape de validation à tous leurs membres."
              action={
                team.canManage ? (
                  <Button icon={Plus} onClick={() => setRoleDialog({ role: null })}>
                    Créer un rôle
                  </Button>
                ) : undefined
              }
            />
          ) : (
            <Card className="overflow-hidden">
              <ul className="divide-y divide-line/70">
                {activeRoles.map((role, index) => (
                  <li
                    key={role.id}
                    className="flex flex-col gap-3 px-4 py-4 sm:flex-row sm:items-center sm:px-5"
                  >
                    <div className="flex min-w-0 flex-1 items-start gap-3">
                      <span
                        className={cn(
                          "flex size-10 shrink-0 items-center justify-center rounded-xl font-display text-[18px] font-bold",
                          index % 3 === 0
                            ? "bg-forest-100 text-forest-800"
                            : index % 3 === 1
                              ? "bg-ochre-100 text-ochre-700"
                              : "bg-sky-100 text-sky-800",
                        )}
                        aria-hidden
                      >
                        {role.name.charAt(0)}
                      </span>
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="text-[14px] font-bold text-ink">{role.name}</h3>
                          <Badge tone="neutral">
                            {role.memberCount} membre{role.memberCount > 1 ? "s" : ""} actif
                            {role.memberCount > 1 ? "s" : ""}
                          </Badge>
                        </div>
                        <p className="mt-0.5 text-[13px] leading-relaxed text-muted">
                          {role.description || "Aucune description."}
                        </p>
                      </div>
                    </div>
                    {team.canManage ? (
                      <div className="flex shrink-0 items-center justify-end gap-1.5">
                        <Button
                          variant="secondary"
                          size="sm"
                          icon={Pencil}
                          onClick={() => setRoleDialog({ role })}
                        >
                          Modifier
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          icon={Archive}
                          onClick={() => setArchiveRole(role)}
                        >
                          Archiver
                        </Button>
                      </div>
                    ) : null}
                  </li>
                ))}
              </ul>
            </Card>
          )}
          <p className="mt-3 flex items-start gap-2 px-1 text-[12.5px] leading-relaxed text-muted">
            <Lock className="mt-0.5 size-3.5 shrink-0" aria-hidden />
            Un rôle utilisé dans un processus en brouillon ou publié ne peut pas être archivé :
            modifiez d’abord le circuit concerné.
          </p>
        </TabsContent>

        {pendingInvites.length > 0 ? (
          <TabsContent value="invitations" className="mt-4">
            <Card className="overflow-hidden">
              <ul className="divide-y divide-line/70">
                {pendingInvites.map((invitation) => (
                  <li
                    key={invitation.id}
                    className="flex flex-col gap-3 px-4 py-4 sm:flex-row sm:items-center sm:px-5"
                  >
                    <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-ochre-50 text-ochre-600">
                      <Mail className="size-4.5" aria-hidden />
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-[14px] font-bold text-ink">{invitation.name}</span>
                        <span className="text-[12.5px] text-muted">{invitation.email}</span>
                        {invitation.isAdmin ? <Badge tone="green">Administrateur</Badge> : null}
                      </div>
                      <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[12px] text-muted">
                        {invitation.roleIds
                          .filter((roleId) => roleName.has(roleId))
                          .map((roleId) => (
                            <Badge key={roleId} tone="ochre">
                              {roleName.get(roleId)}
                            </Badge>
                          ))}
                        <span>
                          Invitée {timeAgo(invitation.createdAt)} · expire le{" "}
                          {formatDateTime(invitation.expiresAt)}
                        </span>
                      </div>
                    </div>
                    {team.canManage ? (
                      <Button
                        variant="secondary"
                        size="sm"
                        icon={UserX}
                        onClick={() => setRevokeInvite(invitation)}
                      >
                        Annuler
                      </Button>
                    ) : null}
                  </li>
                ))}
              </ul>
            </Card>
          </TabsContent>
        ) : null}
      </Tabs>

      {inviteOpen ? (
        <InviteDialog
          open={inviteOpen}
          onOpenChange={setInviteOpen}
          roles={activeRoles}
          organizationName={me?.membership.organizationName ?? ""}
        />
      ) : null}
      {roleDialog ? (
        <RoleDialog
          role={roleDialog.role}
          onOpenChange={(open) => (!open ? setRoleDialog(null) : undefined)}
        />
      ) : null}
      {editMember ? (
        <EditMemberDialog
          member={editMember}
          roles={activeRoles}
          members={team.members}
          onClose={() => setEditMember(null)}
        />
      ) : null}

      <ConfirmDialog
        open={toggleMember !== null}
        onOpenChange={(open) => (!open ? setToggleMember(null) : undefined)}
        tone={toggleMember?.status === "active" ? "danger" : "default"}
        title={
          toggleMember
            ? toggleMember.status === "active"
              ? `Désactiver l’accès de ${toggleMember.name} ?`
              : `Réactiver l’accès de ${toggleMember.name} ?`
            : ""
        }
        description={
          toggleMember?.status === "active"
            ? "Ses sessions seront fermées immédiatement. Les validations qui lui étaient attribuées et encore en attente seront confiées aux administrateurs. Ses demandes et son historique sont conservés."
            : "Le collaborateur pourra à nouveau se connecter et retrouver ses demandes. Ses validations déjà traitées restent inchangées."
        }
        confirmLabel={toggleMember?.status === "active" ? "Désactiver" : "Réactiver"}
        onConfirm={async () => {
          if (toggleMember) {
            try {
              await toggleMutation.mutateAsync(toggleMember);
            } catch {
              // Le message d'erreur est déjà affiché par la mutation.
            }
          }
        }}
      />

      <ConfirmDialog
        open={archiveRole !== null}
        onOpenChange={(open) => (!open ? setArchiveRole(null) : undefined)}
        tone="danger"
        title={archiveRole ? `Archiver le rôle « ${archiveRole.name} » ?` : ""}
        description="Le rôle ne sera plus proposé pour les nouvelles étapes de validation et ses membres le perdront. Cette action est refusée si un processus en brouillon ou publié l’utilise encore."
        confirmLabel="Archiver le rôle"
        onConfirm={async () => {
          if (!archiveRole) return;
          try {
            await apiFetch(`/team/roles/${archiveRole.id}/archive`, { method: "POST" });
            await queryClient.invalidateQueries({ queryKey: ["team", me?.membership.id] });
            toast.success("Rôle archivé");
          } catch (error) {
            toastApiError(error);
          }
        }}
      />

      <ConfirmDialog
        open={revokeInvite !== null}
        onOpenChange={(open) => (!open ? setRevokeInvite(null) : undefined)}
        tone="danger"
        title={revokeInvite ? `Annuler l’invitation de ${revokeInvite.name} ?` : ""}
        description="Le lien envoyé par e-mail ne fonctionnera plus. Vous pourrez créer une nouvelle invitation à tout moment."
        confirmLabel="Annuler l’invitation"
        onConfirm={async () => {
          if (!revokeInvite) return;
          try {
            await apiFetch(`/team/invitations/${revokeInvite.id}`, { method: "DELETE" });
            await queryClient.invalidateQueries({ queryKey: ["team", me?.membership.id] });
            toast.success("Invitation annulée");
          } catch (error) {
            toastApiError(error);
          }
        }}
      />
    </div>
  );
}
