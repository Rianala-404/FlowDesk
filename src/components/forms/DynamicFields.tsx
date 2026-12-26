import { CircleAlert, Paperclip } from "lucide-react";
import type { ReactNode } from "react";
import type { FormAnswers, FormField, FormValue } from "@shared/schemas";
import { Input, Select, Textarea, inputClass } from "@/components/ui";
import { cn } from "@/lib/utils";

export function fieldInputId(prefix: string, fieldId: string): string {
  return `${prefix}-${fieldId}`;
}

function fieldHint(field: FormField): string | undefined {
  if (field.type === "file") return "PDF, PNG, JPEG, WebP, Word, Excel, CSV ou TXT · 5 Mo maximum.";
  return undefined;
}

export interface DynamicFieldsProps {
  fields: FormField[];
  values: FormAnswers;
  onChange: (fieldId: string, value: FormValue | null) => void;
  errors?: Record<string, string>;
  disabled?: boolean;
  idPrefix?: string;
  fileSlot?: (field: FormField) => ReactNode;
  className?: string;
}

export function DynamicFields({
  fields,
  values,
  onChange,
  errors = {},
  disabled = false,
  idPrefix = "field",
  fileSlot,
  className,
}: DynamicFieldsProps) {
  return (
    <div className={cn("space-y-5", className)}>
      {fields.map((field) => {
        const id = fieldInputId(idPrefix, field.id);
        const value = values[field.id];
        const error = errors[field.id];
        const describedBy = error ? `${id}-error` : undefined;

        if (field.type === "checkbox") {
          return (
            <div key={field.id} className="space-y-1.5">
              <label
                htmlFor={id}
                className={cn(
                  "flex cursor-pointer items-start gap-3 rounded-xl border bg-surface px-4 py-3 transition",
                  error ? "border-brick-400" : "border-line-strong hover:border-forest-300",
                  disabled && "cursor-default bg-paper",
                )}
              >
                <input
                  id={id}
                  type="checkbox"
                  checked={value === true}
                  disabled={disabled}
                  aria-invalid={Boolean(error)}
                  aria-describedby={describedBy}
                  onChange={(event) => onChange(field.id, event.target.checked)}
                  className="mt-0.5 size-[18px] shrink-0 cursor-pointer accent-forest-700 disabled:cursor-default"
                />
                <span className="min-w-0">
                  <span className="text-[14px] font-semibold text-ink">
                    {field.label}
                    {field.required ? <span className="ml-1 text-brick-500">*</span> : null}
                  </span>
                  {field.description ? (
                    <span className="mt-0.5 block text-[13px] leading-relaxed text-muted">
                      {field.description}
                    </span>
                  ) : null}
                </span>
              </label>
              {error ? (
                <p
                  id={`${id}-error`}
                  className="flex items-start gap-1.5 text-[13px] font-medium text-brick-600"
                  role="alert"
                >
                  <CircleAlert className="mt-0.5 size-3.5 shrink-0" aria-hidden />
                  {error}
                </p>
              ) : null}
            </div>
          );
        }

        if (field.type === "file") {
          return (
            <div key={field.id} className="space-y-1.5">
              <label
                htmlFor={id}
                className="flex items-center gap-1 text-[14px] font-semibold text-ink"
              >
                {field.label}
                {field.required ? (
                  <span className="text-brick-500" aria-label="obligatoire">
                    *
                  </span>
                ) : (
                  <span className="ml-1 text-[12px] font-medium text-muted">(facultatif)</span>
                )}
              </label>
              {field.description ? (
                <p className="text-[13px] leading-relaxed text-muted">{field.description}</p>
              ) : null}
              {fileSlot ? (
                fileSlot(field)
              ) : (
                <div className={cn(inputClass, "flex items-center gap-2 bg-paper text-muted")}>
                  <Paperclip className="size-4" aria-hidden />
                  Pièce jointe
                </div>
              )}
              {error ? (
                <p
                  id={`${id}-error`}
                  className="flex items-start gap-1.5 text-[13px] font-medium text-brick-600"
                  role="alert"
                >
                  <CircleAlert className="mt-0.5 size-3.5 shrink-0" aria-hidden />
                  {error}
                </p>
              ) : (
                <p className="text-[12.5px] text-muted">{fieldHint(field)}</p>
              )}
            </div>
          );
        }

        const label = (
          <label
            htmlFor={id}
            className="flex items-center gap-1 text-[14px] font-semibold text-ink"
          >
            {field.label}
            {field.required ? (
              <span className="text-brick-500" aria-label="obligatoire">
                *
              </span>
            ) : (
              <span className="ml-1 text-[12px] font-medium text-muted">(facultatif)</span>
            )}
          </label>
        );

        const errorNode = error ? (
          <p
            id={`${id}-error`}
            className="flex items-start gap-1.5 text-[13px] font-medium text-brick-600"
            role="alert"
          >
            <CircleAlert className="mt-0.5 size-3.5 shrink-0" aria-hidden />
            {error}
          </p>
        ) : null;

        return (
          <div key={field.id} className="space-y-1.5">
            {label}
            {field.description ? (
              <p className="text-[13px] leading-relaxed text-muted">{field.description}</p>
            ) : null}

            {field.type === "short_text" ? (
              <Input
                id={id}
                type="text"
                value={typeof value === "string" ? value : ""}
                placeholder={field.placeholder ?? undefined}
                maxLength={field.validation?.maxLength}
                disabled={disabled}
                aria-invalid={Boolean(error)}
                aria-describedby={describedBy}
                onChange={(event) => onChange(field.id, event.target.value)}
              />
            ) : null}

            {field.type === "long_text" ? (
              <Textarea
                id={id}
                value={typeof value === "string" ? value : ""}
                placeholder={field.placeholder ?? undefined}
                maxLength={field.validation?.maxLength}
                disabled={disabled}
                rows={4}
                aria-invalid={Boolean(error)}
                aria-describedby={describedBy}
                onChange={(event) => onChange(field.id, event.target.value)}
              />
            ) : null}

            {field.type === "number" || field.type === "amount" ? (
              <div className="relative">
                <Input
                  id={id}
                  type="number"
                  inputMode="decimal"
                  step="any"
                  value={typeof value === "number" ? String(value) : ""}
                  placeholder={field.placeholder ?? (field.type === "amount" ? "0" : undefined)}
                  disabled={disabled}
                  aria-invalid={Boolean(error)}
                  aria-describedby={describedBy}
                  className={cn(
                    field.type === "amount" ? "pr-14" : field.unit ? "pr-20" : undefined,
                  )}
                  onChange={(event) => {
                    const raw = event.target.value;
                    if (raw === "") {
                      onChange(field.id, null);
                      return;
                    }
                    const parsed = Number(raw);
                    if (Number.isFinite(parsed)) onChange(field.id, parsed);
                  }}
                />
                <span className="pointer-events-none absolute right-3.5 top-1/2 -translate-y-1/2 text-[13px] font-semibold text-muted">
                  {field.type === "amount" ? "Ar" : field.unit}
                </span>
              </div>
            ) : null}

            {field.type === "date" ? (
              <Input
                id={id}
                type="date"
                value={typeof value === "string" ? value : ""}
                min={field.validation?.min}
                max={field.validation?.max}
                disabled={disabled}
                aria-invalid={Boolean(error)}
                aria-describedby={describedBy}
                onChange={(event) => onChange(field.id, event.target.value || null)}
              />
            ) : null}

            {field.type === "select" ? (
              <Select
                id={id}
                value={typeof value === "string" ? value : ""}
                disabled={disabled}
                aria-invalid={Boolean(error)}
                aria-describedby={describedBy}
                onChange={(event) => onChange(field.id, event.target.value || null)}
              >
                <option value="">Choisir…</option>
                {field.options.map((option) => (
                  <option key={option} value={option}>
                    {option}
                  </option>
                ))}
              </Select>
            ) : null}

            {errorNode}
            {!error && field.type === "short_text" && field.validation?.minLength ? (
              <p className="text-[12.5px] text-muted">
                {field.validation.minLength} caractères minimum.
              </p>
            ) : null}
            {!error && field.type === "long_text" && field.validation?.minLength ? (
              <p className="text-[12.5px] text-muted">
                {field.validation.minLength} caractères minimum.
              </p>
            ) : null}
          </div>
        );
      })}
    </div>
  );
}
