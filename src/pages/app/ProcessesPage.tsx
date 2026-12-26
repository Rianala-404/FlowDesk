import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Archive,
  ArrowRight,
  FilePlus2,
  MoreHorizontal,
  Plus,
  RotateCcw,
  Workflow,
} from "lucide-react";
import { useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import type { ProcessListItemDTO } from "@shared/api";
import {
  Alert,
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
  PageTitle,
  Skeleton,
  Textarea,
} from "@/components/ui";
import { ApiError, apiFetch } from "@/lib/api";
import { useAuth, useAppBase } from "@/lib/auth";
import { toastApiError } from "@/lib/errors";
import { cn, timeAgo } from "@/lib/utils";
import { toast } from "sonner";

function derivePrefix(name: string): string {
  const letters = name
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toUpperCase()
    .replace(/[^A-Z]/g, "");
  const base = letters.slice(0, 4) || "PR";
  return base.padEnd(2, "X");
}

function CreateProcessDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const navigate = useNavigate();
  const base = useAppBase();
  const queryClient = useQueryClient();
  const { me } = useAuth();
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [prefix, setPrefix] = useState("");
  const [prefixTouched, setPrefixTouched] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  function reset() {
    setName("");
    setDescription("");
    setPrefix("");
    setPrefixTouched(false);
    setErrors({});
    setFormError(null);
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    const nextErrors: Record<string, string> = {};
    if (name.trim().length < 2) nextErrors.name = "Le nom doit contenir au moins 2 caractères.";
    const normalizedPrefix = (prefixTouched ? prefix : derivePrefix(name))
      .toUpperCase()
      .replace(/[^A-Z]/g, "");
    if (!/^[A-Z]{2,6}$/.test(normalizedPrefix)) nextErrors.prefix = "2 à 6 lettres majuscules.";
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) return;
    setPending(true);
    setFormError(null);
    try {
      const created = await apiFetch<{ id: string }>("/processes", {
        method: "POST",
        body: { name: name.trim(), description: description.trim(), prefix: normalizedPrefix },
      });
      await queryClient.invalidateQueries({ queryKey: ["processes", me?.membership.id] });
      toast.success("Processus créé", {
        description: "Composez son formulaire puis son circuit de validation.",
      });
      reset();
      onOpenChange(false);
      navigate(`${base}/processus/${created.id}`);
    } catch (error) {
      if (error instanceof ApiError) {
        if (error.fields) setErrors(error.fields);
        setFormError(error.message);
      } else {
        setFormError("Le processus n’a pas pu être créé.");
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
        if (!next) reset();
        onOpenChange(next);
      }}
    >
      <DialogContent
        title="Nouveau processus"
        description="Donnez-lui un nom clair et un préfixe de référence. Vous composerez ensuite le formulaire et le circuit de validation."
        size="md"
        footer={
          <>
            <Button variant="secondary" onClick={() => onOpenChange(false)} disabled={pending}>
              Annuler
            </Button>
            <Button type="submit" form="create-process-form" loading={pending}>
              Créer le processus
            </Button>
          </>
        }
      >
        <form id="create-process-form" onSubmit={submit} noValidate className="space-y-4">
          {formError ? <Alert tone="error">{formError}</Alert> : null}
          <Field label="Nom du processus" htmlFor="process-name" error={errors.name} required>
            <Input
              id="process-name"
              value={name}
              placeholder="Ex. Demande d’achat"
              maxLength={120}
              onChange={(event) => {
                setName(event.target.value);
                if (!prefixTouched) setPrefix(derivePrefix(event.target.value));
                setErrors((previous) => ({ ...previous, name: "" }));
              }}
              aria-invalid={Boolean(errors.name)}
            />
          </Field>
          <Field
            label="Description"
            htmlFor="process-description"
            hint="Affichée aux collaborateurs au moment de choisir un processus."
          >
            <Textarea
              id="process-description"
              value={description}
              placeholder="À quoi sert ce processus, qui doit valider et dans quels cas ?"
              maxLength={600}
              rows={3}
              onChange={(event) => setDescription(event.target.value)}
            />
          </Field>
          <Field
            label="Préfixe des références"
            htmlFor="process-prefix"
            error={errors.prefix}
            hint={`Utilisé pour numéroter les demandes : ${
              (prefixTouched ? prefix : derivePrefix(name) || "ACH")
                .toUpperCase()
                .replace(/[^A-Z]/g, "")
                .slice(0, 6) || "ACH"
            }-${new Date().getFullYear()}-000042.`}
            required
          >
            <Input
              id="process-prefix"
              value={prefixTouched ? prefix : derivePrefix(name)}
              placeholder="ACH"
              maxLength={6}
              className="w-36 font-mono uppercase tracking-wider"
              onChange={(event) => {
                setPrefixTouched(true);
                setPrefix(
                  event.target.value
                    .toUpperCase()
                    .replace(/[^A-Z]/g, "")
                    .slice(0, 6),
                );
                setErrors((previous) => ({ ...previous, prefix: "" }));
              }}
              onFocus={() => setPrefixTouched(true)}
              aria-invalid={Boolean(errors.prefix)}
            />
          </Field>
          <p className="text-[12.5px] leading-relaxed text-muted">
            Le processus est créé en brouillon avec un circuit de départ simple. Rien n’est visible
            par l’équipe tant que vous ne l’avez pas publié.
          </p>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function ProcessCard({
  process,
  base,
  canManage,
  onArchive,
  onRestore,
}: {
  process: ProcessListItemDTO;
  base: string;
  canManage: boolean;
  onArchive: (process: ProcessListItemDTO) => void;
  onRestore: (process: ProcessListItemDTO) => void;
}) {
  const archived = Boolean(process.archivedAt);
  return (
    <Card
      className={cn(
        "flex flex-col p-5 transition hover:border-forest-200 hover:shadow-lift",
        archived && "bg-cream/60",
      )}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <Badge tone="outline" className="font-mono tracking-wider">
            {process.prefix}
          </Badge>
          {archived ? (
            <Badge tone="neutral">Archivé</Badge>
          ) : process.publishedVersionNumber ? (
            <Badge tone="green" dot>
              v{process.publishedVersionNumber} publiée
            </Badge>
          ) : (
            <Badge tone="neutral">Jamais publié</Badge>
          )}
          {process.hasDraft ? (
            <Badge tone="ochre" dot>
              Brouillon v{process.draftVersionNumber}
            </Badge>
          ) : null}
        </div>
        {canManage ? (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button
                type="button"
                className="flex size-8 shrink-0 items-center justify-center rounded-lg text-muted transition hover:bg-ink/5 hover:text-ink"
                aria-label={`Actions pour ${process.name}`}
              >
                <MoreHorizontal className="size-4" aria-hidden />
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent>
              {archived ? (
                <DropdownMenuItem icon={RotateCcw} onSelect={() => onRestore(process)}>
                  Restaurer le processus
                </DropdownMenuItem>
              ) : (
                <DropdownMenuItem icon={Archive} danger onSelect={() => onArchive(process)}>
                  Archiver le processus
                </DropdownMenuItem>
              )}
            </DropdownMenuContent>
          </DropdownMenu>
        ) : null}
      </div>

      <Link to={`${base}/processus/${process.id}`} className="group mt-4 block">
        <h2 className="font-display text-[22px] font-semibold leading-snug text-ink group-hover:text-forest-900">
          {process.name}
        </h2>
      </Link>
      <p className="mt-1.5 line-clamp-3 flex-1 text-[13.5px] leading-relaxed text-muted">
        {process.description || "Aucune description pour le moment."}
      </p>

      <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-line/80 pt-4">
        <div className="text-[12px] text-muted">
          <span className="font-semibold text-ink-soft">
            {process.requestCount} demande{process.requestCount > 1 ? "s" : ""}
          </span>
          {" · "}
          modifié {timeAgo(process.updatedAt)}
        </div>
        <Link
          to={`${base}/processus/${process.id}`}
          className="inline-flex items-center gap-1.5 text-[13px] font-bold text-forest-700 transition hover:text-forest-900"
        >
          {canManage
            ? process.hasDraft
              ? "Continuer le brouillon"
              : archived
                ? "Consulter"
                : "Ouvrir"
            : "Consulter"}
          <ArrowRight className="size-3.5" aria-hidden />
        </Link>
      </div>
    </Card>
  );
}

export function ProcessesPage() {
  const base = useAppBase();
  const { me } = useAuth();
  const canManage = me?.membership.isAdmin ?? false;
  const queryClient = useQueryClient();
  const [createOpen, setCreateOpen] = useState(false);
  const [archiveTarget, setArchiveTarget] = useState<ProcessListItemDTO | null>(null);
  const [restoreTarget, setRestoreTarget] = useState<ProcessListItemDTO | null>(null);

  const query = useQuery({
    queryKey: ["processes", me?.membership.id],
    queryFn: () => apiFetch<{ processes: ProcessListItemDTO[] }>("/processes"),
    enabled: Boolean(me),
  });

  async function invalidate() {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ["processes", me?.membership.id] }),
      queryClient.invalidateQueries({ queryKey: ["process-options", me?.membership.id] }),
      queryClient.invalidateQueries({ queryKey: ["request-processes", me?.membership.id] }),
      queryClient.invalidateQueries({ queryKey: ["dashboard", me?.membership.id] }),
    ]);
  }

  const processes = query.data?.processes ?? [];
  const active = processes.filter((process) => !process.archivedAt);
  const archived = processes.filter((process) => process.archivedAt);

  return (
    <div className="space-y-6">
      <PageTitle
        title="Processus"
        description="Chaque processus réunit un formulaire et un circuit de validation. Publiez une version pour le rendre disponible à l’équipe ; les demandes en cours conservent la version de leur soumission."
        actions={
          canManage ? (
            <Button icon={Plus} onClick={() => setCreateOpen(true)}>
              Nouveau processus
            </Button>
          ) : undefined
        }
      />

      {query.isPending ? (
        <div className="grid gap-4 md:grid-cols-2">
          {Array.from({ length: 4 }).map((_, index) => (
            <Skeleton key={index} className="h-56 rounded-2xl" />
          ))}
        </div>
      ) : query.isError ? (
        <Card className="p-8 text-center">
          <h2 className="font-display text-xl font-semibold text-ink">
            Impossible de charger les processus
          </h2>
          <p className="mt-1 text-sm text-muted">Vérifiez votre connexion puis réessayez.</p>
          <Button className="mt-4" onClick={() => void query.refetch()}>
            Réessayer
          </Button>
        </Card>
      ) : processes.length === 0 ? (
        <EmptyState
          icon={Workflow}
          title={canManage ? "Créez votre premier processus" : "Aucun processus publié"}
          description={
            canManage
              ? "Partez d’un formulaire vierge : ajoutez les champs utiles, dessinez les validations et les conditions, puis publiez. Les collaborateurs pourront soumettre des demandes immédiatement."
              : "Un administrateur de votre espace doit publier un processus pour que vous puissiez soumettre une demande."
          }
          action={
            canManage ? (
              <Button icon={FilePlus2} onClick={() => setCreateOpen(true)}>
                Nouveau processus
              </Button>
            ) : undefined
          }
        />
      ) : (
        <div className="space-y-8">
          {active.length > 0 ? (
            <div className="grid gap-4 md:grid-cols-2">
              {active.map((process) => (
                <ProcessCard
                  key={process.id}
                  process={process}
                  base={base}
                  canManage={canManage}
                  onArchive={setArchiveTarget}
                  onRestore={setRestoreTarget}
                />
              ))}
            </div>
          ) : (
            <EmptyState
              icon={Workflow}
              title="Aucun processus actif"
              description="Tous les processus sont archivés. Restaurez-en un pour le rendre à nouveau disponible."
            />
          )}

          {archived.length > 0 ? (
            <section aria-labelledby="archived-title">
              <div className="mb-3 flex items-center gap-2">
                <h2 id="archived-title" className="font-display text-[21px] font-semibold text-ink">
                  Processus archivés
                </h2>
                <Badge tone="neutral">{archived.length}</Badge>
              </div>
              <p className="mb-4 max-w-2xl text-[13px] leading-relaxed text-muted">
                Un processus archivé n’accepte plus de nouvelles demandes. Les demandes existantes
                poursuivent leur parcours normalement.
              </p>
              <div className="grid gap-4 md:grid-cols-2">
                {archived.map((process) => (
                  <ProcessCard
                    key={process.id}
                    process={process}
                    base={base}
                    canManage={canManage}
                    onArchive={setArchiveTarget}
                    onRestore={setRestoreTarget}
                  />
                ))}
              </div>
            </section>
          ) : null}
        </div>
      )}

      {canManage && createOpen ? (
        <CreateProcessDialog open={createOpen} onOpenChange={setCreateOpen} />
      ) : null}

      <ConfirmDialog
        open={archiveTarget !== null}
        onOpenChange={(open) => (!open ? setArchiveTarget(null) : undefined)}
        tone="danger"
        title={archiveTarget ? `Archiver « ${archiveTarget.name} » ?` : ""}
        description="Les collaborateurs ne pourront plus soumettre de nouvelles demandes avec ce processus. Les demandes existantes continuent avec la version qui leur est rattachée. Vous pourrez le restaurer à tout moment."
        confirmLabel="Archiver le processus"
        onConfirm={async () => {
          if (!archiveTarget) return;
          try {
            await apiFetch(`/processes/${archiveTarget.id}/archive`, { method: "POST" });
            await invalidate();
            toast.success("Processus archivé");
          } catch (error) {
            toastApiError(error);
          }
        }}
      />

      <ConfirmDialog
        open={restoreTarget !== null}
        onOpenChange={(open) => (!open ? setRestoreTarget(null) : undefined)}
        title={restoreTarget ? `Restaurer « ${restoreTarget.name} » ?` : ""}
        description="Le processus redeviendra disponible pour les nouvelles demandes s’il possède une version publiée. Vous pourrez à nouveau le modifier."
        confirmLabel="Restaurer le processus"
        onConfirm={async () => {
          if (!restoreTarget) return;
          try {
            await apiFetch(`/processes/${restoreTarget.id}/restore`, { method: "POST" });
            await invalidate();
            toast.success("Processus restauré");
          } catch (error) {
            toastApiError(error);
          }
        }}
      />
    </div>
  );
}
