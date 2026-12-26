import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, FilePenLine, Save, Send } from "lucide-react";
import { useState, type FormEvent } from "react";
import { Link, Navigate, useNavigate, useParams } from "react-router-dom";
import type { RequestDetailDTO } from "@shared/api";
import { getDefaultAnswers, validateAnswers } from "@shared/form/validate";
import { LIMITS, type FormAnswers, type FormField, type FormValue } from "@shared/schemas";
import { DynamicFields } from "@/components/forms/DynamicFields";
import { FileSlot } from "@/components/forms/FileSlot";
import { Alert, Badge, Button, Card, EmptyState, Skeleton, buttonStyles } from "@/components/ui";
import { ApiError, apiDownload, apiFetch } from "@/lib/api";
import { useAuth, useAppBase } from "@/lib/auth";
import { toastApiError } from "@/lib/errors";
import { toast } from "sonner";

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

function DraftEditor({ detail }: { detail: RequestDetailDTO }) {
  const base = useAppBase();
  const { me } = useAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const requestId = detail.request.id;
  const [answers, setAnswers] = useState<FormAnswers>(() => ({
    ...getDefaultAnswers(detail.formSchema),
    ...detail.request.data,
  }));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [pending, setPending] = useState<"draft" | "submit" | null>(null);
  const [uploadingField, setUploadingField] = useState<string | null>(null);

  const invalidateAll = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ["request", me?.membership.id, requestId] }),
      queryClient.invalidateQueries({ queryKey: ["requests"] }),
      queryClient.invalidateQueries({ queryKey: ["dashboard"] }),
    ]);
  };

  function clearError(fieldId: string) {
    setErrors((previous) => {
      if (!previous[fieldId]) return previous;
      const next = { ...previous };
      delete next[fieldId];
      return next;
    });
  }

  function handleChange(fieldId: string, value: FormValue | null) {
    setAnswers((previous) => ({ ...previous, [fieldId]: value }));
    clearError(fieldId);
  }

  async function handlePickFile(field: FormField, file: File) {
    if (file.size > LIMITS.attachmentBytes) {
      setErrors((previous) => ({ ...previous, [field.id]: "Chaque fichier est limité à 5 Mo." }));
      return;
    }
    setUploadingField(field.id);
    try {
      const formData = new FormData();
      formData.append("fieldId", field.id);
      formData.append("file", file);
      await apiFetch(`/requests/${requestId}/attachments`, { method: "POST", formData });
      clearError(field.id);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["request", me?.membership.id, requestId] }),
        queryClient.invalidateQueries({ queryKey: ["requests"] }),
      ]);
      toast.success("Pièce jointe ajoutée");
    } catch (error) {
      if (error instanceof ApiError && error.fields) {
        setErrors((previous) => ({ ...previous, ...error.fields }));
      }
      toastApiError(error);
    } finally {
      setUploadingField(null);
    }
  }

  async function handleRemoveAttachment(attachmentId: string) {
    try {
      await apiFetch(`/requests/${requestId}/attachments/${attachmentId}`, { method: "DELETE" });
      await queryClient.invalidateQueries({ queryKey: ["request", me?.membership.id, requestId] });
      toast.success("Pièce jointe supprimée");
    } catch (error) {
      toastApiError(error);
    }
  }

  async function handleDownload(attachmentId: string, fileName: string) {
    try {
      await apiDownload(`/requests/${requestId}/attachments/${attachmentId}/download`, fileName);
    } catch (error) {
      toastApiError(error);
    }
  }

  async function persist(mode: "draft" | "submit") {
    if (pending || uploadingField) return;
    const fileFieldIds = detail.attachments.map((attachment) => attachment.fieldId);
    const validation = validateAnswers(detail.formSchema, answers, {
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
      await apiFetch(`/requests/${requestId}`, {
        method: "PATCH",
        body: { data: validation.data },
      });
      if (mode === "submit") {
        await apiFetch(`/requests/${requestId}/submit`, { method: "POST" });
        await Promise.all([
          invalidateAll(),
          queryClient.invalidateQueries({ queryKey: ["notifications"] }),
        ]);
        toast.success("Demande soumise", {
          description: "Le circuit de validation démarre : vous serez informé à chaque étape.",
        });
        navigate(`${base}/demandes/${requestId}`, { replace: true });
      } else {
        await invalidateAll();
        toast.success("Brouillon enregistré");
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

  const busy = pending !== null || uploadingField !== null;

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div>
        <Link
          to={`${base}/demandes/${requestId}`}
          className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-muted transition hover:text-forest-800"
        >
          <ArrowLeft className="size-3.5" aria-hidden />
          Retour à la demande
        </Link>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <Badge tone="neutral" dot>
            Brouillon
          </Badge>
          <span className="text-[12px] font-medium text-muted">
            {detail.request.process.name} · Version {detail.request.version.versionNumber}
          </span>
        </div>
        <h1 className="mt-3 font-display text-[32px] font-semibold leading-tight tracking-[-0.02em] text-ink sm:text-[36px]">
          Modifier le brouillon
        </h1>
        <p className="mt-1.5 text-[14px] leading-relaxed text-muted">
          Ce brouillon reste privé jusqu’à sa soumission. Vous pouvez le compléter à votre rythme.
        </p>
      </div>

      <Alert tone="info">
        Les pièces jointes ajoutées ou supprimées ici sont enregistrées immédiatement. Pensez à
        enregistrer vos réponses avant de quitter la page.
      </Alert>

      <form onSubmit={onSubmit} noValidate>
        <Card className="p-5 sm:p-7">
          {detail.formSchema.fields.length === 0 ? (
            <p className="rounded-xl border border-dashed border-line px-4 py-6 text-center text-sm text-muted">
              Ce processus ne demande aucune information : vous pouvez le soumettre directement.
            </p>
          ) : (
            <DynamicFields
              fields={detail.formSchema.fields}
              values={answers}
              onChange={handleChange}
              errors={errors}
              disabled={busy}
              idPrefix="field"
              fileSlot={(field) => (
                <FileSlot
                  inputId={`field-${field.id}`}
                  existing={detail.attachments.filter(
                    (attachment) => attachment.fieldId === field.id,
                  )}
                  uploading={uploadingField === field.id}
                  onPick={(file) => void handlePickFile(field, file)}
                  onRemoveExisting={(attachmentId) => void handleRemoveAttachment(attachmentId)}
                  onDownloadExisting={(attachment) =>
                    void handleDownload(attachment.id, attachment.fileName)
                  }
                  disabled={busy}
                  buttonLabel={
                    detail.attachments.some((attachment) => attachment.fieldId === field.id)
                      ? "Ajouter un autre fichier"
                      : undefined
                  }
                />
              )}
            />
          )}

          <div className="mt-7 flex flex-col-reverse gap-2 border-t border-line pt-5 sm:flex-row sm:items-center sm:justify-between">
            <Link
              to={`${base}/demandes/${requestId}`}
              className={buttonStyles(
                "ghost",
                "md",
                busy ? "pointer-events-none opacity-50" : undefined,
              )}
            >
              Fermer
            </Link>
            <div className="flex flex-col-reverse gap-2 sm:flex-row">
              <Button
                variant="secondary"
                icon={Save}
                loading={pending === "draft"}
                disabled={busy && pending !== "draft"}
                onClick={() => void persist("draft")}
              >
                Enregistrer le brouillon
              </Button>
              <Button
                type="submit"
                icon={Send}
                loading={pending === "submit"}
                disabled={busy && pending !== "submit"}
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

export function DraftEditPage() {
  const base = useAppBase();
  const { me } = useAuth();
  const { id = "" } = useParams();
  const query = useQuery({
    queryKey: ["request", me?.membership.id, id],
    queryFn: () => apiFetch<RequestDetailDTO>(`/requests/${id}`),
    enabled: Boolean(id),
  });

  if (query.isPending) {
    return (
      <div className="mx-auto max-w-3xl space-y-6">
        <Skeleton className="h-4 w-36" />
        <Skeleton className="h-10 w-2/3" />
        <Skeleton className="h-[460px] w-full rounded-2xl" />
      </div>
    );
  }

  if (query.isError || !query.data) {
    return (
      <div className="mx-auto max-w-3xl">
        <EmptyState
          icon={FilePenLine}
          title="Brouillon introuvable"
          description="Cette demande n’existe pas ou ne vous appartient pas."
          action={
            <Link to={`${base}/demandes`} className={buttonStyles("primary")}>
              Retour aux demandes
            </Link>
          }
        />
      </div>
    );
  }

  if (query.data.request.status !== "draft" || !query.data.permissions.canEditDraft) {
    return <Navigate to={`${base}/demandes/${id}`} replace />;
  }

  return <DraftEditor detail={query.data} />;
}
