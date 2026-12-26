import type { WorkflowIssue } from "@shared/workflow/validate";

const API_ROOT = (import.meta.env.VITE_API_URL ?? "/api").replace(/\/+$/, "");

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly fields?: Record<string, string>;
  readonly issues?: WorkflowIssue[];

  constructor(
    status: number,
    code: string,
    message: string,
    fields?: Record<string, string>,
    issues?: WorkflowIssue[],
  ) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.fields = fields;
    this.issues = issues;
  }
}

let authToken: string | null = null;
let personaId: string | null = null;

export function setApiAuth(token: string | null, persona?: string | null): void {
  authToken = token;
  personaId = persona ?? null;
}

export function getApiAuth(): { token: string | null; personaId: string | null } {
  return { token: authToken, personaId };
}

function authHeaders(): Record<string, string> {
  const headers: Record<string, string> = {};
  if (authToken) headers.Authorization = `Bearer ${authToken}`;
  if (personaId) headers["X-Sandbox-Persona"] = personaId;
  return headers;
}

interface ErrorPayload {
  error?: {
    code?: string;
    message?: string;
    fields?: Record<string, string>;
    issues?: WorkflowIssue[];
  };
}

async function parseError(response: Response): Promise<ApiError> {
  let payload: ErrorPayload | null;
  try {
    payload = (await response.json()) as ErrorPayload;
  } catch {
    payload = null;
  }
  return new ApiError(
    response.status,
    payload?.error?.code ?? "UNKNOWN_ERROR",
    payload?.error?.message ?? "Une erreur est survenue. Réessayez.",
    payload?.error?.fields,
    payload?.error?.issues,
  );
}

export interface FetchOptions {
  method?: string;
  body?: unknown;
  formData?: FormData;
  signal?: AbortSignal;
}

export async function apiFetch<T>(path: string, options: FetchOptions = {}): Promise<T> {
  const headers = authHeaders();
  let body: BodyInit | undefined;
  if (options.formData) {
    body = options.formData;
  } else if (options.body !== undefined) {
    headers["Content-Type"] = "application/json";
    body = JSON.stringify(options.body);
  }
  let response: Response;
  try {
    response = await fetch(`${API_ROOT}${path}`, {
      method: options.method ?? "GET",
      headers,
      body,
      signal: options.signal,
    });
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") throw error;
    throw new ApiError(
      0,
      "NETWORK_ERROR",
      "Connexion impossible. Vérifiez votre réseau puis réessayez.",
    );
  }
  if (!response.ok) throw await parseError(response);
  if (response.status === 204) return undefined as T;
  const text = await response.text();
  if (!text) return undefined as T;
  return JSON.parse(text) as T;
}

export async function apiDownload(path: string, fallbackName: string): Promise<void> {
  let response: Response;
  try {
    response = await fetch(`${API_ROOT}${path}`, { headers: authHeaders() });
  } catch {
    throw new ApiError(0, "NETWORK_ERROR", "Téléchargement impossible. Vérifiez votre connexion.");
  }
  if (!response.ok) throw await parseError(response);
  const blob = await response.blob();
  const disposition = response.headers.get("content-disposition") ?? "";
  const match = /filename\*=UTF-8''([^;]+)/i.exec(disposition);
  const fileName = match ? decodeURIComponent(match[1]!) : fallbackName;
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

export function buildQuery(params: Record<string, string | number | undefined | null>): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === null || value === "") continue;
    search.set(key, String(value));
  }
  const result = search.toString();
  return result ? `?${result}` : "";
}
