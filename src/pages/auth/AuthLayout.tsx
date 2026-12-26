import { ArrowLeft, Check, Eye, EyeOff, FlaskConical } from "lucide-react";
import { useState, type InputHTMLAttributes, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { Logo, LogoMark } from "@/components/Logo";
import { Alert, inputClass } from "@/components/ui";
import { cn } from "@/lib/utils";
import { useMeta } from "@/lib/queries";

export function PasswordInput({ className, ...props }: InputHTMLAttributes<HTMLInputElement>) {
  const [visible, setVisible] = useState(false);
  return (
    <div className="relative">
      <input
        {...props}
        type={visible ? "text" : "password"}
        className={cn(inputClass, "pr-11", className)}
      />
      <button
        type="button"
        onClick={() => setVisible((value) => !value)}
        className="absolute right-1.5 top-1/2 flex size-8 -translate-y-1/2 items-center justify-center rounded-lg text-muted transition hover:bg-ink/5 hover:text-ink"
        aria-label={visible ? "Masquer le mot de passe" : "Afficher le mot de passe"}
        tabIndex={-1}
      >
        {visible ? (
          <EyeOff className="size-4" aria-hidden />
        ) : (
          <Eye className="size-4" aria-hidden />
        )}
      </button>
    </div>
  );
}

export function DevMailNotice({ className }: { className?: string }) {
  const { data: meta } = useMeta();
  if (!meta?.devMail) return null;
  return (
    <div
      className={cn(
        "flex flex-wrap items-center justify-between gap-2 rounded-xl border border-dashed border-line-strong bg-cream/70 px-3.5 py-2.5 text-[12.5px] text-muted",
        className,
      )}
    >
      <span className="inline-flex items-center gap-1.5">
        <FlaskConical className="size-3.5 text-ochre-600" aria-hidden />
        Développement : les e-mails sont simulés.
      </span>
      <a
        href="/dev/mail"
        target="_blank"
        rel="noreferrer"
        className="font-semibold text-forest-700 underline decoration-forest-300 underline-offset-2 hover:text-forest-900"
      >
        Ouvrir la boîte de test ↗
      </a>
    </div>
  );
}

const rightSteps = [
  { label: "Demande soumise", hint: "Hery · 10:00", done: true },
  { label: "Validation du responsable", hint: "Rado · 10:05", done: true },
  { label: "Validation de la direction", hint: "Aina · en attente", done: false },
];

export function AuthShell({
  title,
  subtitle,
  children,
  footer,
  icon,
}: {
  title: string;
  subtitle?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
  icon?: ReactNode;
}) {
  return (
    <div className="min-h-dvh bg-paper lg:grid lg:grid-cols-[1.05fr_0.95fr]">
      <div className="flex min-h-dvh flex-col px-5 py-6 sm:px-10">
        <div className="flex items-center justify-between">
          <Link to="/" aria-label="FlowDesk — Accueil">
            <Logo />
          </Link>
          <Link
            to="/"
            className="inline-flex items-center gap-1.5 text-[12.5px] font-semibold text-muted transition hover:text-ink"
          >
            <ArrowLeft className="size-3.5" aria-hidden />
            Retour au site
          </Link>
        </div>
        <div className="flex flex-1 items-center justify-center py-10">
          <div className="w-full max-w-[430px] animate-fade-up">
            {icon ? (
              <div className="mb-5 flex size-12 items-center justify-center rounded-2xl bg-forest-50 text-forest-700 ring-1 ring-inset ring-forest-100">
                {icon}
              </div>
            ) : null}
            <h1 className="font-display text-[34px] font-semibold leading-[1.1] tracking-[-0.02em] text-ink">
              {title}
            </h1>
            {subtitle ? (
              <p className="mt-2.5 text-[14.5px] leading-relaxed text-muted">{subtitle}</p>
            ) : null}
            <div className="mt-7">{children}</div>
            {footer ? (
              <div className="mt-7 border-t border-line pt-5 text-[13.5px] text-muted">
                {footer}
              </div>
            ) : null}
          </div>
        </div>
        <div className="text-center text-[11.5px] text-muted lg:text-left">
          © {new Date().getFullYear()} FlowDesk · Projet personnel de Rianala
        </div>
      </div>

      <aside className="relative hidden overflow-hidden bg-forest-900 p-12 text-cream lg:flex lg:flex-col lg:justify-between">
        <div className="bg-grain pointer-events-none absolute inset-0 opacity-20" aria-hidden />
        <div
          className="pointer-events-none absolute -right-24 top-10 size-80 rounded-full bg-forest-600/40 blur-3xl"
          aria-hidden
        />
        <div
          className="pointer-events-none absolute -bottom-24 -left-16 size-80 rounded-full bg-ochre-500/15 blur-3xl"
          aria-hidden
        />

        <div className="relative flex items-center gap-2.5">
          <LogoMark className="size-9 text-forest-500" />
          <span className="font-display text-[21px] font-semibold">FlowDesk</span>
        </div>

        <div className="relative max-w-[440px]">
          <div className="inline-flex items-center gap-2 rounded-full bg-cream/10 px-3 py-1 text-[11.5px] font-bold uppercase tracking-[0.14em] text-ochre-200">
            <Check className="size-3" aria-hidden />
            Gestion des processus internes
          </div>
          <p className="mt-5 font-display text-[36px] font-semibold leading-[1.12] tracking-[-0.02em]">
            Les demandes circulent.
            <br />
            <span className="italic text-ochre-200">Les décisions restent.</span>
          </p>
          <p className="mt-4 text-[14px] leading-relaxed text-forest-100/80">
            Formulaires, circuits de validation, conditions et validations parallèles : un seul
            outil pour transformer vos procédures en parcours fiables et traçables.
          </p>

          <div className="mt-8 rounded-2xl border border-cream/15 bg-forest-950/35 p-4 backdrop-blur-sm">
            <div className="flex items-center justify-between">
              <span className="font-mono text-[11px] font-semibold text-forest-200/75">
                ACH-2026-000042
              </span>
              <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-100/15 px-2 py-0.5 text-[10.5px] font-bold text-amber-100 ring-1 ring-inset ring-amber-200/30">
                <span className="size-1.5 rounded-full bg-amber-300" aria-hidden />
                En cours
              </span>
            </div>
            <div className="mt-1.5 text-[14px] font-bold">Ordinateur portable pour le studio</div>
            <div className="mt-4 space-y-3">
              {rightSteps.map((step) => (
                <div key={step.label} className="flex items-start gap-3">
                  <span
                    className={cn(
                      "mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full text-[10px]",
                      step.done
                        ? "bg-forest-500 text-cream"
                        : "bg-amber-200/20 text-amber-200 ring-1 ring-amber-200/40",
                    )}
                  >
                    {step.done ? (
                      <Check className="size-3" aria-hidden />
                    ) : (
                      <span className="size-1.5 rounded-full bg-amber-300" />
                    )}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span
                      className={cn(
                        "block text-[13px] font-semibold",
                        step.done ? "text-cream" : "text-amber-100",
                      )}
                    >
                      {step.label}
                    </span>
                    <span className="block text-[11.5px] text-forest-100/80">{step.hint}</span>
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>

        <div className="relative flex flex-wrap gap-x-5 gap-y-1 text-[12px] text-forest-100/80">
          <span>Espace fictif de démonstration</span>
          <span>·</span>
          <span>E-mails simulés en développement</span>
        </div>
      </aside>
    </div>
  );
}

export function FormErrorAlert({ message }: { message: string | null }) {
  if (!message) return null;
  return (
    <Alert tone="error" className="mb-5">
      {message}
    </Alert>
  );
}
