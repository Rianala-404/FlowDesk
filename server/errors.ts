import type { ZodError } from "zod";
import type { WorkflowIssue } from "../shared/workflow/validate";

export interface ApiErrorOptions {
  fields?: Record<string, string>;
  details?: Record<string, unknown>;
  issues?: WorkflowIssue[];
}

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly fields?: Record<string, string>;
  readonly details?: Record<string, unknown>;
  readonly issues?: WorkflowIssue[];

  constructor(status: number, code: string, message: string, options: ApiErrorOptions = {}) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.fields = options.fields;
    this.details = options.details;
    this.issues = options.issues;
  }
}

export function zodFields(error: ZodError): Record<string, string> {
  const fields: Record<string, string> = {};
  for (const issue of error.issues) {
    const key = issue.path.length > 0 ? issue.path.join(".") : "_";
    if (!fields[key]) fields[key] = issue.message;
  }
  return fields;
}

export function firstZodMessage(error: ZodError): string {
  return error.issues[0]?.message ?? "Données invalides.";
}

export function notFound(message = "Ressource introuvable."): ApiError {
  return new ApiError(404, "NOT_FOUND", message);
}

export function forbidden(
  message = "Vous n’avez pas les droits nécessaires pour cette action.",
): ApiError {
  return new ApiError(403, "FORBIDDEN", message);
}

export function conflict(code: string, message: string): ApiError {
  return new ApiError(409, code, message);
}
