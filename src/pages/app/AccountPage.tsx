import { CheckCircle2, KeyRound, UserRound } from "lucide-react";
import { useState, type FormEvent } from "react";
import { Badge, Button, Card, Field, Input, buttonStyles } from "@/components/ui";
import { PasswordInput } from "@/pages/auth/AuthLayout";
import { ApiError, apiFetch } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { toastApiError } from "@/lib/errors";
import { toast } from "sonner";

export function AccountPage() {
  const { me, refreshMe, logout } = useAuth();
  const [name, setName] = useState(me?.user.name ?? "");
  const [nameError, setNameError] = useState<string | null>(null);
  const [savingName, setSavingName] = useState(false);
  const [passwords, setPasswords] = useState({ current: "", next: "", confirm: "" });
  const [passwordErrors, setPasswordErrors] = useState<Record<string, string>>({});
  const [savingPassword, setSavingPassword] = useState(false);

  if (!me) return null;

  async function saveName(event: FormEvent) {
    event.preventDefault();
    if (name.trim().length < 2) {
      setNameError("Le nom doit contenir au moins 2 caractères.");
      return;
    }
    setSavingName(true);
    setNameError(null);
    try {
      await apiFetch("/auth/profile", { method: "PATCH", body: { name: name.trim() } });
      await refreshMe();
      toast.success("Profil mis à jour");
    } catch (error) {
      if (error instanceof ApiError && error.fields?.name) setNameError(error.fields.name);
      toastApiError(error);
    } finally {
      setSavingName(false);
    }
  }

  async function savePassword(event: FormEvent) {
    event.preventDefault();
    const errors: Record<string, string> = {};
    if (!passwords.current) errors.current = "Saisissez votre mot de passe actuel.";
    if (
      passwords.next.length < 8 ||
      !/[a-zA-Z]/.test(passwords.next) ||
      !/[0-9]/.test(passwords.next)
    ) {
      errors.next = "8 caractères minimum, avec au moins une lettre et un chiffre.";
    }
    if (passwords.next !== passwords.confirm)
      errors.confirm = "Les deux mots de passe ne correspondent pas.";
    setPasswordErrors(errors);
    if (Object.keys(errors).length > 0) return;
    setSavingPassword(true);
    try {
      await apiFetch("/auth/change-password", {
        method: "POST",
        body: { currentPassword: passwords.current, newPassword: passwords.next },
      });
      setPasswords({ current: "", next: "", confirm: "" });
      toast.success("Mot de passe mis à jour", {
        description: "Vos autres sessions ouvertes ont été déconnectées.",
      });
    } catch (error) {
      if (error instanceof ApiError && error.fields) {
        setPasswordErrors({
          current: error.fields.currentPassword ?? "",
          next: error.fields.newPassword ?? "",
        });
      }
      toastApiError(error);
    } finally {
      setSavingPassword(false);
    }
  }

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <div>
        <h1 className="font-display text-[32px] font-semibold leading-tight tracking-[-0.02em] text-ink sm:text-[36px]">
          Mon compte
        </h1>
        <p className="mt-1.5 text-[14.5px] text-muted">
          Vos informations personnelles et la sécurité de votre connexion.
        </p>
      </div>

      <Card className="p-5 sm:p-6">
        <div className="flex items-center gap-3">
          <span className="flex size-9 items-center justify-center rounded-xl bg-forest-50 text-forest-700">
            <UserRound className="size-4.5" aria-hidden />
          </span>
          <div>
            <h2 className="font-display text-[21px] font-semibold text-ink">Profil</h2>
            <p className="text-[12.5px] text-muted">
              Espace « {me.membership.organizationName} » ·{" "}
              {me.membership.isAdmin
                ? "Administrateur"
                : me.membership.roleNames.join(", ") || "Collaborateur"}
            </p>
          </div>
        </div>
        <form onSubmit={saveName} noValidate className="mt-5 space-y-4">
          <Field label="Nom affiché" htmlFor="account-name" error={nameError ?? undefined} required>
            <Input
              id="account-name"
              autoComplete="name"
              value={name}
              onChange={(event) => {
                setName(event.target.value);
                setNameError(null);
              }}
              aria-invalid={Boolean(nameError)}
            />
          </Field>
          <Field
            label="Adresse e-mail"
            htmlFor="account-email"
            hint="L’adresse e-mail identifie votre compte et ne peut pas être modifiée ici."
          >
            <Input id="account-email" type="email" value={me.user.email} disabled readOnly />
          </Field>
          <div className="flex justify-end">
            <Button type="submit" loading={savingName}>
              Enregistrer le profil
            </Button>
          </div>
        </form>
      </Card>

      <Card className="p-5 sm:p-6">
        <div className="flex items-center gap-3">
          <span className="flex size-9 items-center justify-center rounded-xl bg-ochre-50 text-ochre-600">
            <KeyRound className="size-4.5" aria-hidden />
          </span>
          <div>
            <h2 className="font-display text-[21px] font-semibold text-ink">Mot de passe</h2>
            <p className="text-[12.5px] text-muted">
              Le changement déconnecte vos autres navigateurs et appareils.
            </p>
          </div>
        </div>
        <form onSubmit={savePassword} noValidate className="mt-5 space-y-4">
          <Field
            label="Mot de passe actuel"
            htmlFor="account-current"
            error={passwordErrors.current || undefined}
            required
          >
            <PasswordInput
              id="account-current"
              autoComplete="current-password"
              value={passwords.current}
              onChange={(event) =>
                setPasswords((previous) => ({ ...previous, current: event.target.value }))
              }
            />
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field
              label="Nouveau mot de passe"
              htmlFor="account-next"
              error={passwordErrors.next || undefined}
              hint="8 caractères minimum, avec au moins une lettre et un chiffre."
              required
            >
              <PasswordInput
                id="account-next"
                autoComplete="new-password"
                value={passwords.next}
                onChange={(event) =>
                  setPasswords((previous) => ({ ...previous, next: event.target.value }))
                }
              />
            </Field>
            <Field
              label="Confirmation"
              htmlFor="account-confirm"
              error={passwordErrors.confirm || undefined}
              required
            >
              <PasswordInput
                id="account-confirm"
                autoComplete="new-password"
                value={passwords.confirm}
                onChange={(event) =>
                  setPasswords((previous) => ({ ...previous, confirm: event.target.value }))
                }
              />
            </Field>
          </div>
          <div className="flex justify-end">
            <Button type="submit" loading={savingPassword}>
              Changer le mot de passe
            </Button>
          </div>
        </form>
      </Card>

      <Card className="p-5 sm:p-6">
        <div className="flex items-start gap-3">
          <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-forest-50 text-forest-700">
            <CheckCircle2 className="size-4.5" aria-hidden />
          </span>
          <div className="min-w-0 flex-1">
            <h2 className="font-display text-[21px] font-semibold text-ink">Espace de travail</h2>
            <div className="mt-2 flex flex-wrap items-center gap-2 text-[13px]">
              <span className="font-semibold text-ink">{me.membership.organizationName}</span>
              <Badge tone={me.membership.isAdmin ? "green" : "neutral"}>
                {me.membership.isAdmin ? "Administrateur" : "Collaborateur"}
              </Badge>
              {me.membership.roleNames.map((role) => (
                <Badge key={role} tone="outline">
                  {role}
                </Badge>
              ))}
            </div>
            <p className="mt-2 text-[12.5px] leading-relaxed text-muted">
              Un compte FlowDesk appartient à un seul espace de travail. Les données de votre espace
              sont isolées de celles des autres entreprises.
            </p>
            <div className="mt-4 flex flex-wrap items-center gap-3">
              <button
                type="button"
                className={buttonStyles("secondary", "sm")}
                onClick={() => void logout()}
              >
                Se déconnecter de cet appareil
              </button>
            </div>
          </div>
        </div>
      </Card>
    </div>
  );
}
