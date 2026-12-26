import { z } from "zod";

export const LIMITS = {
  formFields: 30,
  workflowNodes: 60,
  workflowEdges: 120,
  conditionRules: 8,
  selectOptions: 30,
  attachmentsPerRequest: 10,
  attachmentBytes: 5 * 1024 * 1024,
  orgStorageBytes: 50 * 1024 * 1024,
  orgsProcesses: 40,
  activeRequestsPerRequester: 200,
} as const;

export const idString = z
  .string()
  .min(1)
  .max(40)
  .regex(/^[a-zA-Z0-9_-]+$/, "Identifiant invalide");

export const dateOnlyString = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Date attendue au format AAAA-MM-JJ");

const fieldBase = {
  id: idString,
  label: z.string().trim().min(1, "Le libellé est obligatoire").max(120),
  description: z.string().trim().max(400).optional(),
  required: z.boolean(),
};

const shortTextFieldSchema = z.object({
  ...fieldBase,
  type: z.literal("short_text"),
  placeholder: z.string().max(120).optional(),
  defaultValue: z.string().max(300).optional(),
  validation: z
    .object({
      minLength: z.number().int().min(0).max(300).optional(),
      maxLength: z.number().int().min(1).max(300).optional(),
    })
    .optional(),
});

const longTextFieldSchema = z.object({
  ...fieldBase,
  type: z.literal("long_text"),
  placeholder: z.string().max(160).optional(),
  defaultValue: z.string().max(5000).optional(),
  validation: z
    .object({
      minLength: z.number().int().min(0).max(5000).optional(),
      maxLength: z.number().int().min(1).max(5000).optional(),
    })
    .optional(),
});

const numberFieldSchema = z.object({
  ...fieldBase,
  type: z.literal("number"),
  placeholder: z.string().max(60).optional(),
  defaultValue: z.number().finite().optional(),
  unit: z.string().trim().max(20).optional(),
  validation: z
    .object({
      min: z.number().finite().optional(),
      max: z.number().finite().optional(),
    })
    .optional(),
});

const amountFieldSchema = z.object({
  ...fieldBase,
  type: z.literal("amount"),
  placeholder: z.string().max(60).optional(),
  defaultValue: z.number().finite().optional(),
  validation: z
    .object({
      min: z.number().finite().min(0).optional(),
      max: z.number().finite().min(0).optional(),
    })
    .optional(),
});

const dateFieldSchema = z.object({
  ...fieldBase,
  type: z.literal("date"),
  defaultValue: dateOnlyString.optional(),
  validation: z
    .object({
      min: dateOnlyString.optional(),
      max: dateOnlyString.optional(),
    })
    .optional(),
});

const selectFieldSchema = z.object({
  ...fieldBase,
  type: z.literal("select"),
  options: z
    .array(z.string().trim().min(1, "Option vide").max(80))
    .min(1, "Ajoutez au moins une option")
    .max(LIMITS.selectOptions)
    .refine(
      (options) => new Set(options).size === options.length,
      "Les options doivent être uniques",
    ),
  defaultValue: z.string().max(80).optional(),
});

const checkboxFieldSchema = z.object({
  ...fieldBase,
  type: z.literal("checkbox"),
  defaultValue: z.boolean().optional(),
});

const fileFieldSchema = z.object({
  ...fieldBase,
  type: z.literal("file"),
});

export const formFieldSchema = z.discriminatedUnion("type", [
  shortTextFieldSchema,
  longTextFieldSchema,
  numberFieldSchema,
  amountFieldSchema,
  dateFieldSchema,
  selectFieldSchema,
  checkboxFieldSchema,
  fileFieldSchema,
]);

export const formSchemaSchema = z
  .object({
    fields: z.array(formFieldSchema).max(LIMITS.formFields),
  })
  .superRefine((value, ctx) => {
    const seen = new Set<string>();
    value.fields.forEach((field, index) => {
      if (seen.has(field.id)) {
        ctx.addIssue({
          code: "custom",
          path: ["fields", index, "id"],
          message: "Identifiant de champ en double",
        });
      }
      seen.add(field.id);
      if (field.type === "short_text" || field.type === "long_text") {
        const v = field.validation;
        if (v?.minLength !== undefined && v.maxLength !== undefined && v.minLength > v.maxLength) {
          ctx.addIssue({
            code: "custom",
            path: ["fields", index, "validation"],
            message: "La longueur minimale dépasse la longueur maximale",
          });
        }
      }
      if (field.type === "number" || field.type === "amount") {
        const v = field.validation;
        if (v?.min !== undefined && v.max !== undefined && v.min > v.max) {
          ctx.addIssue({
            code: "custom",
            path: ["fields", index, "validation"],
            message: "Le minimum dépasse le maximum",
          });
        }
      }
      if (field.type === "date") {
        const v = field.validation;
        if (v?.min && v.max && v.min > v.max) {
          ctx.addIssue({
            code: "custom",
            path: ["fields", index, "validation"],
            message: "La date de début dépasse la date de fin",
          });
        }
      }
      if (
        field.type === "select" &&
        field.defaultValue &&
        !field.options.includes(field.defaultValue)
      ) {
        ctx.addIssue({
          code: "custom",
          path: ["fields", index, "defaultValue"],
          message: "La valeur par défaut doit être une des options",
        });
      }
    });
  });

export const assigneeRuleSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("member"), membershipId: z.uuid() }),
  z.object({ type: z.literal("role"), roleId: z.uuid() }),
  z.object({ type: z.literal("requester_manager") }),
]);

export const CONDITION_OPERATORS = [
  "gt",
  "gte",
  "lt",
  "lte",
  "eq",
  "neq",
  "contains",
  "before",
  "after",
  "is_true",
  "is_false",
] as const;

export const conditionOperatorSchema = z.enum(CONDITION_OPERATORS);

export const conditionRuleSchema = z.object({
  id: idString,
  fieldId: idString,
  operator: conditionOperatorSchema,
  value: z.union([z.string().max(500), z.number().finite(), z.boolean()]).optional(),
});

const positionSchema = z.object({
  x: z.number().finite(),
  y: z.number().finite(),
});

const nodeBase = {
  id: idString,
  label: z.string().trim().max(120).optional(),
  position: positionSchema.optional(),
};

export const workflowNodeSchema = z.discriminatedUnion("type", [
  z.object({ ...nodeBase, type: z.literal("start") }),
  z.object({
    ...nodeBase,
    type: z.literal("approval"),
    label: z.string().trim().min(1, "Le libellé de l’étape est obligatoire").max(120),
    description: z.string().trim().max(400).optional(),
    assignee: assigneeRuleSchema,
  }),
  z.object({
    ...nodeBase,
    type: z.literal("condition"),
    rules: z.array(conditionRuleSchema).min(1).max(LIMITS.conditionRules),
  }),
  z.object({ ...nodeBase, type: z.literal("fork") }),
  z.object({ ...nodeBase, type: z.literal("join") }),
  z.object({
    ...nodeBase,
    type: z.literal("end"),
    outcome: z.enum(["approved", "refused"]),
  }),
]);

export const workflowEdgeSchema = z.object({
  id: idString,
  from: idString,
  to: idString,
  branch: z.enum(["yes", "no"]).optional(),
});

export const workflowSchema = z
  .object({
    nodes: z.array(workflowNodeSchema).max(LIMITS.workflowNodes),
    edges: z.array(workflowEdgeSchema).max(LIMITS.workflowEdges),
  })
  .superRefine((value, ctx) => {
    const nodeIds = new Set<string>();
    value.nodes.forEach((node, index) => {
      if (nodeIds.has(node.id)) {
        ctx.addIssue({
          code: "custom",
          path: ["nodes", index, "id"],
          message: "Identifiant d’étape en double",
        });
      }
      nodeIds.add(node.id);
    });
    const edgeIds = new Set<string>();
    value.edges.forEach((edge, index) => {
      if (edgeIds.has(edge.id)) {
        ctx.addIssue({
          code: "custom",
          path: ["edges", index, "id"],
          message: "Identifiant de lien en double",
        });
      }
      edgeIds.add(edge.id);
      if (!nodeIds.has(edge.from) || !nodeIds.has(edge.to)) {
        ctx.addIssue({
          code: "custom",
          path: ["edges", index],
          message: "Ce lien référence une étape inexistante",
        });
      }
    });
  });

export type FormField = z.infer<typeof formFieldSchema>;
export type FieldType = FormField["type"];
export type FormSchema = z.infer<typeof formSchemaSchema>;
export type AssigneeRule = z.infer<typeof assigneeRuleSchema>;
export type ConditionOperator = z.infer<typeof conditionOperatorSchema>;
export type ConditionRule = z.infer<typeof conditionRuleSchema>;
export type WorkflowNode = z.infer<typeof workflowNodeSchema>;
export type WorkflowEdge = z.infer<typeof workflowEdgeSchema>;
export type WorkflowDefinition = z.infer<typeof workflowSchema>;

export type FormValue = string | number | boolean | null;
export type FormAnswers = Record<string, FormValue>;

export const FIELD_TYPES: FieldType[] = [
  "short_text",
  "long_text",
  "number",
  "amount",
  "date",
  "select",
  "checkbox",
  "file",
];
