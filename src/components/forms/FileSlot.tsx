import { Download, FileText, Paperclip, Trash2, Upload } from "lucide-react";
import { useRef } from "react";
import type { AttachmentDTO } from "@shared/api";
import { Button } from "@/components/ui";
import { cn, formatFileSize } from "@/lib/utils";

const ACCEPT =
  ".pdf,.png,.jpg,.jpeg,.webp,.docx,.xlsx,.csv,.txt,application/pdf,image/png,image/jpeg,image/webp,application/vnd.openxmlformats-officedocument.wordprocessingml.document,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/csv,text/plain";

export interface FileSlotProps {
  inputId: string;
  disabled?: boolean;
  readOnly?: boolean;
  uploading?: boolean;
  existing?: AttachmentDTO[];
  pendingFiles?: File[];
  onPick: (file: File) => void;
  onRemoveExisting?: (attachmentId: string) => void;
  onRemovePending?: (index: number) => void;
  onDownloadExisting?: (attachment: AttachmentDTO) => void;
  buttonLabel?: string;
}

export function FileSlot({
  inputId,
  disabled = false,
  readOnly = false,
  uploading = false,
  existing = [],
  pendingFiles = [],
  onPick,
  onRemoveExisting,
  onRemovePending,
  onDownloadExisting,
  buttonLabel,
}: FileSlotProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const hasFiles = existing.length > 0 || pendingFiles.length > 0;

  if (readOnly) {
    if (existing.length === 0) return null;
    return (
      <ul className="space-y-1.5">
        {existing.map((attachment) => (
          <li
            key={attachment.id}
            className="flex items-center gap-2.5 rounded-xl border border-line bg-cream/50 px-3 py-2 text-[13px]"
          >
            <FileText className="size-4 shrink-0 text-forest-600" aria-hidden />
            <span className="min-w-0 flex-1">
              <span className="block truncate font-semibold text-ink">{attachment.fileName}</span>
              <span className="block text-[11.5px] text-muted">
                {formatFileSize(attachment.sizeBytes)}
              </span>
            </span>
            {onDownloadExisting ? (
              <button
                type="button"
                onClick={() => onDownloadExisting(attachment)}
                className="flex size-8 shrink-0 items-center justify-center rounded-lg text-muted transition hover:bg-forest-50 hover:text-forest-800"
                aria-label={`Télécharger ${attachment.fileName}`}
              >
                <Download className="size-4" aria-hidden />
              </button>
            ) : null}
          </li>
        ))}
      </ul>
    );
  }

  return (
    <div>
      <input
        ref={inputRef}
        id={inputId}
        type="file"
        accept={ACCEPT}
        className="sr-only"
        disabled={disabled || uploading}
        onChange={(event) => {
          const file = event.target.files?.[0];
          if (file) onPick(file);
          event.target.value = "";
        }}
      />
      <div
        className={cn(
          "rounded-xl border border-dashed bg-cream/60 p-3 transition",
          disabled ? "border-line" : "border-line-strong hover:border-forest-300",
        )}
      >
        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="secondary"
            size="sm"
            icon={Upload}
            disabled={disabled || uploading}
            loading={uploading}
            onClick={() => inputRef.current?.click()}
          >
            {buttonLabel ?? (hasFiles ? "Ajouter un fichier" : "Choisir un fichier")}
          </Button>
          {uploading ? <span className="text-[12.5px] text-muted">Envoi en cours…</span> : null}
          {!hasFiles && !uploading ? (
            <span className="inline-flex items-center gap-1.5 text-[12.5px] text-muted">
              <Paperclip className="size-3.5" aria-hidden />
              Aucun fichier sélectionné
            </span>
          ) : null}
        </div>

        {hasFiles ? (
          <ul className="mt-3 space-y-1.5">
            {existing.map((attachment) => (
              <li
                key={attachment.id}
                className="flex items-center gap-2.5 rounded-lg border border-line bg-surface px-3 py-2 text-[13px]"
              >
                <FileText className="size-4 shrink-0 text-forest-600" aria-hidden />
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-semibold text-ink">
                    {attachment.fileName}
                  </span>
                  <span className="block text-[11.5px] text-muted">
                    {formatFileSize(attachment.sizeBytes)}
                  </span>
                </span>
                {onDownloadExisting ? (
                  <button
                    type="button"
                    onClick={() => onDownloadExisting(attachment)}
                    className="flex size-8 shrink-0 items-center justify-center rounded-lg text-muted transition hover:bg-forest-50 hover:text-forest-800"
                    aria-label={`Télécharger ${attachment.fileName}`}
                  >
                    <Download className="size-4" aria-hidden />
                  </button>
                ) : null}
                {!disabled && onRemoveExisting ? (
                  <button
                    type="button"
                    onClick={() => onRemoveExisting(attachment.id)}
                    className="flex size-8 shrink-0 items-center justify-center rounded-lg text-muted transition hover:bg-brick-50 hover:text-brick-600"
                    aria-label={`Supprimer ${attachment.fileName}`}
                  >
                    <Trash2 className="size-4" aria-hidden />
                  </button>
                ) : null}
              </li>
            ))}
            {pendingFiles.map((file, index) => (
              <li
                key={`${file.name}-${index}`}
                className="flex items-center gap-2.5 rounded-lg border border-line bg-surface px-3 py-2 text-[13px]"
              >
                <FileText className="size-4 shrink-0 text-forest-600" aria-hidden />
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-semibold text-ink">{file.name}</span>
                  <span className="block text-[11.5px] text-muted">
                    {formatFileSize(file.size)} · prêt à être envoyé
                  </span>
                </span>
                {!disabled && onRemovePending ? (
                  <button
                    type="button"
                    onClick={() => onRemovePending(index)}
                    className="flex size-8 shrink-0 items-center justify-center rounded-lg text-muted transition hover:bg-brick-50 hover:text-brick-600"
                    aria-label={`Retirer ${file.name}`}
                  >
                    <Trash2 className="size-4" aria-hidden />
                  </button>
                ) : null}
              </li>
            ))}
          </ul>
        ) : null}
      </div>
    </div>
  );
}
