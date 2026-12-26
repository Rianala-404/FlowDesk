import { z } from "zod";
import type { AppConfig } from "./env";
import { ApiError, firstZodMessage, zodFields } from "./errors";
import type { AppContext } from "./auth";

export const emailField = z
  .string()
  .trim()
  .max(254, "Adresse e-mail trop longue")
  .transform((value) => value.toLowerCase())
  .refine((value) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value), "Adresse e-mail invalide");

export const nameField = z
  .string()
  .trim()
  .min(2, "Le nom doit contenir au moins 2 caractères")
  .max(80, "Le nom est trop long");

export const passwordField = z
  .string()
  .min(8, "Le mot de passe doit contenir au moins 8 caractères")
  .max(200, "Le mot de passe est trop long");

export async function parseJson<Schema extends z.ZodType>(
  c: AppContext,
  schema: Schema,
): Promise<z.infer<Schema>> {
  let raw: unknown;
  try {
    raw = await c.req.json();
  } catch {
    throw new ApiError(400, "INVALID_JSON", "Le corps de la requête est invalide.");
  }
  const result = schema.safeParse(raw);
  if (!result.success) {
    throw new ApiError(422, "VALIDATION_ERROR", firstZodMessage(result.error), {
      fields: zodFields(result.error),
    });
  }
  return result.data;
}

export function parseWith<Schema extends z.ZodType>(schema: Schema, raw: unknown): z.infer<Schema> {
  const result = schema.safeParse(raw);
  if (!result.success) {
    throw new ApiError(422, "VALIDATION_ERROR", firstZodMessage(result.error), {
      fields: zodFields(result.error),
    });
  }
  return result.data;
}

export function isValidUuid(value: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
}

export function assertUuid(value: string, message = "Identifiant invalide."): string {
  if (!isValidUuid(value)) throw new ApiError(400, "INVALID_ID", message);
  return value;
}

export function toIso(value: string | Date | null | undefined): string | null {
  if (value === null || value === undefined) return null;
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
}

export function appLink(config: AppConfig, path: string): string {
  return `${config.appUrl.replace(/\/+$/, "")}${path}`;
}

export function clientKey(c: AppContext): string {
  return (
    c.req.header("x-forwarded-for")?.split(",")[0]?.trim() ?? c.req.header("x-real-ip") ?? "local"
  );
}

export interface RateLimiter {
  check(key: string, limit: number, windowMs: number): void;
}

export function createRateLimiter(): RateLimiter {
  const buckets = new Map<string, { count: number; resetAt: number }>();
  let lastCleanup = Date.now();
  return {
    check(key, limit, windowMs) {
      const now = Date.now();
      if (now - lastCleanup > 60_000) {
        lastCleanup = now;
        for (const [bucketKey, bucket] of buckets) {
          if (bucket.resetAt <= now) buckets.delete(bucketKey);
        }
      }
      const bucket = buckets.get(key);
      if (!bucket || bucket.resetAt <= now) {
        buckets.set(key, { count: 1, resetAt: now + windowMs });
        return;
      }
      bucket.count += 1;
      if (bucket.count > limit) {
        throw new ApiError(
          429,
          "TOO_MANY_REQUESTS",
          "Trop de tentatives. Réessayez dans quelques minutes.",
        );
      }
    },
  };
}
