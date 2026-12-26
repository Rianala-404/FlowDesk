import {
  AlignLeft,
  ArrowDown,
  ArrowUp,
  Banknote,
  CalendarDays,
  CheckSquare,
  Eye,
  Hash,
  ListFilter,
  Paperclip,
  Plus,
  Trash2,
  Type,
  type LucideIcon,
} from "lucide-react";
import { useMemo, useState } from "react";
import { FIELD_TYPE_LABELS } from "@shared/labels";
import {
  FIELD_TYPES,
  type FieldType,
  type FormField,
  type FormSchema,
  type WorkflowDefinition,
} from "@shared/schemas";
import {
  Badge,
  Button,
  Card,
  ConfirmDialog,
  Dialog,
  DialogContent,
  Field,
  Input,
  Select,
  Switch,
  Textarea,
} from "@/components/ui";
import { cn } from "@/lib/utils";

const TYPE_ICONS: Record<FieldType, LucideIcon> = {
  short_text: Type,
  long_text: AlignLeft,
  number: Hash,
  amount: Banknote,
  date: CalendarDays,
  select: ListFilter,
  checkbox: CheckSquare,
  file: Paperclip,
};

const TYPE_DESCRIPTIONS: Record<FieldType, string> = {
  short_text: "Une ligne de texte : intitulé, nom, référence…",
  long_text: "Un paragraphe pour décrire un besoin ou un motif.",
  number: "Une quantité, un nombre de jours, un seuil…",
  amount: "Un montant en Ariary, avec bornes de validation.",
  date: "Une date au format jour / mois / année.",
  select: "Une liste d’options parmi lesquelles choisir.",
  checkbox: "Une case à cocher : acceptation, confirmation…",
  file: "Un justificatif : PDF, image, document bureautique.",
};

const DEFAULT_LABELS: Record<FieldType, string> = {
  short_text: "Intitulé",
  long_text: "Description",
  number: "Nombre",
  amount: "Montant",
  date: "Date",
  select: "Choix",
  checkbox: "Case à cocher",
  file: "Pièce jointe",
};

function newFieldId(existing: Set<string>): string {
  for (;;) {
    const id = `f_${crypto.randomUUID().replace(/-/g, "").slice(0, 8)}`;
    if (!existing.has(id)) return id;
  }
}

function uniqueLabel(base: string, fields: FormField[]): string {
  const labels = new Set(fields.map((field) => field.label.toLowerCase()));
  if (!labels.has(base.toLowerCase())) return base;
  let index = 2;
  while (labels.has(`${base} ${index}`.toLowerCase())) index += 1;
  return `${base} ${index}`;
}

function createField(type: FieldType, fields: FormField[]): FormField {
  const id = newFieldId(new Set(fields.map((field) => field.id)));
  const label = uniqueLabel(DEFAULT_LABELS[type], fields);
  const base = { id, label, required: false };
  switch (type) {
    case "short_text":
      return { ...base, type, validation: {} };
    case "long_text":
      return { ...base, type, validation: {} };
    case "number":
      return { ...base, type, validation: {} };
    case "amount":
      return { ...base, type, validation: {} };
    case "date":
      return { ...base, type, validation: {} };
    case "select":
      return { ...base, type, options: ["Option 1", "Option 2"] };
    case "checkbox":
      return { ...base, type };
    case "file":
      return { ...base, type };
  }
}

function toOptionalNumber(raw: string): number | undefined {
  if (raw.trim() === "") return undefined;
  const parsed = Number(raw);
  return Number.isFinite(parsed) ? parsed : undefined;
}

function referencedFields(workflow: WorkflowDefinition): Map<string, string[]> {
  const map = new Map<string, string[]>();
  for (const node of workflow.nodes) {
    if (node.type !== "condition") continue;
    for (const rule of node.rules) {
      const list = map.get(rule.fieldId) ?? [];
      const label = node.label?.trim() || "Condition";
      if (!list.includes(label)) list.push(label);
      map.set(rule.fieldId, list);
    }
  }
  return map;
}

function FieldEditor({
  field,
  onChange,
  readOnly,
}: {
  field: FormField;
  onChange: (field: FormField) => void;
  readOnly: boolean;
}) {
  const labelError = field.label.trim().length === 0 ? "Le libellé est obligatoire." : null;
  const duplicateOptions = (() => {
    if (field.type !== "select") return false;
    const trimmed = field.options.map((option) => option.trim());
    return (
      trimmed.some((option) => option.length === 0) || new Set(trimmed).size !== trimmed.length
    );
  })();

  return (
    <div className="space-y-4">
      <Field
        label="Libellé du champ"
        htmlFor="builder-field-label"
        error={labelError ?? undefined}
        required
      >
        <Input
          id="builder-field-label"
          value={field.label}
          disabled={readOnly}
          maxLength={120}
          placeholder="Ex. Montant estimé"
          onChange={(event) => onChange({ ...field, label: event.target.value } as FormField)}
          aria-invalid={Boolean(labelError)}
        />
      </Field>

      <Field
        label="Texte d’aide"
        htmlFor="builder-field-description"
        hint="Affiché sous le libellé pour guider le demandeur. Facultatif."
      >
        <Textarea
          id="builder-field-description"
          value={field.description ?? ""}
          disabled={readOnly}
          maxLength={400}
          rows={2}
          placeholder="Expliquez ce qui est attendu…"
          onChange={(event) =>
            onChange({ ...field, description: event.target.value || undefined } as FormField)
          }
        />
      </Field>

      {field.type !== "file" ? (
        <div className="flex items-start justify-between gap-4 rounded-xl border border-line bg-cream/50 px-4 py-3">
          <div>
            <label
              htmlFor="builder-field-required"
              className="text-[13.5px] font-semibold text-ink"
            >
              Champ obligatoire
            </label>
            <p className="mt-0.5 text-[12.5px] leading-relaxed text-muted">
              {field.type === "checkbox"
                ? "La case devra être cochée pour pouvoir soumettre la demande."
                : "Le demandeur devra renseigner ce champ pour soumettre la demande."}
            </p>
          </div>
          <Switch
            id="builder-field-required"
            checked={field.required}
            disabled={readOnly}
            onCheckedChange={(checked) => onChange({ ...field, required: checked } as FormField)}
          />
        </div>
      ) : null}

      <div className="border-t border-line pt-4">
        <div className="mb-3 text-[11.5px] font-bold uppercase tracking-[0.12em] text-muted">
          Réglages · {FIELD_TYPE_LABELS[field.type]}
        </div>

        {field.type === "short_text" || field.type === "long_text" ? (
          <div className="space-y-4">
            <Field label="Texte indicatif (placeholder)" htmlFor="builder-field-placeholder">
              <Input
                id="builder-field-placeholder"
                value={field.placeholder ?? ""}
                disabled={readOnly}
                maxLength={160}
                placeholder={
                  field.type === "short_text"
                    ? "Ex. Ordinateur portable"
                    : "Ex. Expliquez le besoin…"
                }
                onChange={(event) =>
                  onChange({ ...field, placeholder: event.target.value || undefined })
                }
              />
            </Field>
            <Field label="Valeur par défaut" htmlFor="builder-field-default">
              {field.type === "short_text" ? (
                <Input
                  id="builder-field-default"
                  value={field.defaultValue ?? ""}
                  disabled={readOnly}
                  maxLength={300}
                  onChange={(event) =>
                    onChange({ ...field, defaultValue: event.target.value || undefined })
                  }
                />
              ) : (
                <Textarea
                  id="builder-field-default"
                  value={field.defaultValue ?? ""}
                  disabled={readOnly}
                  maxLength={5000}
                  rows={2}
                  onChange={(event) =>
                    onChange({ ...field, defaultValue: event.target.value || undefined })
                  }
                />
              )}
            </Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Longueur minimale" htmlFor="builder-field-minlen">
                <Input
                  id="builder-field-minlen"
                  type="number"
                  min={0}
                  disabled={readOnly}
                  value={field.validation?.minLength ?? ""}
                  onChange={(event) =>
                    onChange({
                      ...field,
                      validation: {
                        ...field.validation,
                        minLength: toOptionalNumber(event.target.value),
                      },
                    })
                  }
                />
              </Field>
              <Field label="Longueur maximale" htmlFor="builder-field-maxlen">
                <Input
                  id="builder-field-maxlen"
                  type="number"
                  min={1}
                  disabled={readOnly}
                  value={field.validation?.maxLength ?? ""}
                  onChange={(event) =>
                    onChange({
                      ...field,
                      validation: {
                        ...field.validation,
                        maxLength: toOptionalNumber(event.target.value),
                      },
                    })
                  }
                />
              </Field>
            </div>
          </div>
        ) : null}

        {field.type === "number" || field.type === "amount" ? (
          <div className="space-y-4">
            <Field label="Texte indicatif (placeholder)" htmlFor="builder-field-placeholder">
              <Input
                id="builder-field-placeholder"
                value={field.placeholder ?? ""}
                disabled={readOnly}
                maxLength={60}
                placeholder={field.type === "amount" ? "0" : "Ex. 3"}
                onChange={(event) =>
                  onChange({ ...field, placeholder: event.target.value || undefined })
                }
              />
            </Field>
            {field.type === "number" ? (
              <Field
                label="Unité affichée"
                htmlFor="builder-field-unit"
                hint="Facultatif : jours, heures, unités…"
              >
                <Input
                  id="builder-field-unit"
                  value={field.unit ?? ""}
                  disabled={readOnly}
                  maxLength={20}
                  placeholder="jours"
                  onChange={(event) =>
                    onChange({ ...field, unit: event.target.value || undefined })
                  }
                />
              </Field>
            ) : null}
            <div className="grid grid-cols-3 gap-3">
              <Field label="Valeur par défaut" htmlFor="builder-field-default">
                <Input
                  id="builder-field-default"
                  type="number"
                  step="any"
                  disabled={readOnly}
                  value={field.defaultValue ?? ""}
                  onChange={(event) =>
                    onChange({ ...field, defaultValue: toOptionalNumber(event.target.value) })
                  }
                />
              </Field>
              <Field label="Minimum" htmlFor="builder-field-min">
                <Input
                  id="builder-field-min"
                  type="number"
                  step="any"
                  min={field.type === "amount" ? 0 : undefined}
                  disabled={readOnly}
                  value={field.validation?.min ?? ""}
                  onChange={(event) =>
                    onChange({
                      ...field,
                      validation: {
                        ...field.validation,
                        min: toOptionalNumber(event.target.value),
                      },
                    })
                  }
                />
              </Field>
              <Field label="Maximum" htmlFor="builder-field-max">
                <Input
                  id="builder-field-max"
                  type="number"
                  step="any"
                  min={field.type === "amount" ? 0 : undefined}
                  disabled={readOnly}
                  value={field.validation?.max ?? ""}
                  onChange={(event) =>
                    onChange({
                      ...field,
                      validation: {
                        ...field.validation,
                        max: toOptionalNumber(event.target.value),
                      },
                    })
                  }
                />
              </Field>
            </div>
          </div>
        ) : null}

        {field.type === "date" ? (
          <div className="grid gap-3 sm:grid-cols-3">
            <Field label="Valeur par défaut" htmlFor="builder-field-default">
              <Input
                id="builder-field-default"
                type="date"
                disabled={readOnly}
                value={field.defaultValue ?? ""}
                onChange={(event) =>
                  onChange({ ...field, defaultValue: event.target.value || undefined })
                }
              />
            </Field>
            <Field label="Date minimale" htmlFor="builder-field-min">
              <Input
                id="builder-field-min"
                type="date"
                disabled={readOnly}
                value={field.validation?.min ?? ""}
                onChange={(event) =>
                  onChange({
                    ...field,
                    validation: { ...field.validation, min: event.target.value || undefined },
                  })
                }
              />
            </Field>
            <Field label="Date maximale" htmlFor="builder-field-max">
              <Input
                id="builder-field-max"
                type="date"
                disabled={readOnly}
                value={field.validation?.max ?? ""}
                onChange={(event) =>
                  onChange({
                    ...field,
                    validation: { ...field.validation, max: event.target.value || undefined },
                  })
                }
              />
            </Field>
          </div>
        ) : null}

        {field.type === "select" ? (
          <div className="space-y-4">
            <div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-[13.5px] font-semibold text-ink">Options proposées</span>
                <span className="text-[12px] text-muted">{field.options.length} / 30</span>
              </div>
              <p className="mt-0.5 text-[12.5px] text-muted">
                Chaque option doit être unique et non vide.
              </p>
              {duplicateOptions ? (
                <p className="mt-1.5 text-[12.5px] font-medium text-brick-600" role="alert">
                  Complétez les options vides et supprimez les doublons.
                </p>
              ) : null}
              <div className="mt-2.5 space-y-2">
                {field.options.map((option, index) => (
                  <div key={index} className="flex items-center gap-2">
                    <Input
                      value={option}
                      disabled={readOnly}
                      maxLength={80}
                      aria-label={`Option ${index + 1}`}
                      placeholder={`Option ${index + 1}`}
                      onChange={(event) => {
                        const next = field.options.map((item, position) =>
                          position === index ? event.target.value : item,
                        );
                        const keepDefault = field.defaultValue && next.includes(field.defaultValue);
                        onChange({
                          ...field,
                          options: next,
                          defaultValue: keepDefault ? field.defaultValue : undefined,
                        });
                      }}
                    />
                    <button
                      type="button"
                      disabled={readOnly || field.options.length <= 1}
                      onClick={() => {
                        const next = field.options.filter((_, position) => position !== index);
                        const keepDefault = field.defaultValue && next.includes(field.defaultValue);
                        onChange({
                          ...field,
                          options: next,
                          defaultValue: keepDefault ? field.defaultValue : undefined,
                        });
                      }}
                      className="flex size-9 shrink-0 items-center justify-center rounded-lg text-muted transition hover:bg-brick-50 hover:text-brick-600 disabled:pointer-events-none disabled:opacity-35"
                      aria-label={`Supprimer l’option ${index + 1}`}
                    >
                      <Trash2 className="size-4" aria-hidden />
                    </button>
                  </div>
                ))}
              </div>
              <Button
                variant="secondary"
                size="sm"
                icon={Plus}
                className="mt-2.5"
                disabled={readOnly || field.options.length >= 30}
                onClick={() =>
                  onChange({
                    ...field,
                    options: [...field.options, `Option ${field.options.length + 1}`],
                  })
                }
              >
                Ajouter une option
              </Button>
            </div>
            <Field label="Valeur par défaut" htmlFor="builder-field-default">
              <Select
                id="builder-field-default"
                disabled={readOnly}
                value={field.defaultValue ?? ""}
                onChange={(event) =>
                  onChange({ ...field, defaultValue: event.target.value || undefined })
                }
              >
                <option value="">Aucune valeur par défaut</option>
                {field.options
                  .filter((option) => option.trim().length > 0)
                  .map((option, index) => (
                    <option key={`${option}-${index}`} value={option}>
                      {option}
                    </option>
                  ))}
              </Select>
            </Field>
          </div>
        ) : null}

        {field.type === "checkbox" ? (
          <div className="flex items-start justify-between gap-4 rounded-xl border border-line bg-cream/50 px-4 py-3">
            <div>
              <label
                htmlFor="builder-field-default-check"
                className="text-[13.5px] font-semibold text-ink"
              >
                Coché par défaut
              </label>
              <p className="mt-0.5 text-[12.5px] leading-relaxed text-muted">
                La case apparaît déjà cochée à l’ouverture du formulaire.
              </p>
            </div>
            <Switch
              id="builder-field-default-check"
              checked={field.defaultValue === true}
              disabled={readOnly}
              onCheckedChange={(checked) =>
                onChange({ ...field, defaultValue: checked ? true : undefined })
              }
            />
          </div>
        ) : null}

        {field.type === "file" ? (
          <div className="rounded-xl border border-dashed border-line-strong bg-cream/60 px-4 py-3.5 text-[13px] leading-relaxed text-muted">
            Le demandeur pourra joindre un fichier (PDF, PNG, JPEG, WebP, Word, Excel, CSV ou TXT, 5
            Mo maximum). Ce champ est toujours facultatif techniquement, mais peut être rendu
            obligatoire ci-dessus. Les pièces jointes ne peuvent pas servir dans une condition.
          </div>
        ) : null}
      </div>
    </div>
  );
}

export interface FormBuilderProps {
  formSchema: FormSchema;
  workflow: WorkflowDefinition;
  onChange: (schema: FormSchema) => void;
  readOnly?: boolean;
}

export function FormBuilder({
  formSchema,
  workflow,
  onChange,
  readOnly = false,
}: FormBuilderProps) {
  const [selectedId, setSelectedId] = useState<string | null>(formSchema.fields[0]?.id ?? null);
  const [addOpen, setAddOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const fields = formSchema.fields;
  const selected = fields.find((field) => field.id === selectedId) ?? fields[0] ?? null;
  const references = useMemo(() => referencedFields(workflow), [workflow]);
  const selectedReferences = selected ? (references.get(selected.id) ?? []) : [];

  function updateField(updated: FormField) {
    onChange({
      fields: fields.map((field) => (field.id === updated.id ? updated : field)),
    });
  }

  function moveField(index: number, direction: -1 | 1) {
    const target = index + direction;
    if (target < 0 || target >= fields.length) return;
    const next = [...fields];
    const temp = next[index]!;
    next[index] = next[target]!;
    next[target] = temp;
    onChange({ fields: next });
  }

  function addField(type: FieldType) {
    const field = createField(type, fields);
    onChange({ fields: [...fields, field] });
    setSelectedId(field.id);
    setAddOpen(false);
  }

  function deleteField() {
    if (!selected) return;
    const next = fields.filter((field) => field.id !== selected.id);
    onChange({ fields: next });
    setSelectedId(next[0]?.id ?? null);
    setDeleteOpen(false);
  }

  return (
    <div className="grid gap-5 lg:grid-cols-[minmax(0,340px)_minmax(0,1fr)]">
      <div className="space-y-3">
        <Card className="overflow-hidden">
          <div className="flex items-center justify-between gap-2 border-b border-line px-4 py-3">
            <div>
              <h2 className="text-[14px] font-bold text-ink">Champs du formulaire</h2>
              <p className="text-[12px] text-muted">
                {fields.length} champ{fields.length > 1 ? "s" : ""}
                {fields.length < 2 ? "" : " · ordre d’affichage"}
              </p>
            </div>
            {!readOnly ? (
              <Button variant="secondary" size="sm" icon={Plus} onClick={() => setAddOpen(true)}>
                Ajouter
              </Button>
            ) : null}
          </div>

          {fields.length === 0 ? (
            <div className="px-4 py-8 text-center">
              <p className="text-[13px] leading-relaxed text-muted">
                Aucun champ pour le moment. Ajoutez un premier champ pour construire votre
                formulaire.
              </p>
              {!readOnly ? (
                <Button
                  variant="secondary"
                  size="sm"
                  icon={Plus}
                  className="mt-3"
                  onClick={() => setAddOpen(true)}
                >
                  Ajouter un champ
                </Button>
              ) : null}
            </div>
          ) : (
            <ul className="space-y-1 p-2">
              {fields.map((field, index) => {
                const Icon = TYPE_ICONS[field.type];
                const active = selected?.id === field.id;
                const used = references.has(field.id);
                return (
                  <li
                    key={field.id}
                    className={cn(
                      "flex items-center gap-1 rounded-xl border px-1.5 py-1.5 transition",
                      active
                        ? "border-forest-300 bg-forest-50/80 shadow-[0_1px_2px_rgba(22,36,29,0.05)]"
                        : "border-transparent hover:bg-cream/80",
                    )}
                  >
                    <button
                      type="button"
                      onClick={() => setSelectedId(field.id)}
                      aria-current={active ? "true" : undefined}
                      className="flex min-w-0 flex-1 items-center gap-2.5 rounded-lg px-2 py-1.5 text-left"
                    >
                      <span
                        className={cn(
                          "flex size-8 shrink-0 items-center justify-center rounded-lg",
                          active
                            ? "bg-forest-700 text-cream"
                            : "bg-cream text-ink-soft ring-1 ring-inset ring-line",
                        )}
                      >
                        <Icon className="size-4" aria-hidden />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="flex items-center gap-1.5">
                          <span className="truncate text-[13px] font-bold text-ink">
                            {field.label.trim() || "Sans libellé"}
                          </span>
                          {field.required ? (
                            <span
                              className="text-brick-500"
                              title="Obligatoire"
                              aria-label="Obligatoire"
                            >
                              *
                            </span>
                          ) : null}
                        </span>
                        <span className="mt-0.5 flex items-center gap-1.5 text-[11.5px] text-muted">
                          {FIELD_TYPE_LABELS[field.type]}
                          {used ? (
                            <span className="inline-flex items-center gap-1 rounded bg-ochre-100 px-1.5 py-px text-[10px] font-bold text-ochre-700">
                              condition
                            </span>
                          ) : null}
                        </span>
                      </span>
                    </button>
                    {!readOnly ? (
                      <span className="flex shrink-0 flex-col">
                        <button
                          type="button"
                          onClick={() => moveField(index, -1)}
                          disabled={index === 0 || fields.length < 2}
                          className="flex size-5 items-center justify-center rounded text-muted transition hover:bg-ink/5 hover:text-ink disabled:pointer-events-none disabled:opacity-25"
                          aria-label={`Monter ${field.label || `le champ ${index + 1}`}`}
                        >
                          <ArrowUp className="size-3" aria-hidden />
                        </button>
                        <button
                          type="button"
                          onClick={() => moveField(index, 1)}
                          disabled={index === fields.length - 1 || fields.length < 2}
                          className="flex size-5 items-center justify-center rounded text-muted transition hover:bg-ink/5 hover:text-ink disabled:pointer-events-none disabled:opacity-25"
                          aria-label={`Descendre ${field.label || `le champ ${index + 1}`}`}
                        >
                          <ArrowDown className="size-3" aria-hidden />
                        </button>
                      </span>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          )}
        </Card>

        <div className="rounded-2xl border border-dashed border-line-strong bg-cream/50 px-4 py-3.5 text-[12.5px] leading-relaxed text-muted">
          <p className="inline-flex items-center gap-1.5 font-semibold text-ink-soft">
            <Eye className="size-3.5" aria-hidden />
            Bon à savoir
          </p>
          <p className="mt-1">
            Chaque champ ajouté devient disponible dans les conditions du circuit (sauf les pièces
            jointes). L’ordre de la liste est l’ordre d’affichage dans le formulaire.
          </p>
        </div>
      </div>

      <Card className="p-5 sm:p-6">
        {selected ? (
          <>
            <div className="mb-5 flex flex-wrap items-center justify-between gap-2 border-b border-line pb-4">
              <div className="flex items-center gap-2.5">
                <span className="flex size-9 items-center justify-center rounded-xl bg-forest-50 text-forest-700">
                  {(() => {
                    const Icon = TYPE_ICONS[selected.type];
                    return <Icon className="size-4.5" aria-hidden />;
                  })()}
                </span>
                <div>
                  <h2 className="text-[14px] font-bold leading-tight text-ink">
                    Modifier le champ
                  </h2>
                  <p className="text-[12px] text-muted">{FIELD_TYPE_LABELS[selected.type]}</p>
                </div>
              </div>
              <Badge tone="outline">
                Position {fields.findIndex((field) => field.id === selected.id) + 1} /{" "}
                {fields.length}
              </Badge>
            </div>

            <FieldEditor field={selected} onChange={updateField} readOnly={readOnly} />

            {selectedReferences.length > 0 ? (
              <div className="mt-5 rounded-xl border border-ochre-200 bg-ochre-50/70 px-3.5 py-3 text-[12.5px] leading-relaxed text-ochre-700">
                Ce champ est utilisé par une condition du circuit
                {selectedReferences.length > 1 ? " (plusieurs conditions)" : ""} : «{" "}
                {selectedReferences.join(" », « ")} ». Si vous le supprimez, pensez à mettre à jour
                la condition.
              </div>
            ) : null}

            {!readOnly ? (
              <div className="mt-6 flex items-center justify-between gap-3 border-t border-line pt-4">
                <p className="text-[12px] leading-relaxed text-muted">
                  {selectedReferences.length > 0
                    ? "Supprimez d’abord la condition qui utilise ce champ."
                    : "La suppression retire le champ du brouillon actuel."}
                </p>
                <Button
                  variant="danger-ghost"
                  size="sm"
                  icon={Trash2}
                  disabled={selectedReferences.length > 0}
                  onClick={() => setDeleteOpen(true)}
                >
                  Supprimer le champ
                </Button>
              </div>
            ) : null}
          </>
        ) : (
          <div className="flex min-h-[320px] flex-col items-center justify-center rounded-xl border border-dashed border-line bg-cream/40 px-6 py-10 text-center">
            <span className="flex size-12 items-center justify-center rounded-2xl bg-forest-50 text-forest-700 ring-1 ring-inset ring-forest-100">
              <ListFilter className="size-5" aria-hidden />
            </span>
            <h3 className="mt-4 font-display text-xl font-semibold text-ink">
              Construisez votre formulaire
            </h3>
            <p className="mt-1.5 max-w-sm text-[13px] leading-relaxed text-muted">
              Ajoutez des champs depuis la liste de gauche, puis réglez pour chacun son libellé, son
              aide, son caractère obligatoire et ses bornes de validation.
            </p>
            {!readOnly ? (
              <Button
                variant="secondary"
                icon={Plus}
                className="mt-4"
                onClick={() => setAddOpen(true)}
              >
                Ajouter un champ
              </Button>
            ) : null}
          </div>
        )}
      </Card>

      {addOpen ? (
        <Dialog open={addOpen} onOpenChange={setAddOpen}>
          <DialogContent
            title="Ajouter un champ"
            description="Choisissez le type de champ à ajouter. Vous pourrez le configurer juste après."
            size="lg"
          >
            <div className="grid gap-2.5 sm:grid-cols-2">
              {FIELD_TYPES.map((type) => {
                const Icon = TYPE_ICONS[type];
                return (
                  <button
                    key={type}
                    type="button"
                    onClick={() => addField(type)}
                    className="group flex items-start gap-3 rounded-xl border border-line bg-cream/40 px-3.5 py-3 text-left transition hover:border-forest-300 hover:bg-forest-50/60"
                  >
                    <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-surface text-forest-700 ring-1 ring-inset ring-line transition group-hover:bg-forest-700 group-hover:text-cream group-hover:ring-forest-700">
                      <Icon className="size-4" aria-hidden />
                    </span>
                    <span className="min-w-0">
                      <span className="block text-[13.5px] font-bold text-ink">
                        {FIELD_TYPE_LABELS[type]}
                      </span>
                      <span className="mt-0.5 block text-[12px] leading-snug text-muted">
                        {TYPE_DESCRIPTIONS[type]}
                      </span>
                    </span>
                  </button>
                );
              })}
            </div>
          </DialogContent>
        </Dialog>
      ) : null}

      <ConfirmDialog
        open={deleteOpen}
        onOpenChange={setDeleteOpen}
        tone="danger"
        title={selected ? `Supprimer le champ « ${selected.label || "Sans libellé"} » ?` : ""}
        description="Le champ et ses réglages seront retirés du formulaire. Les demandes déjà soumises avec une version publiée ne sont pas affectées."
        confirmLabel="Supprimer le champ"
        onConfirm={deleteField}
      />
    </div>
  );
}
