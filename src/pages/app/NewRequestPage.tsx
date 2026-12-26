import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, ArrowRight, ClipboardList, FilePlus2, Save, Send } from "lucide-react";
import { useRef, useState, type FormEvent } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import type { NewRequestFormDTO } from "@shared/api";
import { getDefaultAnswers, validateAnswers } from "@shared/form/validate";
import { LIMITS, type FormAnswers, type FormField, type FormValue } from "@shared/schemas";
import { DynamicFields } from "@/components/forms/DynamicFields";
import { FileSlot } from "@/components/forms/FileSlot";
import { Alert, Badge, Button, Card, EmptyState, Skeleton, buttonStyles } from "@/components/ui";
import { ApiError, apiFetch } from "@/lib/api";
import { useAuth, useAppBase } from "@/lib/auth";
import { toastApiError } from "@/lib/errors";
import { cn } from "@/lib/utils";
import { toast } from "sonner";

interface ProcessOption {
  id: string;
  name: string;
  description: string;
  prefix: string;
}

function scrollToError(errors: Record<string, string>): void {
  const first = Object.keys(errors)[0];
  if (!first) return;
  requestAnimationFrame(() => {
    const element = document.getElementById(`field-${first}`);
    element?.scrollIntoView({ behavior: "smooth", block: "center" });
    if (
      element instanceof HTMLInputElement ||
      element instanceof HTMLTextAreaElement ||
      element instanceof HTMLSelectElement
    ) {
      element.focus({ preventScroll: true });
    }
  });
}

export function NewRequestChoosePage() {
  const base = useAppBase();
  const { me } = useAuth();
  const query = useQuery({
    queryKey: ["request-processes", me?.membership.id],
    queryFn: () => apiFetch<{ processes: ProcessOption[] }>("/requests/processes"),
  });

  return (
    <div className="space-y-6">
      <div>
        <Link
          to={`${base}/demandes`}
          className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-muted transition hover:text-forest-800"
        >
          <ArrowLeft className="size-3.5" aria-hidden />
          Retour aux demandes
        </Link>
        <h1 className="mt-3 font-display text-[32px] font-semibold leading-tight tracking-[-0.02em] text-ink sm:text-[36px]">
          Nouvelle demande
        </h1>
        <p className="mt-1.5 max-w-2xl text-[14.5px] leading-relaxed text-muted">
          Choisissez le processus correspondant à votre besoin. Le circuit de validation démarre
          automatiquement dès que vous soumettez le formulaire.
        </p>
      </div>

      {query.isPending ? (
        <div className="grid gap-4 sm:grid-cols-2">
          {Array.from({ length: 4 }).map((_, index) => (
            <Skeleton key={index} className="h-44 rounded-2xl" />
          ))}
        </div>
      ) : query.isError ? (
        <Card className="p-8 text-center">
          <h2 className="font-display text-xl font-semibold text-ink">
            Impossible de charger les processus
          </h2>
          <Button className="mt-4" onClick={() => void query.refetch()}>
            Réessayer
          </Button>
        </Card>
      ) : query.data.processes.length === 0 ? (
        <EmptyState
          icon={ClipboardList}
          title="Aucun processus publié pour le moment"
          description={
            me?.membership.isAdmin
              ? "Créez un processus, configurez son formulaire et son circuit, puis publiez-le : il apparaîtra ici pour toute l’équipe."
              : "Un administrateur doit publier un processus pour que vous puissiez soumettre une demande."
          }
          action={
            me?.membership.isAdmin ? (
              <Link to={`${base}/processus`} className={buttonStyles("primary")}>
                Gérer les processus
                <ArrowRight className="size-4" aria-hidden />
              </Link>
            ) : undefined
          }
        />
      ) : (
        <div className="grid gap-4 sm:grid-cols-2">
          {query.data.processes.map((process, index) => (
            <Link
              key={process.id}
              to={`${base}/demandes/nouvelle/${process.id}`}
              className="group flex flex-col rounded-2xl border border-line bg-surface p-5 shadow-card transition hover:-translate-y-0.5 hover:border-forest-300 hover:shadow-lift"
            >
              <div className="flex items-start justify-between gap-3">
                <span
                  className={cn(
                    "flex size-11 items-center justify-center rounded-xl font-display text-[20px] font-bold",
                    index % 3 === 0
                      ? "bg-forest-100 text-forest-800"
                      : index % 3 === 1
                        ? "bg-ochre-100 text-ochre-700"
                        : "bg-sky-100 text-sky-800",
                  )}
                  aria-hidden
                >
                  {process.name.charAt(0)}
                </span>
                <Badge tone="outline" className="font-mono">
                  {process.prefix}
                </Badge>
              </div>
              <h2 className="mt-4 font-display text-[22px] font-semibold leading-snug text-ink group-hover:text-forest-900">
                {process.name}
              </h2>
              <p className="mt-1.5 line-clamp-3 flex-1 text-[13.5px] leading-relaxed text-muted">
                {process.description || "Formulaire et circuit de validation prêts à l’emploi."}
              </p>
              <span className="mt-5 inline-flex items-center gap-1.5 text-[13px] font-bold text-forest-700 group-hover:text-forest-900">
                Remplir la demande
                <ArrowRight
                  className="size-3.5 transition group-hover:translate-x-0.5"
                  aria-hidden
                />
              </span>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}

function NewRequestForm({ data }: { data: NewRequestFormDTO }) {
  const base = useAppBase();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [answers, setAnswers] = useState<FormAnswers>(() => getDefaultAnswers(data.formSchema));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [files, setFiles] = useState<Record<string, File[]>>({});
  const [pending, setPending] = useState<"draft" | "submit" | null>(null);
  const createdIdRef = useRef<string | null>(null);
  const uploadedFieldsRef = useRef<Set<string>>(new Set());

  function handleChange(fieldId: string, value: FormValue | null) {
    setAnswers((previous) => ({ ...previous, [fieldId]: value }));
    if (errors[fieldId]) {
      setErrors((previous) => {
        const next = { ...previous };
        delete next[fieldId];
        return next;
      });
    }
  }

  function handlePickFile(field: FormField, file: File) {
    if (file.size > LIMITS.attachmentBytes) {
      setErrors((previous) => ({ ...previous, [field.id]: "Chaque fichier est limité à 5 Mo." }));
      return;
    }
    setFiles((previous) => ({ ...previous, [field.id]: [...(previous[field.id] ?? []), file] }));
    setErrors((previous) => {
      if (!previous[field.id]) return previous;
      const next = { ...previous };
      delete next[field.id];
      return next;
    });
  }

  function removePendingFile(fieldId: string, index: number) {
    setFiles((previous) => ({
      ...previous,
      [fieldId]: (previous[fieldId] ?? []).filter((_, position) => position !== index),
    }));
  }

  async function persist(mode: "draft" | "submit") {
    if (pending) return;
    const fileFieldIds = [
      ...Object.entries(files)
        .filter(([, list]) => list.length > 0)
        .map(([fieldId]) => fieldId),
      ...uploadedFieldsRef.current,
    ];
    const validation = validateAnswers(data.formSchema, answers, {
      mode: mode === "submit" ? "submit" : "draft",
      fileFieldIds,
    });
    if (!validation.ok) {
      setErrors(validation.errors);
      scrollToError(validation.errors);
      toast.error("Certains champs doivent être corrigés avant de continuer.");
      return;
    }
    setErrors({});
    setPending(mode);
    try {
      if (!createdIdRef.current) {
        const created = await apiFetch<{ id: string }>("/requests", {
          method: "POST",
          body: { processId: data.process.id },
        });
        createdIdRef.current = created.id;
      }
      const requestId = createdIdRef.current;
      await apiFetch(`/requests/${requestId}`, {
        method: "PATCH",
        body: { data: validation.data },
      });
      for (const [fieldId, list] of Object.entries(files)) {
        if (uploadedFieldsRef.current.has(fieldId)) continue;
        for (const file of list) {
          const formData = new FormData();
          formData.append("fieldId", fieldId);
          formData.append("file", file);
          await apiFetch(`/requests/${requestId}/attachments`, { method: "POST", formData });
        }
        uploadedFieldsRef.current.add(fieldId);
        setFiles((previous) => ({ ...previous, [fieldId]: [] }));
      }
      if (mode === "submit") {
        await apiFetch(`/requests/${requestId}/submit`, { method: "POST" });
        await Promise.all([
          queryClient.invalidateQueries({ queryKey: ["dashboard"] }),
          queryClient.invalidateQueries({ queryKey: ["requests"] }),
          queryClient.invalidateQueries({ queryKey: ["notifications"] }),
        ]);
        toast.success("Demande soumise", {
          description: "Le circuit de validation démarre : vous serez informé à chaque étape.",
        });
        navigate(`${base}/demandes/${requestId}`, { replace: true });
      } else {
        await Promise.all([
          queryClient.invalidateQueries({ queryKey: ["dashboard"] }),
          queryClient.invalidateQueries({ queryKey: ["requests"] }),
        ]);
        toast.success("Brouillon enregistré", {
          description: "Vous pouvez le reprendre à tout moment depuis « Mes demandes ».",
        });
        navigate(`${base}/demandes/${requestId}/modifier`, { replace: true });
      }
    } catch (error) {
      if (error instanceof ApiError && error.fields) {
        setErrors(error.fields);
        scrollToError(error.fields);
      }
      toastApiError(error);
    } finally {
      setPending(null);
    }
  }

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    void persist("submit");
  }

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div>
        <Link
          to={`${base}/demandes/nouvelle`}
          className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-muted transition hover:text-forest-800"
        >
          <ArrowLeft className="size-3.5" aria-hidden />
          Changer de processus
        </Link>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <Badge tone="green">{data.process.name}</Badge>
          <Badge tone="outline" className="font-mono">
            {data.process.prefix}
          </Badge>
          <span className="text-[12px] font-medium text-muted">
            Version {data.versionNumber} du processus
          </span>
        </div>
        <h1 className="mt-3 font-display text-[32px] font-semibold leading-tight tracking-[-0.02em] text-ink sm:text-[36px]">
          Nouvelle demande
        </h1>
        {data.process.description ? (
          <p className="mt-1.5 max-w-2xl text-[14px] leading-relaxed text-muted">
            {data.process.description}
          </p>
        ) : null}
      </div>

      <Alert tone="info">
        Vous pouvez enregistrer un brouillon à tout moment. La validation ne démarre qu’au moment de
        la soumission, avec la version actuelle du processus.
      </Alert>

      <form onSubmit={onSubmit} noValidate>
        <Card className="p-5 sm:p-7">
          {data.formSchema.fields.length === 0 ? (
            <p className="rounded-xl border border-dashed border-line px-4 py-6 text-center text-sm text-muted">
              Ce processus ne demande aucune information : vous pouvez le soumettre directement.
            </p>
          ) : (
            <DynamicFields
              fields={data.formSchema.fields}
              values={answers}
              onChange={handleChange}
              errors={errors}
              disabled={pending !== null}
              idPrefix="field"
              fileSlot={(field) => (
                <FileSlot
                  inputId={`field-${field.id}`}
                  pendingFiles={files[field.id] ?? []}
                  onPick={(file) => handlePickFile(field, file)}
                  onRemovePending={(index) => removePendingFile(field.id, index)}
                  disabled={pending !== null}
                />
              )}
            />
          )}

          <div className="mt-7 flex flex-col-reverse gap-2 border-t border-line pt-5 sm:flex-row sm:items-center sm:justify-between">
            <Link
              to={`${base}/demandes/nouvelle`}
              className={buttonStyles(
                "ghost",
                "md",
                pending ? "pointer-events-none opacity-50" : undefined,
              )}
            >
              Annuler
            </Link>
            <div className="flex flex-col-reverse gap-2 sm:flex-row">
              <Button
                variant="secondary"
                icon={Save}
                loading={pending === "draft"}
                disabled={pending === "submit"}
                onClick={() => void persist("draft")}
              >
                Enregistrer le brouillon
              </Button>
              <Button
                type="submit"
                icon={Send}
                loading={pending === "submit"}
                disabled={pending === "draft"}
              >
                Soumettre la demande
              </Button>
            </div>
          </div>
        </Card>
      </form>
    </div>
  );
}

export function NewRequestFormPage() {
  const base = useAppBase();
  const { processId = "" } = useParams();
  const { me } = useAuth();
  const query = useQuery({
    queryKey: ["new-request", me?.membership.id, processId],
    queryFn: () => apiFetch<NewRequestFormDTO>(`/requests/new/${processId}`),
    retry: false,
    enabled: Boolean(processId),
  });

  if (query.isPending) {
    return (
      <div className="mx-auto max-w-3xl space-y-6">
        <Skeleton className="h-4 w-36" />
        <Skeleton className="h-10 w-2/3" />
        <Skeleton className="h-[420px] w-full rounded-2xl" />
      </div>
    );
  }

  if (query.isError || !query.data) {
    const notFound = query.error instanceof ApiError && query.error.status === 404;
    return (
      <div className="mx-auto max-w-3xl">
        <EmptyState
          icon={FilePlus2}
          title={
            notFound ? "Ce processus n’est plus disponible" : "Impossible de charger le formulaire"
          }
          description={
            notFound
              ? "Il n’est pas publié, a été archivé, ou n’existe plus. Choisissez un autre processus pour créer votre demande."
              : "Vérifiez votre connexion puis réessayez."
          }
          action={
            <Link to={`${base}/demandes/nouvelle`} className={buttonStyles("primary")}>
              Choisir un autre processus
            </Link>
          }
        />
      </div>
    );
  }

  return <NewRequestForm key={`${processId}-${query.data.versionId}`} data={query.data} />;
}
