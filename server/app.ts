import { Hono } from "hono";
import type { ContentfulStatusCode } from "hono/utils/http-status";
import type { AppEnv } from "./auth";
import type { Deps } from "./deps";
import { ApiError } from "./errors";
import { createAuthRoutes, createInvitationPublicRoutes } from "./routes/auth";
import {
  createDashboardRoutes,
  createInternalRoutes,
  createMetaRoutes,
  createNotificationRoutes,
  createSandboxRoutes,
} from "./routes/misc";
import { createProcessRoutes } from "./routes/processes";
import { createRequestRoutes } from "./routes/requests";
import { createTeamRoutes } from "./routes/team";

function isAllowedOrigin(origin: string, appUrl: string): boolean {
  try {
    if (origin === new URL(appUrl).origin) return true;
  } catch {
    // URL d'application invalide : on continue avec les origines locales.
  }
  return /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin);
}

export function createApp(deps: Deps): Hono<AppEnv> {
  const app = new Hono<AppEnv>();

  app.use("*", async (c, next) => {
    const origin = c.req.header("origin");
    if (origin && isAllowedOrigin(origin, deps.config.appUrl)) {
      c.header("Access-Control-Allow-Origin", origin);
      c.header("Vary", "Origin");
      c.header(
        "Access-Control-Allow-Headers",
        "Authorization, Content-Type, X-Sandbox-Persona",
      );
      c.header("Access-Control-Allow-Methods", "GET, POST, PUT, PATCH, DELETE, OPTIONS");
      c.header("Access-Control-Max-Age", "600");
    }
    if (c.req.method === "OPTIONS") {
      return c.body(null, 204);
    }
    await next();
    c.res.headers.set("X-Content-Type-Options", "nosniff");
    c.res.headers.set("Referrer-Policy", "no-referrer");
    c.res.headers.set("X-Frame-Options", "DENY");
    if (!c.res.headers.has("Cache-Control")) {
      c.res.headers.set("Cache-Control", "no-store");
    }
  });

  app.route("/api/auth", createAuthRoutes(deps));
  app.route("/api/invitations", createInvitationPublicRoutes(deps));
  app.route("/api/team", createTeamRoutes(deps));
  app.route("/api/processes", createProcessRoutes(deps));
  app.route("/api/requests", createRequestRoutes(deps));
  app.route("/api/notifications", createNotificationRoutes(deps));
  app.route("/api/dashboard", createDashboardRoutes(deps));
  app.route("/api/sandbox", createSandboxRoutes(deps));
  app.route("/api/internal", createInternalRoutes(deps));
  app.route("/api", createMetaRoutes(deps));

  app.notFound((c) => {
    return c.json(
      { error: { code: "NOT_FOUND", message: "Ressource introuvable." } },
      404,
    );
  });

  app.onError((error, c) => {
    if (error instanceof ApiError) {
      const payload: Record<string, unknown> = {
        code: error.code,
        message: error.message,
      };
      if (error.fields) payload.fields = error.fields;
      if (error.issues) payload.issues = error.issues;
      if (error.details) payload.details = error.details;
      return c.json({ error: payload }, error.status as ContentfulStatusCode);
    }
    console.error("Erreur API non gérée :", error);
    return c.json(
      { error: { code: "INTERNAL_ERROR", message: "Une erreur interne est survenue. Réessayez." } },
      500,
    );
  });

  return app;
}
