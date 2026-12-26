import { useQuery } from "@tanstack/react-query";
import { ArrowRight, CheckCircle2, MailCheck, MailQuestion, UserPlus } from "lucide-react";
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import {
  Link,
  Navigate,
  useLocation,
  useNavigate,
  useParams,
  useSearchParams,
} from "react-router-dom";
import type { AuthSessionResponse, InvitationPublicDTO } from "@shared/api";
import { ApiError, apiFetch } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { toastApiError } from "@/lib/errors";
import { Alert, Button, Field, Input, Skeleton, buttonStyles } from "@/components/ui";
import { AuthShell, DevMailNotice, FormErrorAlert, PasswordInput } from "./AuthLayout";

const PASSWORD_HINT = "8 caractères minimum, avec au moins une lettre et un chiffre.";

function emailLooksValid(value: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim());
}

function passwordIssue(value: string): string | null {
  if (value.length < 8) return "Le mot de passe doit contenir au moins 8 caractères.";
  if (!/[a-zA-Z]/.test(value) || !/[0-9]/.test(value)) {
    return "Le mot de passe doit contenir au moins une lettre et un chiffre.";
  }
  return null;
}

function FormActions({ children }: { children: ReactNode }) {
  return <div className="mt-6 space-y-3">{children}</div>;
}

/* --------------------------------- Connexion -------------------------------- */

export function LoginPage() {
  const { login, status, me, mode } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [unverified, setUnverified] = useState(false);
  const [resending, setResending] = useState(false);
  const [resent, setResent] = useState(false);

  const fromState = (location.state as { from?: string } | null)?.from;
  const from = fromState && fromState.startsWith("/app") ? fromState : "/app";

  if (status === "ready" && me && mode === "user") {
    return <Navigate to={from} replace />;
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!emailLooksValid(email)) {
      setError("Saisissez une adresse e-mail valide.");
      return;
    }
    if (!password) {
      setError("Saisissez votre mot de passe.");
      return;
    }
    setPending(true);
    setError(null);
    setUnverified(false);
    setResent(false);
    try {
      const session = await apiFetch<AuthSessionResponse>("/auth/login", {
        method: "POST",
        body: { email, password },
      });
      login(session);
      navigate(from, { replace: true });
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message);
        if (err.code === "EMAIL_NOT_VERIFIED") setUnverified(true);
      } else {
        setError("Connexion impossible. Réessayez.");
      }
    } finally {
      setPending(false);
    }
  }

  async function resend() {
    setResending(true);
    try {
      await apiFetch("/auth/resend-verification", { method: "POST", body: { email } });
      setResent(true);
    } catch (err) {
      toastApiError(err);
    } finally {
      setResending(false);
    }
  }

  return (
    <AuthShell
      title="Bon retour parmi nous"
      subtitle="Connectez-vous pour retrouver votre espace de travail, vos demandes en cours et vos validations à traiter."
      footer={
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <span>
            Pas encore de compte ?{" "}
            <Link to="/inscription" className="font-semibold text-forest-700 hover:text-forest-900">
              Créer mon espace
            </Link>
          </span>
          <Link to="/demo" className="font-semibold text-forest-700 hover:text-forest-900">
            Essayer la démo →
          </Link>
        </div>
      }
    >
      <form onSubmit={submit} noValidate className="space-y-4">
        <FormErrorAlert message={error} />
        {unverified ? (
          <Alert tone="warning" title="Adresse e-mail non confirmée">
            <p>
              Ouvrez l’e-mail de confirmation reçu lors de l’inscription, ou demandez-en un nouveau.
            </p>
            <div className="mt-2">
              {resent ? (
                <span className="font-semibold">Un nouvel e-mail vient d’être envoyé.</span>
              ) : (
                <Button size="sm" variant="secondary" onClick={resend} loading={resending}>
                  Renvoyer l’e-mail de confirmation
                </Button>
              )}
            </div>
          </Alert>
        ) : null}
        <Field label="Adresse e-mail" htmlFor="login-email">
          <Input
            id="login-email"
            type="email"
            autoComplete="email"
            placeholder="vous@entreprise.mg"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            required
          />
        </Field>
        <div>
          <div className="mb-1.5 flex items-center justify-between">
            <label htmlFor="login-password" className="text-[13.5px] font-semibold text-ink">
              Mot de passe
            </label>
            <Link
              to="/mot-de-passe-oublie"
              className="text-[12.5px] font-semibold text-forest-700 hover:text-forest-900"
            >
              Mot de passe oublié ?
            </Link>
          </div>
          <PasswordInput
            id="login-password"
            autoComplete="current-password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            required
          />
        </div>
        <FormActions>
          <Button type="submit" size="lg" loading={pending} className="w-full">
            Se connecter
            <ArrowRight className="size-4" aria-hidden />
          </Button>
          <DevMailNotice />
        </FormActions>
      </form>
    </AuthShell>
  );
}

/* -------------------------------- Inscription ------------------------------- */

export function SignupPage() {
  const [values, setValues] = useState({
    name: "",
    organizationName: "",
    email: "",
    password: "",
    confirm: "",
  });
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [submittedEmail, setSubmittedEmail] = useState<string | null>(null);
  const [resending, setResending] = useState(false);
  const [resent, setResent] = useState(false);

  function update(key: keyof typeof values, value: string) {
    setValues((previous) => ({ ...previous, [key]: value }));
    setFieldErrors((previous) => {
      if (!previous[key]) return previous;
      const next = { ...previous };
      delete next[key];
      return next;
    });
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    const errors: Record<string, string> = {};
    if (values.name.trim().length < 2) errors.name = "Indiquez votre nom complet.";
    if (values.organizationName.trim().length < 2)
      errors.organizationName = "Indiquez le nom de votre entreprise.";
    if (!emailLooksValid(values.email)) errors.email = "Adresse e-mail invalide.";
    const pwdIssue = passwordIssue(values.password);
    if (pwdIssue) errors.password = pwdIssue;
    if (values.confirm !== values.password)
      errors.confirm = "Les deux mots de passe ne correspondent pas.";
    setFieldErrors(errors);
    if (Object.keys(errors).length > 0) return;

    setPending(true);
    setError(null);
    try {
      await apiFetch("/auth/signup", {
        method: "POST",
        body: {
          name: values.name.trim(),
          organizationName: values.organizationName.trim(),
          email: values.email.trim(),
          password: values.password,
        },
      });
      setSubmittedEmail(values.email.trim().toLowerCase());
    } catch (err) {
      if (err instanceof ApiError) {
        if (err.fields) setFieldErrors(err.fields);
        setError(err.message);
      } else {
        setError("L’inscription n’a pas pu aboutir. Réessayez.");
      }
    } finally {
      setPending(false);
    }
  }

  async function resend() {
    if (!submittedEmail) return;
    setResending(true);
    try {
      await apiFetch("/auth/resend-verification", {
        method: "POST",
        body: { email: submittedEmail },
      });
      setResent(true);
    } catch (err) {
      toastApiError(err);
    } finally {
      setResending(false);
    }
  }

  if (submittedEmail) {
    return (
      <AuthShell
        icon={<MailCheck className="size-5" aria-hidden />}
        title="Vérifiez votre boîte e-mail"
        subtitle={
          <>
            Un lien de confirmation vient d’être envoyé à{" "}
            <strong className="font-semibold text-ink">{submittedEmail}</strong>. Il reste valable
            24 heures.
          </>
        }
        footer={
          <span>
            Déjà confirmé ?{" "}
            <Link to="/connexion" className="font-semibold text-forest-700 hover:text-forest-900">
              Se connecter
            </Link>
          </span>
        }
      >
        <div className="rounded-2xl border border-line bg-surface p-5 shadow-card">
          <ol className="space-y-3 text-[13.5px] leading-relaxed text-ink-soft">
            <li className="flex gap-3">
              <span className="flex size-5 shrink-0 items-center justify-center rounded-full bg-forest-700 text-[11px] font-bold text-cream">
                1
              </span>
              Ouvrez l’e-mail reçu et cliquez sur « Confirmer mon adresse ».
            </li>
            <li className="flex gap-3">
              <span className="flex size-5 shrink-0 items-center justify-center rounded-full bg-forest-700 text-[11px] font-bold text-cream">
                2
              </span>
              Votre espace de travail est créé : vous êtes administrateur de votre entreprise.
            </li>
            <li className="flex gap-3">
              <span className="flex size-5 shrink-0 items-center justify-center rounded-full bg-forest-700 text-[11px] font-bold text-cream">
                3
              </span>
              Invitez vos collaborateurs et publiez votre premier processus.
            </li>
          </ol>
          <div className="mt-4 border-t border-line pt-4">
            {resent ? (
              <p className="text-[13px] font-semibold text-forest-700">
                Un nouvel e-mail vient d’être envoyé.
              </p>
            ) : (
              <Button variant="secondary" size="sm" onClick={resend} loading={resending}>
                Renvoyer l’e-mail de confirmation
              </Button>
            )}
          </div>
        </div>
        <DevMailNotice className="mt-4" />
      </AuthShell>
    );
  }

  return (
    <AuthShell
      title="Créez votre espace de travail"
      subtitle="Quelques informations suffisent. Vous pourrez inviter votre équipe et configurer vos processus juste après."
      footer={
        <span>
          Vous avez déjà un compte ?{" "}
          <Link to="/connexion" className="font-semibold text-forest-700 hover:text-forest-900">
            Se connecter
          </Link>
        </span>
      }
    >
      <form onSubmit={submit} noValidate className="space-y-4">
        <FormErrorAlert message={error} />
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Votre nom" htmlFor="signup-name" error={fieldErrors.name} required>
            <Input
              id="signup-name"
              autoComplete="name"
              placeholder="Aina Rakoto"
              value={values.name}
              onChange={(event) => update("name", event.target.value)}
              aria-invalid={Boolean(fieldErrors.name)}
            />
          </Field>
          <Field
            label="Entreprise"
            htmlFor="signup-org"
            error={fieldErrors.organizationName}
            required
          >
            <Input
              id="signup-org"
              autoComplete="organization"
              placeholder="Miaraka Distribution"
              value={values.organizationName}
              onChange={(event) => update("organizationName", event.target.value)}
              aria-invalid={Boolean(fieldErrors.organizationName)}
            />
          </Field>
        </div>
        <Field
          label="Adresse e-mail professionnelle"
          htmlFor="signup-email"
          error={fieldErrors.email}
          required
        >
          <Input
            id="signup-email"
            type="email"
            autoComplete="email"
            placeholder="vous@entreprise.mg"
            value={values.email}
            onChange={(event) => update("email", event.target.value)}
            aria-invalid={Boolean(fieldErrors.email)}
          />
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field
            label="Mot de passe"
            htmlFor="signup-password"
            error={fieldErrors.password}
            hint={PASSWORD_HINT}
            required
          >
            <PasswordInput
              id="signup-password"
              autoComplete="new-password"
              value={values.password}
              onChange={(event) => update("password", event.target.value)}
            />
          </Field>
          <Field label="Confirmation" htmlFor="signup-confirm" error={fieldErrors.confirm} required>
            <PasswordInput
              id="signup-confirm"
              autoComplete="new-password"
              value={values.confirm}
              onChange={(event) => update("confirm", event.target.value)}
            />
          </Field>
        </div>
        <FormActions>
          <Button type="submit" size="lg" loading={pending} className="w-full">
            <UserPlus className="size-4" aria-hidden />
            Créer mon espace
          </Button>
          <DevMailNotice />
          <p className="text-center text-[12px] leading-relaxed text-muted">
            En créant un compte, vous acceptez que vos données soient utilisées pour faire
            fonctionner votre espace de travail. Aucun cookie publicitaire ni traceur tiers.
          </p>
        </FormActions>
      </form>
    </AuthShell>
  );
}

/* ---------------------------- Vérification e-mail --------------------------- */

function ResendVerificationForm({ defaultEmail = "" }: { defaultEmail?: string }) {
  const [email, setEmail] = useState(defaultEmail);
  const [pending, setPending] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!emailLooksValid(email)) {
      setError("Saisissez une adresse e-mail valide.");
      return;
    }
    setPending(true);
    setError(null);
    try {
      await apiFetch("/auth/resend-verification", { method: "POST", body: { email } });
      setSent(true);
    } catch (err) {
      if (err instanceof ApiError) setError(err.message);
      else setError("Envoi impossible. Réessayez.");
    } finally {
      setPending(false);
    }
  }

  if (sent) {
    return (
      <Alert tone="success" title="E-mail envoyé">
        Si un compte non confirmé existe pour <strong>{email}</strong>, un nouveau lien vient d’être
        envoyé. Pensez à vérifier vos indésirables.
      </Alert>
    );
  }

  return (
    <form onSubmit={submit} noValidate className="space-y-3">
      <FormErrorAlert message={error} />
      <Field label="Adresse e-mail de votre compte" htmlFor="resend-email">
        <Input
          id="resend-email"
          type="email"
          value={email}
          placeholder="vous@entreprise.mg"
          onChange={(event) => setEmail(event.target.value)}
          required
        />
      </Field>
      <Button type="submit" variant="secondary" loading={pending}>
        Renvoyer l’e-mail de confirmation
      </Button>
    </form>
  );
}

export function VerifyEmailPage() {
  const [params] = useSearchParams();
  const token = params.get("token");
  const { login } = useAuth();
  const navigate = useNavigate();
  const started = useRef(false);
  const [state, setState] = useState<{
    status: "verifying" | "error" | "success";
    message?: string;
  }>(() =>
    token
      ? { status: "verifying" }
      : { status: "error", message: "Ce lien de confirmation est incomplet." },
  );

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    if (!token) return;
    void (async () => {
      try {
        const session = await apiFetch<AuthSessionResponse>("/auth/verify-email", {
          method: "POST",
          body: { token },
        });
        login(session);
        setState({ status: "success" });
        navigate("/app", { replace: true });
      } catch (err) {
        setState({
          status: "error",
          message: err instanceof ApiError ? err.message : "La confirmation a échoué. Réessayez.",
        });
      }
    })();
  }, [token, login, navigate]);

  if (state.status === "verifying" || state.status === "success") {
    return (
      <AuthShell
        icon={<MailCheck className="size-5" aria-hidden />}
        title="Confirmation de votre adresse"
        subtitle="Nous vérifions votre lien et ouvrons votre espace de travail."
      >
        <div
          className="flex items-center gap-3 rounded-2xl border border-line bg-surface p-5 text-sm text-muted shadow-card"
          role="status"
        >
          <span
            className="size-5 animate-spin rounded-full border-2 border-forest-200 border-t-forest-700"
            aria-hidden
          />
          {state.status === "success"
            ? "Adresse confirmée, ouverture de votre espace…"
            : "Vérification en cours…"}
        </div>
      </AuthShell>
    );
  }

  return (
    <AuthShell
      icon={<MailQuestion className="size-5" aria-hidden />}
      title="Lien de confirmation invalide"
      subtitle="Le lien est peut-être expiré, déjà utilisé, ou incomplet. Vous pouvez demander un nouvel e-mail."
      footer={
        <span>
          <Link to="/connexion" className="font-semibold text-forest-700 hover:text-forest-900">
            Retour à la connexion
          </Link>
        </span>
      }
    >
      <FormErrorAlert message={state.message ?? null} />
      <div className="rounded-2xl border border-line bg-surface p-5 shadow-card">
        <ResendVerificationForm />
      </div>
      <DevMailNotice className="mt-4" />
    </AuthShell>
  );
}

/* --------------------------- Mot de passe oublié --------------------------- */

export function ForgotPasswordPage() {
  const [email, setEmail] = useState("");
  const [pending, setPending] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!emailLooksValid(email)) {
      setError("Saisissez une adresse e-mail valide.");
      return;
    }
    setPending(true);
    setError(null);
    try {
      await apiFetch("/auth/forgot-password", { method: "POST", body: { email } });
      setSubmitted(true);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Demande impossible. Réessayez.");
    } finally {
      setPending(false);
    }
  }

  return (
    <AuthShell
      icon={<MailQuestion className="size-5" aria-hidden />}
      title="Mot de passe oublié ?"
      subtitle="Indiquez votre adresse e-mail : si un compte y est associé, vous recevrez un lien pour choisir un nouveau mot de passe."
      footer={
        <span>
          <Link to="/connexion" className="font-semibold text-forest-700 hover:text-forest-900">
            Retour à la connexion
          </Link>
        </span>
      }
    >
      {submitted ? (
        <div className="space-y-4">
          <Alert tone="success" title="Demande envoyée">
            Si un compte existe pour <strong>{email.trim().toLowerCase()}</strong>, un e-mail
            contenant le lien de réinitialisation vient d’être envoyé. Le lien expire dans une
            heure.
          </Alert>
          <DevMailNotice />
        </div>
      ) : (
        <form onSubmit={submit} noValidate className="space-y-4">
          <FormErrorAlert message={error} />
          <Field label="Adresse e-mail" htmlFor="forgot-email">
            <Input
              id="forgot-email"
              type="email"
              autoComplete="email"
              placeholder="vous@entreprise.mg"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              required
            />
          </Field>
          <Button type="submit" size="lg" loading={pending} className="w-full">
            Recevoir le lien de réinitialisation
          </Button>
          <DevMailNotice />
        </form>
      )}
    </AuthShell>
  );
}

export function ResetPasswordPage() {
  const [params] = useSearchParams();
  const token = params.get("token");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [done, setDone] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    const errors: Record<string, string> = {};
    const issue = passwordIssue(password);
    if (issue) errors.password = issue;
    if (confirm !== password) errors.confirm = "Les deux mots de passe ne correspondent pas.";
    setFieldErrors(errors);
    if (Object.keys(errors).length > 0 || !token) return;
    setPending(true);
    setError(null);
    try {
      await apiFetch("/auth/reset-password", { method: "POST", body: { token, password } });
      setDone(true);
    } catch (err) {
      if (err instanceof ApiError) {
        if (err.fields) setFieldErrors(err.fields);
        setError(err.message);
      } else {
        setError("La réinitialisation a échoué. Réessayez.");
      }
    } finally {
      setPending(false);
    }
  }

  if (done) {
    return (
      <AuthShell
        icon={<CheckCircle2 className="size-5" aria-hidden />}
        title="Mot de passe mis à jour"
        subtitle="Vos anciennes sessions ont été déconnectées. Vous pouvez maintenant vous connecter avec votre nouveau mot de passe."
      >
        <Link to="/connexion" className={buttonStyles("primary", "lg", "w-full")}>
          Se connecter
          <ArrowRight className="size-4" aria-hidden />
        </Link>
      </AuthShell>
    );
  }

  if (!token) {
    return (
      <AuthShell
        title="Lien incomplet"
        subtitle="Ce lien de réinitialisation est incomplet ou invalide. Demandez-en un nouveau."
      >
        <Link to="/mot-de-passe-oublie" className={buttonStyles("primary", "lg", "w-full")}>
          Demander un nouveau lien
        </Link>
      </AuthShell>
    );
  }

  return (
    <AuthShell
      title="Choisissez un nouveau mot de passe"
      subtitle="Pour protéger votre espace, toutes vos sessions ouvertes seront déconnectées après ce changement."
      footer={
        <Link to="/connexion" className="font-semibold text-forest-700 hover:text-forest-900">
          Retour à la connexion
        </Link>
      }
    >
      <form onSubmit={submit} noValidate className="space-y-4">
        <FormErrorAlert message={error} />
        <Field
          label="Nouveau mot de passe"
          htmlFor="reset-password"
          error={fieldErrors.password}
          hint={PASSWORD_HINT}
          required
        >
          <PasswordInput
            id="reset-password"
            autoComplete="new-password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
          />
        </Field>
        <Field label="Confirmation" htmlFor="reset-confirm" error={fieldErrors.confirm} required>
          <PasswordInput
            id="reset-confirm"
            autoComplete="new-password"
            value={confirm}
            onChange={(event) => setConfirm(event.target.value)}
          />
        </Field>
        <Button type="submit" size="lg" loading={pending} className="w-full">
          Enregistrer le nouveau mot de passe
        </Button>
      </form>
    </AuthShell>
  );
}

/* --------------------------------- Invitation ------------------------------- */

function InvitationForm({ token, invitation }: { token: string; invitation: InvitationPublicDTO }) {
  const { login } = useAuth();
  const navigate = useNavigate();
  const [name, setName] = useState(invitation.name);
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [accountExists, setAccountExists] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    const errors: Record<string, string> = {};
    if (name.trim().length < 2) errors.name = "Indiquez votre nom complet.";
    const issue = passwordIssue(password);
    if (issue) errors.password = issue;
    if (confirm !== password) errors.confirm = "Les deux mots de passe ne correspondent pas.";
    setFieldErrors(errors);
    if (Object.keys(errors).length > 0) return;
    setPending(true);
    setError(null);
    try {
      const session = await apiFetch<AuthSessionResponse>(`/invitations/${token}/accept`, {
        method: "POST",
        body: { name: name.trim(), password },
      });
      login(session);
      navigate("/app", { replace: true });
    } catch (err) {
      if (err instanceof ApiError) {
        if (err.code === "EMAIL_TAKEN") setAccountExists(true);
        if (err.fields) setFieldErrors(err.fields);
        setError(err.message);
      } else {
        setError("L’invitation n’a pas pu être acceptée. Réessayez.");
      }
    } finally {
      setPending(false);
    }
  }

  return (
    <AuthShell
      icon={<UserPlus className="size-5" aria-hidden />}
      title={`Rejoignez ${invitation.organizationName}`}
      subtitle={
        <>
          Bonjour <strong className="font-semibold text-ink">{invitation.name}</strong>, vous avez
          été invité·e à rejoindre l’espace de travail « {invitation.organizationName} ». Choisissez
          votre mot de passe pour créer votre accès.
        </>
      }
      footer={
        <span>
          Vous avez déjà un compte FlowDesk ?{" "}
          <Link to="/connexion" className="font-semibold text-forest-700 hover:text-forest-900">
            Se connecter
          </Link>
        </span>
      }
    >
      <form onSubmit={submit} noValidate className="space-y-4">
        <FormErrorAlert message={error} />
        {accountExists ? (
          <Alert tone="warning">
            Cette adresse possède déjà un compte. Un compte FlowDesk appartient à un seul espace de
            travail : connectez-vous ou demandez une invitation avec une autre adresse.
          </Alert>
        ) : null}
        <Field label="Adresse e-mail invitée" htmlFor="invite-email">
          <Input id="invite-email" type="email" value={invitation.email} disabled readOnly />
        </Field>
        <Field label="Votre nom" htmlFor="invite-name" error={fieldErrors.name} required>
          <Input
            id="invite-name"
            autoComplete="name"
            value={name}
            onChange={(event) => setName(event.target.value)}
            aria-invalid={Boolean(fieldErrors.name)}
          />
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field
            label="Mot de passe"
            htmlFor="invite-password"
            error={fieldErrors.password}
            hint={PASSWORD_HINT}
            required
          >
            <PasswordInput
              id="invite-password"
              autoComplete="new-password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
            />
          </Field>
          <Field label="Confirmation" htmlFor="invite-confirm" error={fieldErrors.confirm} required>
            <PasswordInput
              id="invite-confirm"
              autoComplete="new-password"
              value={confirm}
              onChange={(event) => setConfirm(event.target.value)}
            />
          </Field>
        </div>
        <Button type="submit" size="lg" loading={pending} className="w-full">
          Rejoindre l’espace
          <ArrowRight className="size-4" aria-hidden />
        </Button>
      </form>
    </AuthShell>
  );
}

export function InvitationPage() {
  const { token = "" } = useParams();
  const query = useQuery({
    queryKey: ["invitation", token],
    queryFn: () => apiFetch<InvitationPublicDTO>(`/invitations/${token}`),
    retry: false,
    enabled: Boolean(token),
  });

  if (query.isPending) {
    return (
      <AuthShell title="Invitation" subtitle="Nous vérifions votre invitation…">
        <div className="space-y-3 rounded-2xl border border-line bg-surface p-5 shadow-card">
          <Skeleton className="h-4 w-1/2" />
          <Skeleton className="h-11 w-full" />
          <Skeleton className="h-11 w-full" />
        </div>
      </AuthShell>
    );
  }

  if (query.isError || !query.data) {
    return (
      <AuthShell
        icon={<MailQuestion className="size-5" aria-hidden />}
        title="Invitation introuvable"
        subtitle="Ce lien d’invitation n’est pas valide. Demandez à votre administrateur de vous renvoyer une invitation."
        footer={
          <Link to="/" className="font-semibold text-forest-700 hover:text-forest-900">
            Retour à l’accueil
          </Link>
        }
      >
        <Alert tone="warning">Vérifiez que vous avez ouvert le lien complet reçu par e-mail.</Alert>
      </AuthShell>
    );
  }

  const invitation = query.data;
  if (invitation.accepted) {
    return (
      <AuthShell
        icon={<CheckCircle2 className="size-5" aria-hidden />}
        title="Cette invitation a déjà été acceptée"
        subtitle="Votre accès existe déjà. Connectez-vous pour retrouver votre espace de travail."
      >
        <Link to="/connexion" className={buttonStyles("primary", "lg", "w-full")}>
          Se connecter
        </Link>
      </AuthShell>
    );
  }
  if (invitation.revoked || invitation.expired) {
    return (
      <AuthShell
        icon={<MailQuestion className="size-5" aria-hidden />}
        title={invitation.revoked ? "Cette invitation a été annulée" : "Cette invitation a expiré"}
        subtitle="Demandez à l’administrateur de votre entreprise de vous envoyer une nouvelle invitation."
        footer={
          <Link to="/" className="font-semibold text-forest-700 hover:text-forest-900">
            Retour à l’accueil
          </Link>
        }
      >
        <Alert tone="warning">
          {invitation.revoked
            ? "L’invitation pour cette adresse n’est plus active."
            : "Les invitations restent valables sept jours."}
        </Alert>
      </AuthShell>
    );
  }

  return <InvitationForm key={token} token={token} invitation={invitation} />;
}
