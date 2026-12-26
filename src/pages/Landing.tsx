import {
  ArrowDown,
  ArrowRight,
  ArrowUpRight,
  BadgeCheck,
  Bell,
  Check,
  CheckCircle2,
  Flag,
  GitBranch,
  History,
  Inbox,
  Layers,
  Lock,
  Play,
  ShieldCheck,
  Sparkles,
  Split,
  UserCheck,
  UserRound,
  Users,
  Workflow,
} from "lucide-react";
import { Link } from "react-router-dom";
import { Logo } from "@/components/Logo";
import { buttonStyles } from "@/components/ui";
import { cn } from "@/lib/utils";

const flowTones = {
  default: { frame: "border-line bg-surface", icon: "bg-forest-50 text-forest-700" },
  done: { frame: "border-forest-200 bg-forest-50/70", icon: "bg-forest-100 text-forest-800" },
  current: {
    frame: "border-amber-300 bg-amber-50/80 shadow-[0_0_0_4px_rgba(245,158,11,0.12)]",
    icon: "bg-amber-100 text-amber-700",
  },
  muted: { frame: "border-dashed border-line-strong bg-cream/60", icon: "bg-cream text-muted" },
};

function FlowCard({
  icon: Icon,
  eyebrow,
  title,
  subtitle,
  tone = "default",
  trailing,
}: {
  icon: typeof UserCheck;
  eyebrow: string;
  title: string;
  subtitle?: string;
  tone?: keyof typeof flowTones;
  trailing?: React.ReactNode;
}) {
  const styles = flowTones[tone];
  return (
    <div
      className={cn(
        "rounded-2xl border px-3.5 py-2.5 text-left shadow-[0_3px_10px_-6px_rgba(22,36,29,0.22)]",
        styles.frame,
      )}
    >
      <div className="flex items-center gap-2">
        <span
          className={cn("flex size-6 shrink-0 items-center justify-center rounded-lg", styles.icon)}
        >
          <Icon className="size-3.5" aria-hidden />
        </span>
        <span className="flex-1 text-[10px] font-bold uppercase tracking-[0.12em] text-muted">
          {eyebrow}
        </span>
        {trailing}
      </div>
      <div className="mt-1.5 text-[13px] font-bold leading-snug text-ink">{title}</div>
      {subtitle ? (
        <div className="mt-0.5 text-[11.5px] leading-snug text-muted">{subtitle}</div>
      ) : null}
    </div>
  );
}

function FlowConnector() {
  return <div className="mx-auto h-4 w-px bg-line-strong" aria-hidden />;
}

function FlowEndPill({ tone = "green" }: { tone?: "green" | "muted" }) {
  return (
    <div
      className={cn(
        "flex items-center justify-center gap-1.5 rounded-xl border px-3 py-2 text-[11.5px] font-semibold",
        tone === "green"
          ? "border-forest-200 bg-forest-50/80 text-forest-800"
          : "border-dashed border-line-strong bg-cream/50 text-muted",
      )}
    >
      <Flag className="size-3.5" aria-hidden />
      Demande approuvée
    </div>
  );
}

function HeroPreview() {
  return (
    <div className="relative mx-auto w-full max-w-[600px]">
      <div
        className="absolute -left-8 -top-8 size-44 rounded-full bg-ochre-200/45 blur-2xl"
        aria-hidden
      />
      <div
        className="absolute -bottom-10 -right-6 size-56 rounded-full bg-forest-200/60 blur-3xl"
        aria-hidden
      />

      <div className="relative overflow-hidden rounded-[26px] border border-line bg-surface shadow-lift">
        <div className="flex items-center gap-2 border-b border-line bg-cream/80 px-4 py-3">
          <span className="size-2.5 rounded-full bg-brick-200" aria-hidden />
          <span className="size-2.5 rounded-full bg-ochre-200" aria-hidden />
          <span className="size-2.5 rounded-full bg-forest-200" aria-hidden />
          <span className="ml-3 hidden truncate rounded-lg bg-surface px-3 py-1 text-[11.5px] font-medium text-muted ring-1 ring-line sm:block">
            Processus · Demande d’achat · Version 2
          </span>
        </div>

        <div className="bg-grain relative bg-cream/40 p-3.5 pb-24 sm:p-5 sm:pb-24">
          <div className="rounded-2xl border border-line bg-surface/80 p-3.5 shadow-[inset_0_1px_0_rgba(255,255,255,0.6)] sm:p-4">
            <FlowCard
              icon={Play}
              eyebrow="Départ"
              title="Soumission de la demande"
              subtitle="Formulaire · 6 champs"
              tone="done"
              trailing={<CheckCircle2 className="size-3.5 text-forest-600" aria-hidden />}
            />
            <FlowConnector />
            <FlowCard
              icon={UserCheck}
              eyebrow="Validation"
              title="Validation du responsable"
              subtitle="Rado Andrianina · approuvée à 10:05"
              tone="done"
              trailing={<CheckCircle2 className="size-3.5 text-forest-600" aria-hidden />}
            />
            <FlowConnector />
            <FlowCard
              icon={GitBranch}
              eyebrow="Condition"
              title="Montant supérieur à 500 000 Ar ?"
              subtitle="Réponse : 850 000 Ar"
              tone="current"
              trailing={
                <span className="rounded-full bg-forest-100 px-2 py-0.5 text-[10.5px] font-bold text-forest-800">
                  Oui
                </span>
              }
            />

            <div className="mt-1 grid grid-cols-2 gap-3">
              <div className="flex flex-col">
                <div className="flex items-center justify-center gap-1 py-1.5 text-[11px] font-bold uppercase tracking-[0.1em] text-forest-700">
                  <ArrowDown className="size-3" aria-hidden />
                  Oui
                </div>
                <FlowCard
                  icon={UserCheck}
                  eyebrow="Validation"
                  title="Validation de la direction"
                  subtitle="Aina Rakoto · en attente"
                  tone="current"
                  trailing={
                    <span className="flex items-center gap-1.5 rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-800">
                      <span
                        className="size-1.5 animate-pulse rounded-full bg-amber-500"
                        aria-hidden
                      />
                      En attente
                    </span>
                  }
                />
                <FlowConnector />
                <FlowEndPill tone="muted" />
              </div>
              <div className="flex flex-col">
                <div className="flex items-center justify-center gap-1 py-1.5 text-[11px] font-bold uppercase tracking-[0.1em] text-muted">
                  <ArrowDown className="size-3" aria-hidden />
                  Non
                </div>
                <div className="flex flex-1 flex-col justify-center rounded-2xl border border-dashed border-line-strong bg-cream/50 px-3.5 py-3 text-center">
                  <div className="text-[12px] font-semibold text-ink-soft">Parcours direct</div>
                  <div className="mt-0.5 text-[11.5px] leading-snug text-muted">
                    En dessous du seuil, aucune validation supplémentaire.
                  </div>
                </div>
                <FlowConnector />
                <FlowEndPill tone="green" />
              </div>
            </div>
          </div>
        </div>
      </div>

      <div className="pointer-events-none absolute -bottom-5 -left-3 w-[232px] rounded-2xl border border-line bg-surface p-3.5 shadow-pop sm:-left-8 sm:w-[262px]">
        <div className="flex items-center justify-between gap-2">
          <span className="font-mono text-[11px] font-semibold text-muted">ACH-2026-000042</span>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-50 px-2 py-0.5 text-[10.5px] font-bold text-amber-800 ring-1 ring-inset ring-amber-200">
            <span className="size-1.5 rounded-full bg-amber-500" aria-hidden />
            En cours
          </span>
        </div>
        <div className="mt-1.5 text-[13.5px] font-bold leading-snug text-ink">
          Ordinateur portable pour le studio
        </div>
        <div className="mt-2.5 flex items-center gap-2 text-[11.5px] text-muted">
          <span className="flex size-6 items-center justify-center rounded-full bg-forest-100 text-[9.5px] font-bold text-forest-800">
            HR
          </span>
          Hery Randria · 850 000 Ar
        </div>
      </div>

      <div className="pointer-events-none absolute -right-2 -top-7 hidden items-center gap-2.5 rounded-2xl border border-line bg-surface px-3.5 py-2.5 shadow-pop sm:flex">
        <span className="flex size-8 items-center justify-center rounded-xl bg-forest-50 text-forest-700">
          <BadgeCheck className="size-4" aria-hidden />
        </span>
        <div>
          <div className="text-[12px] font-bold leading-tight text-ink">Circuit publié</div>
          <div className="text-[11px] text-muted">Disponible pour l’équipe</div>
        </div>
      </div>
    </div>
  );
}

const steps = [
  {
    number: "01",
    title: "Composez le formulaire",
    text: "Texte, montant, date, liste, pièce jointe… Chaque champ se règle sans code : obligatoire ou non, valeurs par défaut, bornes de validation.",
    icon: Layers,
  },
  {
    number: "02",
    title: "Dessinez le circuit",
    text: "Enchaînez les validations, ajoutez une condition sur une réponse, lancez deux validations en parallèle. Un contrôle signale les incohérences avant publication.",
    icon: Workflow,
  },
  {
    number: "03",
    title: "Suivez chaque demande",
    text: "Le demandeur voit où en est sa demande, l’approbateur sait quoi traiter, l’administrateur mesure les délais. Chaque décision est datée et signée.",
    icon: BadgeCheck,
  },
];

const secondaryFeatures = [
  {
    icon: GitBranch,
    title: "Conditions métier",
    text: "« Montant supérieur à 500 000 Ar », « priorité urgente », « catégorie Informatique » : le parcours s’adapte aux réponses.",
  },
  {
    icon: Split,
    title: "Validations parallèles",
    text: "Comptabilité et direction valident en même temps ; le regroupement attend toutes les décisions avant de poursuivre.",
  },
  {
    icon: History,
    title: "Historique complet",
    text: "Qui a validé, refusé, commenté et quand. Les demandes restent attachées à la version du processus en vigueur.",
  },
  {
    icon: Bell,
    title: "Notifications utiles",
    text: "Alertes dans l’application et e-mails pour les tâches à traiter et les décisions finales, sans bruit inutile.",
  },
];

const roles = [
  {
    icon: ShieldCheck,
    title: "Administrateur",
    subtitle: "Donne le cadre",
    items: [
      "Invite les collaborateurs et définit les rôles",
      "Construit les formulaires et les circuits",
      "Publie de nouvelles versions sans casser les demandes en cours",
      "Suit l’activité : volumes, taux d’approbation, délais moyens",
    ],
  },
  {
    icon: UserRound,
    title: "Employé",
    subtitle: "Sait quoi faire",
    items: [
      "Choisit le processus adapté à sa demande",
      "Enregistre un brouillon et joint ses justificatifs",
      "Suit l’étape en cours et les commentaires",
      "Retrouve ses décisions passées",
    ],
  },
  {
    icon: BadgeCheck,
    title: "Approbateur",
    subtitle: "Décide vite",
    items: [
      "Une file claire des demandes à traiter",
      "Les réponses et pièces jointes au même endroit",
      "Approbation ou refus motivé en un clic",
      "Historique de ses propres décisions",
    ],
  },
];

function SectionTag({ children }: { children: React.ReactNode }) {
  return (
    <span className="inline-flex items-center gap-2 text-[12px] font-bold uppercase tracking-[0.16em] text-forest-600">
      <span className="h-px w-6 bg-forest-300" aria-hidden />
      {children}
    </span>
  );
}

export function LandingPage() {
  return (
    <div className="min-h-dvh overflow-x-hidden bg-paper">
      <header className="sticky top-0 z-40 border-b border-line/70 bg-paper/85 backdrop-blur-md">
        <div className="mx-auto flex h-[72px] max-w-6xl items-center justify-between gap-4 px-5 sm:px-8">
          <Link to="/" aria-label="FlowDesk — Accueil">
            <Logo />
          </Link>
          <nav
            className="hidden items-center gap-8 text-[13.5px] font-semibold text-ink-soft md:flex"
            aria-label="Navigation du site"
          >
            <a href="#probleme" className="transition hover:text-forest-800">
              Le problème
            </a>
            <a href="#fonctionnement" className="transition hover:text-forest-800">
              Comment ça marche
            </a>
            <a href="#fonctionnalites" className="transition hover:text-forest-800">
              Fonctionnalités
            </a>
            <a href="#roles" className="transition hover:text-forest-800">
              Rôles
            </a>
          </nav>
          <div className="flex items-center gap-2">
            <Link to="/connexion" className={buttonStyles("ghost", "sm", "hidden sm:inline-flex")}>
              Se connecter
            </Link>
            <Link to="/demo" className={buttonStyles("primary", "sm")}>
              <Play className="size-3.5" aria-hidden />
              Essayer la démo
            </Link>
          </div>
        </div>
      </header>

      <main>
        {/* Héros */}
        <section className="relative">
          <div
            className="bg-grain pointer-events-none absolute inset-0 opacity-50 [mask-image:linear-gradient(to_bottom,black,transparent_70%)]"
            aria-hidden
          />
          <div className="relative mx-auto grid max-w-6xl items-center gap-14 px-5 pb-24 pt-14 sm:px-8 lg:grid-cols-[1.02fr_0.98fr] lg:gap-10 lg:pb-28 lg:pt-20">
            <div className="animate-fade-up">
              <div className="inline-flex items-center gap-2 rounded-full border border-forest-200 bg-forest-50/80 px-3 py-1.5 text-[12.5px] font-semibold text-forest-800">
                <Sparkles className="size-3.5" aria-hidden />
                Gestion des processus internes pour les PME
              </div>
              <h1 className="mt-6 font-display text-[42px] font-semibold leading-[1.04] tracking-[-0.025em] text-ink sm:text-[56px] lg:text-[62px]">
                Vos procédures ont enfin un{" "}
                <span className="relative whitespace-nowrap italic text-forest-700">
                  circuit clair
                  <svg
                    viewBox="0 0 240 12"
                    className="absolute -bottom-1 left-0 h-2.5 w-full text-ochre-300"
                    preserveAspectRatio="none"
                    aria-hidden
                  >
                    <path
                      d="M2 8C50 2 120 2 238 6"
                      stroke="currentColor"
                      strokeWidth="4"
                      strokeLinecap="round"
                      fill="none"
                    />
                  </svg>
                </span>
                .
              </h1>
              <p className="mt-6 max-w-xl text-[16.5px] leading-relaxed text-ink-soft">
                FlowDesk transforme vos demandes d’achat, congés, notes de frais ou interventions
                techniques en parcours de validation clairs. Vous composez le formulaire et le
                circuit&nbsp;; chaque demande suit ensuite le bon chemin, avec ses preuves.
              </p>
              <div className="mt-8 flex flex-col gap-3 sm:flex-row sm:items-center">
                <Link to="/demo" className={buttonStyles("primary", "lg", "gap-2.5")}>
                  Tester la démonstration
                  <ArrowRight className="size-4" aria-hidden />
                </Link>
                <Link to="/inscription" className={buttonStyles("secondary", "lg")}>
                  Créer mon espace
                </Link>
              </div>
              <p className="mt-4 text-[13px] font-semibold text-muted sm:hidden">
                Déjà un compte ?{" "}
                <Link
                  to="/connexion"
                  className="text-forest-700 underline decoration-forest-300 underline-offset-2 hover:text-forest-900"
                >
                  Se connecter
                </Link>
              </p>
              <ul className="mt-6 flex flex-wrap gap-x-5 gap-y-2 text-[12.5px] font-medium text-muted">
                <li className="inline-flex items-center gap-1.5">
                  <Check className="size-3.5 text-forest-600" aria-hidden />
                  Démo sans inscription
                </li>
                <li className="inline-flex items-center gap-1.5">
                  <Check className="size-3.5 text-forest-600" aria-hidden />
                  Entreprise fictive et données d’exemple
                </li>
                <li className="inline-flex items-center gap-1.5">
                  <Check className="size-3.5 text-forest-600" aria-hidden />
                  Compte gratuit, sans carte bancaire
                </li>
              </ul>
            </div>
            <div className="animate-fade-up [animation-delay:120ms]">
              <HeroPreview />
            </div>
          </div>
        </section>

        {/* Problème */}
        <section id="probleme" className="scroll-mt-24 border-y border-line bg-cream/60">
          <div className="mx-auto grid max-w-6xl gap-12 px-5 py-20 sm:px-8 lg:grid-cols-[0.9fr_1.1fr] lg:py-24">
            <div>
              <SectionTag>Le constat</SectionTag>
              <h2 className="mt-4 font-display text-[32px] font-semibold leading-tight tracking-[-0.02em] text-ink sm:text-[40px]">
                Une demande oubliée ne fait pas de bruit.
                <br />
                <span className="text-muted">Elle coûte simplement plus cher.</span>
              </h2>
              <p className="mt-5 max-w-md text-[15.5px] leading-relaxed text-ink-soft">
                Dans beaucoup de PME, les demandes internes vivent dans un fichier Excel partagé,
                une conversation WhatsApp et quelques e-mails. Personne ne sait vraiment où en est
                une demande, ni qui doit la valider.
              </p>
              <p className="mt-4 max-w-md text-[15.5px] leading-relaxed text-ink-soft">
                Modifier une procédure demande ensuite un développeur, ou l’on renonce. FlowDesk
                remet le processus au centre, dans un espace que l’entreprise contrôle.
              </p>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              {[
                {
                  tag: "Excel",
                  text: "« Qui a mis à jour la demande ? »",
                  note: "Deux versions du même fichier circulent.",
                },
                {
                  tag: "WhatsApp",
                  text: "« Tu peux valider mon achat ? »",
                  note: "La validation se perd dans le fil de discussion.",
                },
                {
                  tag: "E-mail",
                  text: "« Je relance pour le devis… »",
                  note: "Les pièces jointes s’éparpillent dans les boîtes.",
                },
                {
                  tag: "Papier",
                  text: "« Sans signature, on ne peut pas payer. »",
                  note: "Les circuits importants restent bloqués dans un tiroir.",
                },
              ].map((item, index) => (
                <div
                  key={item.tag}
                  className={
                    "rounded-2xl border border-line bg-surface p-5 shadow-card " +
                    (index % 2 === 1 ? "sm:translate-y-5" : "")
                  }
                >
                  <span className="inline-flex rounded-md bg-stone-100 px-2 py-0.5 text-[11px] font-bold uppercase tracking-[0.12em] text-stone-600">
                    {item.tag}
                  </span>
                  <p className="mt-3 font-display text-[19px] font-medium leading-snug text-ink">
                    {item.text}
                  </p>
                  <p className="mt-2 text-[13px] leading-relaxed text-muted">{item.note}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Comment ça marche */}
        <section id="fonctionnement" className="scroll-mt-24">
          <div className="mx-auto max-w-6xl px-5 py-20 sm:px-8 lg:py-24">
            <div className="max-w-2xl">
              <SectionTag>Comment ça marche</SectionTag>
              <h2 className="mt-4 font-display text-[32px] font-semibold leading-tight tracking-[-0.02em] text-ink sm:text-[40px]">
                Trois gestes, et la procédure vit dans l’outil.
              </h2>
              <p className="mt-4 text-[15.5px] leading-relaxed text-ink-soft">
                Pas de workflow à programmer, pas d’application séparée par service. Le même moteur
                fait tourner vos quatre processus d’exemple comme ceux que vous inventez.
              </p>
            </div>
            <div className="mt-12 grid gap-5 md:grid-cols-3">
              {steps.map((step) => {
                const Icon = step.icon;
                return (
                  <div
                    key={step.number}
                    className="relative rounded-2xl border border-line bg-surface p-6 shadow-card"
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-display text-[34px] font-semibold leading-none text-forest-500">
                        {step.number}
                      </span>
                      <span className="flex size-10 items-center justify-center rounded-xl bg-forest-50 text-forest-700">
                        <Icon className="size-5" aria-hidden />
                      </span>
                    </div>
                    <h3 className="mt-6 font-display text-[22px] font-semibold text-ink">
                      {step.title}
                    </h3>
                    <p className="mt-2 text-[14px] leading-relaxed text-ink-soft">{step.text}</p>
                  </div>
                );
              })}
            </div>
          </div>
        </section>

        {/* Fonctionnalités */}
        <section id="fonctionnalites" className="scroll-mt-24 border-y border-line bg-cream/60">
          <div className="mx-auto max-w-6xl px-5 py-20 sm:px-8 lg:py-24">
            <div className="flex flex-col gap-6 md:flex-row md:items-end md:justify-between">
              <div className="max-w-2xl">
                <SectionTag>Dans l’outil</SectionTag>
                <h2 className="mt-4 font-display text-[32px] font-semibold leading-tight tracking-[-0.02em] text-ink sm:text-[40px]">
                  Un vrai atelier de processus, pas un formulaire de plus.
                </h2>
              </div>
              <p className="max-w-sm text-[14px] leading-relaxed text-muted">
                Chaque bloc ci-dessous est utilisable dans la démonstration, avec les mêmes règles
                de validation et le même historique.
              </p>
            </div>

            <div className="mt-10 grid gap-5 lg:grid-cols-5">
              <div className="rounded-2xl border border-line bg-surface p-6 shadow-card lg:col-span-3">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h3 className="font-display text-[23px] font-semibold text-ink">
                      Des formulaires qui s’adaptent
                    </h3>
                    <p className="mt-1.5 max-w-lg text-[14px] leading-relaxed text-ink-soft">
                      Huit types de champs, des règles de validation par champ et un aperçu avant
                      publication. Le formulaire publié est immédiatement utilisable par l’équipe.
                    </p>
                  </div>
                  <span className="flex size-10 items-center justify-center rounded-xl bg-forest-50 text-forest-700">
                    <Layers className="size-5" aria-hidden />
                  </span>
                </div>
                <div className="mt-6 rounded-xl border border-line bg-cream/60 p-4">
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div>
                      <div className="text-[12px] font-bold text-ink">
                        Intitulé de l’achat <span className="text-brick-500">*</span>
                      </div>
                      <div className="mt-1.5 flex h-9 items-center rounded-lg border border-line-strong bg-surface px-3 text-[12.5px] text-ink">
                        Ordinateur portable pour le studio
                      </div>
                    </div>
                    <div>
                      <div className="text-[12px] font-bold text-ink">
                        Montant estimé <span className="text-brick-500">*</span>
                      </div>
                      <div className="mt-1.5 flex h-9 items-center justify-between rounded-lg border border-line-strong bg-surface px-3 text-[12.5px] text-ink">
                        <span>850 000</span>
                        <span className="font-semibold text-muted">Ar</span>
                      </div>
                    </div>
                    <div>
                      <div className="text-[12px] font-bold text-ink">
                        Catégorie <span className="text-brick-500">*</span>
                      </div>
                      <div className="mt-1.5 flex h-9 items-center justify-between rounded-lg border border-line-strong bg-surface px-3 text-[12.5px] text-ink">
                        <span>Informatique</span>
                        <span className="text-muted">▾</span>
                      </div>
                    </div>
                    <div>
                      <div className="text-[12px] font-bold text-ink">Devis</div>
                      <div className="mt-1.5 flex h-9 items-center gap-2 rounded-lg border border-dashed border-line-strong bg-paper px-3 text-[12px] text-muted">
                        <Inbox className="size-3.5" aria-hidden />
                        PDF, image ou document
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              <div className="rounded-2xl border border-line bg-forest-800 p-6 text-cream shadow-lift lg:col-span-2">
                <span className="flex size-10 items-center justify-center rounded-xl bg-cream/10 text-ochre-200">
                  <Split className="size-5" aria-hidden />
                </span>
                <h3 className="mt-5 font-display text-[23px] font-semibold">
                  Validations parallèles
                </h3>
                <p className="mt-2 text-[14px] leading-relaxed text-forest-100/85">
                  Au-delà de 500 000 Ar, la comptabilité et la direction valident la note de frais
                  en même temps. Le regroupement n’ouvre la suite que lorsque tout le monde a
                  répondu.
                </p>
                <div className="mt-6 space-y-2">
                  <div className="flex items-center justify-between rounded-xl bg-cream/10 px-3 py-2 text-[12.5px]">
                    <span className="inline-flex items-center gap-2 font-semibold">
                      <span className="size-1.5 rounded-full bg-forest-300" aria-hidden />
                      Comptabilité · Fanja
                    </span>
                    <span className="text-forest-100">validé</span>
                  </div>
                  <div className="flex items-center justify-between rounded-xl bg-amber-100/15 px-3 py-2 text-[12.5px] ring-1 ring-inset ring-amber-200/40">
                    <span className="inline-flex items-center gap-2 font-semibold">
                      <span className="size-1.5 rounded-full bg-amber-300" aria-hidden />
                      Direction · Aina
                    </span>
                    <span className="text-amber-100">en attente</span>
                  </div>
                  <div className="flex items-center justify-between rounded-xl bg-cream/5 px-3 py-2 text-[12.5px] text-forest-50/90">
                    <span className="inline-flex items-center gap-2 font-semibold">
                      <span className="size-1.5 rounded-full bg-forest-200/50" aria-hidden />
                      Regroupement
                    </span>
                    <span>en attente</span>
                  </div>
                </div>
              </div>

              {secondaryFeatures.map((feature) => {
                const Icon = feature.icon;
                return (
                  <div
                    key={feature.title}
                    className="rounded-2xl border border-line bg-surface p-5 shadow-card lg:col-span-1"
                  >
                    <span className="flex size-9 items-center justify-center rounded-xl bg-ochre-50 text-ochre-600">
                      <Icon className="size-4.5" aria-hidden />
                    </span>
                    <h3 className="mt-4 font-display text-[19px] font-semibold leading-snug text-ink">
                      {feature.title}
                    </h3>
                    <p className="mt-1.5 text-[13.5px] leading-relaxed text-ink-soft">
                      {feature.text}
                    </p>
                  </div>
                );
              })}

              <div className="rounded-2xl border border-line bg-surface p-5 shadow-card lg:col-span-1">
                <span className="flex size-9 items-center justify-center rounded-xl bg-ochre-50 text-ochre-600">
                  <Layers className="size-4.5" aria-hidden />
                </span>
                <h3 className="mt-4 font-display text-[19px] font-semibold leading-snug text-ink">
                  Versions qui protègent l’existant
                </h3>
                <p className="mt-1.5 text-[13.5px] leading-relaxed text-ink-soft">
                  Passage du seuil de 500 000 à 1 000 000 Ar ? Publiez une nouvelle version : les
                  demandes déjà soumises terminent leur parcours avec les règles d’origine.
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* Rôles */}
        <section id="roles" className="scroll-mt-24">
          <div className="mx-auto max-w-6xl px-5 py-20 sm:px-8 lg:py-24">
            <div className="max-w-2xl">
              <SectionTag>Chacun à sa place</SectionTag>
              <h2 className="mt-4 font-display text-[32px] font-semibold leading-tight tracking-[-0.02em] text-ink sm:text-[40px]">
                Une interface qui montre à chacun ce qu’il doit faire.
              </h2>
              <p className="mt-4 text-[15.5px] leading-relaxed text-ink-soft">
                Le même collaborateur peut demander un congé et valider un achat. Le tableau de bord
                et les files de travail s’adaptent à ses responsabilités, pas à un rôle figé.
              </p>
            </div>
            <div className="mt-10 grid gap-5 md:grid-cols-3">
              {roles.map((role) => {
                const Icon = role.icon;
                return (
                  <div
                    key={role.title}
                    className="flex flex-col rounded-2xl border border-line bg-surface p-6 shadow-card"
                  >
                    <div className="flex items-center gap-3">
                      <span className="flex size-11 items-center justify-center rounded-xl bg-forest-700 text-cream">
                        <Icon className="size-5" aria-hidden />
                      </span>
                      <div>
                        <h3 className="font-display text-[21px] font-semibold leading-tight text-ink">
                          {role.title}
                        </h3>
                        <p className="text-[12.5px] font-semibold text-forest-600">
                          {role.subtitle}
                        </p>
                      </div>
                    </div>
                    <ul className="mt-5 space-y-2.5 text-[13.5px] leading-relaxed text-ink-soft">
                      {role.items.map((item) => (
                        <li key={item} className="flex items-start gap-2.5">
                          <Check className="mt-0.5 size-3.5 shrink-0 text-forest-600" aria-hidden />
                          {item}
                        </li>
                      ))}
                    </ul>
                  </div>
                );
              })}
            </div>
            <div className="mt-8 flex flex-wrap items-center gap-x-6 gap-y-2 text-[12.5px] font-medium text-muted">
              <span className="inline-flex items-center gap-1.5">
                <Lock className="size-3.5 text-forest-600" aria-hidden />
                Chaque entreprise travaille dans un espace isolé
              </span>
              <span className="inline-flex items-center gap-1.5">
                <Users className="size-3.5 text-forest-600" aria-hidden />
                Un compte par collaborateur, invité par e-mail
              </span>
              <span className="inline-flex items-center gap-1.5">
                <History className="size-3.5 text-forest-600" aria-hidden />
                Les brouillons restent privés jusqu’à la soumission
              </span>
            </div>
          </div>
        </section>

        {/* CTA démo */}
        <section className="px-5 pb-20 sm:px-8 lg:pb-24">
          <div className="relative mx-auto max-w-6xl overflow-hidden rounded-[32px] bg-forest-900 px-6 py-14 text-cream shadow-lift sm:px-12 lg:px-16 lg:py-16">
            <div className="bg-grain pointer-events-none absolute inset-0 opacity-20" aria-hidden />
            <div
              className="pointer-events-none absolute -right-20 -top-24 size-80 rounded-full bg-forest-600/40 blur-3xl"
              aria-hidden
            />
            <div className="relative grid gap-10 lg:grid-cols-[1.1fr_0.9fr] lg:items-center">
              <div>
                <span className="inline-flex items-center gap-2 rounded-full bg-cream/10 px-3 py-1 text-[12px] font-bold uppercase tracking-[0.14em] text-ochre-200">
                  <Play className="size-3" aria-hidden />
                  Démonstration ouverte
                </span>
                <h2 className="mt-5 font-display text-[32px] font-semibold leading-[1.08] tracking-[-0.02em] sm:text-[42px]">
                  Essayez avec Miaraka Distribution,
                  <br />
                  <span className="italic text-ochre-200">sans créer de compte.</span>
                </h2>
                <p className="mt-4 max-w-xl text-[15px] leading-relaxed text-forest-100/85">
                  Une PME fictive, quatre collaborateurs, quatre processus prêts à l’emploi et des
                  demandes à tous les stades. Basculez d’un rôle à l’autre, soumettez une demande,
                  validez-la et regardez le tableau de bord se mettre à jour.
                </p>
                <div className="mt-7 flex flex-col gap-3 sm:flex-row">
                  <Link
                    to="/demo"
                    className={buttonStyles(
                      "primary",
                      "lg",
                      "!bg-cream !text-forest-900 hover:!bg-white",
                    )}
                  >
                    Ouvrir la démonstration
                    <ArrowRight className="size-4" aria-hidden />
                  </Link>
                  <Link
                    to="/inscription"
                    className={buttonStyles(
                      "secondary",
                      "lg",
                      "!border-cream/25 !bg-transparent !text-cream hover:!bg-cream/10",
                    )}
                  >
                    Créer mon espace
                  </Link>
                </div>
              </div>
              <div className="rounded-2xl border border-cream/15 bg-forest-950/35 p-5 backdrop-blur-sm">
                <div className="text-[11.5px] font-bold uppercase tracking-[0.14em] text-forest-200/70">
                  Parcours conseillé
                </div>
                <ol className="mt-4 space-y-4">
                  {[
                    {
                      n: "1",
                      text: "Ouvrez « Demande d’achat » et parcourez son circuit et ses conditions.",
                    },
                    {
                      n: "2",
                      text: "Incarnez Hery, l’employé, et soumettez une demande à plus de 500 000 Ar.",
                    },
                    { n: "3", text: "Incarnez Rado puis Aina pour valider les étapes." },
                    {
                      n: "4",
                      text: "Revenez sur Aina : la demande, l’historique et les statistiques sont à jour.",
                    },
                  ].map((item) => (
                    <li
                      key={item.n}
                      className="flex items-start gap-3 text-[13.5px] leading-relaxed text-forest-50/90"
                    >
                      <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-ochre-200/20 font-display text-[13px] font-bold text-ochre-200">
                        {item.n}
                      </span>
                      {item.text}
                    </li>
                  ))}
                </ol>
              </div>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-line bg-cream/60">
        <div className="mx-auto flex max-w-6xl flex-col gap-6 px-5 py-10 sm:px-8 md:flex-row md:items-center md:justify-between">
          <div>
            <Logo />
            <p className="mt-2 max-w-sm text-[13px] leading-relaxed text-muted">
              Projet personnel conçu et développé par Rianala. Les données de démonstration sont
              fictives et réinitialisées régulièrement.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-[13px] font-semibold text-ink-soft">
            <Link to="/demo" className="hover:text-forest-800">
              Démonstration
            </Link>
            <Link to="/connexion" className="hover:text-forest-800">
              Connexion
            </Link>
            <Link to="/inscription" className="hover:text-forest-800">
              Créer mon espace
            </Link>
            <a
              href="https://rianala-portfolio.pages.dev"
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 hover:text-forest-800"
            >
              Portfolio
              <ArrowUpRight className="size-3.5" aria-hidden />
            </a>
          </div>
        </div>
        <div className="mx-auto max-w-6xl border-t border-line/70 px-5 py-4 text-[12px] text-muted sm:px-8">
          © {new Date().getFullYear()} FlowDesk
        </div>
      </footer>
    </div>
  );
}
