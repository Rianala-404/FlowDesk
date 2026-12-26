import { useQuery } from "@tanstack/react-query";
import { ArrowUpRight, Inbox, RefreshCw } from "lucide-react";
import { Link } from "react-router-dom";
import { Logo } from "@/components/Logo";
import { Alert, Badge, Button, EmptyState, Skeleton, buttonStyles } from "@/components/ui";
import { apiFetch } from "@/lib/api";
import { useMeta } from "@/lib/queries";
import { timeAgo } from "@/lib/utils";

interface DevEmail {
  id: string;
  to: string;
  subject: string;
  html: string;
  text: string;
  status: string;
  createdAt: string;
}

function firstUrl(text: string): string | null {
  const match = /(https?:\/\/[^\s]+)/.exec(text);
  return match ? match[1]! : null;
}

export function DevMailPage() {
  const { data: meta, isPending: metaPending } = useMeta();
  const query = useQuery({
    queryKey: ["dev-mail"],
    queryFn: () => apiFetch<{ emails: DevEmail[] }>("/dev/mail"),
    enabled: meta?.devMail === true,
    refetchInterval: 4000,
  });

  return (
    <div className="min-h-dvh bg-paper">
      <header className="border-b border-line bg-cream/70">
        <div className="mx-auto flex max-w-4xl items-center justify-between gap-4 px-5 py-4">
          <Link to="/" aria-label="FlowDesk — Accueil">
            <Logo />
          </Link>
          <Badge tone="ochre">Boîte de test développement</Badge>
        </div>
      </header>
      <main className="mx-auto max-w-4xl px-5 py-8">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h1 className="font-display text-[30px] font-semibold text-ink">E-mails simulés</h1>
            <p className="mt-1 max-w-xl text-sm leading-relaxed text-muted">
              En développement, les e-mails (confirmation, invitation, réinitialisation, tâches à
              valider, décisions) sont capturés ici au lieu d’être envoyés. Cliquez sur « Ouvrir le
              lien » pour suivre un lien de confirmation ou d’invitation.
            </p>
          </div>
          <Button
            variant="secondary"
            size="sm"
            icon={RefreshCw}
            onClick={() => void query.refetch()}
            loading={query.isFetching && !query.isPending}
          >
            Actualiser
          </Button>
        </div>

        <div className="mt-6 space-y-4">
          {metaPending ? (
            <Skeleton className="h-28 w-full" />
          ) : !meta?.devMail ? (
            <Alert tone="info" title="Désactivé dans cet environnement">
              La boîte de test n’est disponible qu’en développement. En production, les e-mails
              partent via Brevo.{" "}
              <Link to="/" className="font-semibold underline underline-offset-2">
                Retour à l’accueil
              </Link>
            </Alert>
          ) : query.isPending ? (
            <>
              <Skeleton className="h-28 w-full" />
              <Skeleton className="h-28 w-full" />
            </>
          ) : (query.data?.emails.length ?? 0) === 0 ? (
            <EmptyState
              icon={Inbox}
              title="Aucun e-mail pour le moment"
              description="Créez un compte ou invitez un collaborateur pour voir apparaître les e-mails ici."
              action={
                <Link to="/inscription" className={buttonStyles("primary", "sm")}>
                  Créer un compte de test
                </Link>
              }
            />
          ) : (
            query.data!.emails.map((email) => {
              const url = firstUrl(email.text);
              return (
                <article
                  key={email.id}
                  className="rounded-2xl border border-line bg-surface p-5 shadow-card"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0">
                      <h2 className="text-[15px] font-bold leading-snug text-ink">
                        {email.subject}
                      </h2>
                      <p className="mt-0.5 text-[12.5px] text-muted">
                        À : <span className="font-semibold text-ink-soft">{email.to}</span> ·{" "}
                        {timeAgo(email.createdAt)}
                      </p>
                    </div>
                    <Badge tone={email.status === "failed" ? "red" : "green"}>{email.status}</Badge>
                  </div>
                  <pre className="mt-3 max-h-52 overflow-y-auto whitespace-pre-wrap break-words rounded-xl border border-line bg-cream/70 p-3.5 font-sans text-[13px] leading-relaxed text-ink-soft">
                    {email.text}
                  </pre>
                  {url ? (
                    <div className="mt-3">
                      <a
                        href={url}
                        target="_blank"
                        rel="noreferrer"
                        className={buttonStyles("primary", "sm")}
                      >
                        Ouvrir le lien
                        <ArrowUpRight className="size-3.5" aria-hidden />
                      </a>
                    </div>
                  ) : null}
                </article>
              );
            })
          )}
        </div>
      </main>
    </div>
  );
}
