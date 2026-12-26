import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useLocation } from "react-router-dom";
import type { AuthSessionResponse, MeResponse } from "@shared/api";
import { ApiError, apiFetch, setApiAuth } from "./api";

const USER_TOKEN_KEY = "flowdesk.user-token";
const SANDBOX_TOKEN_KEY = "flowdesk.sandbox-token";
const SANDBOX_PERSONA_KEY = "flowdesk.sandbox-persona";

export type AuthMode = "user" | "sandbox";
type AuthStatus = "loading" | "ready" | "unauthenticated" | "error";

interface AuthState {
  mode: AuthMode;
  status: AuthStatus;
  me: MeResponse | null;
  error: string | null;
}

interface AuthContextValue {
  mode: AuthMode;
  status: AuthStatus;
  me: MeResponse | null;
  error: string | null;
  login: (session: AuthSessionResponse) => void;
  logout: () => Promise<void>;
  switchPersona: (membershipId: string) => Promise<void>;
  refreshMe: () => Promise<void>;
  retry: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : "Une erreur est survenue.";
}

function isDemoPath(pathname: string): boolean {
  return pathname === "/demo" || pathname.startsWith("/demo/");
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const location = useLocation();
  const queryClient = useQueryClient();
  const mode: AuthMode = isDemoPath(location.pathname) ? "sandbox" : "user";
  const [state, setState] = useState<AuthState>({
    mode,
    status: "loading",
    me: null,
    error: null,
  });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;

    async function init(nextMode: AuthMode): Promise<void> {
      setState((previous) => ({
        mode: nextMode,
        status: "loading",
        me: previous.mode === nextMode ? previous.me : null,
        error: null,
      }));

      if (nextMode === "user") {
        const token = localStorage.getItem(USER_TOKEN_KEY);
        if (!token) {
          setApiAuth(null);
          if (!cancelled) {
            setState({ mode: "user", status: "unauthenticated", me: null, error: null });
          }
          return;
        }
        setApiAuth(token);
        try {
          const me = await apiFetch<MeResponse>("/auth/me");
          if (!cancelled) setState({ mode: "user", status: "ready", me, error: null });
        } catch (error) {
          if (cancelled) return;
          if (error instanceof ApiError && (error.status === 401 || error.status === 403)) {
            localStorage.removeItem(USER_TOKEN_KEY);
            setApiAuth(null);
            setState({ mode: "user", status: "unauthenticated", me: null, error: null });
          } else {
            setState({ mode: "user", status: "error", me: null, error: errorMessage(error) });
          }
        }
        return;
      }

      // Sandbox : on réutilise la session existante ou on en ouvre une nouvelle.
      let token = localStorage.getItem(SANDBOX_TOKEN_KEY);
      let persona = localStorage.getItem(SANDBOX_PERSONA_KEY) ?? undefined;
      try {
        let me: MeResponse | null = null;
        if (token) {
          setApiAuth(token, persona);
          try {
            me = await apiFetch<MeResponse>("/auth/me");
          } catch (error) {
            if (error instanceof ApiError && error.status === 401) {
              localStorage.removeItem(SANDBOX_TOKEN_KEY);
              localStorage.removeItem(SANDBOX_PERSONA_KEY);
              token = null;
              persona = undefined;
            } else {
              throw error;
            }
          }
        }
        if (!token || !me) {
          setApiAuth(null);
          const session = await apiFetch<{ token: string }>("/sandbox/session", { method: "POST" });
          token = session.token;
          localStorage.setItem(SANDBOX_TOKEN_KEY, token);
          localStorage.removeItem(SANDBOX_PERSONA_KEY);
          setApiAuth(token, null);
          me = await apiFetch<MeResponse>("/auth/me");
        }
        if (cancelled) return;
        const activePersona = me.membership.id;
        localStorage.setItem(SANDBOX_PERSONA_KEY, activePersona);
        setApiAuth(token, activePersona);
        setState({ mode: "sandbox", status: "ready", me, error: null });
      } catch (error) {
        if (cancelled) return;
        setState({ mode: "sandbox", status: "error", me: null, error: errorMessage(error) });
      }
    }

    void init(mode);
    return () => {
      cancelled = true;
    };
  }, [mode, attempt]);

  const login = useCallback(
    (session: AuthSessionResponse) => {
      const { token, ...me } = session;
      localStorage.setItem(USER_TOKEN_KEY, token);
      setApiAuth(token, null);
      queryClient.clear();
      setState({ mode: "user", status: "ready", me, error: null });
    },
    [queryClient],
  );

  const logout = useCallback(async () => {
    try {
      await apiFetch("/auth/logout", { method: "POST" });
    } catch {
      // La session locale est quand même effacée.
    }
    localStorage.removeItem(USER_TOKEN_KEY);
    setApiAuth(null);
    queryClient.clear();
    setState({ mode: "user", status: "unauthenticated", me: null, error: null });
  }, [queryClient]);

  const switchPersona = useCallback(
    async (membershipId: string) => {
      if (mode !== "sandbox") return;
      const token = localStorage.getItem(SANDBOX_TOKEN_KEY);
      if (!token) return;
      setState((previous) => ({ ...previous, status: "loading", error: null }));
      try {
        localStorage.setItem(SANDBOX_PERSONA_KEY, membershipId);
        setApiAuth(token, membershipId);
        const me = await apiFetch<MeResponse>("/auth/me");
        localStorage.setItem(SANDBOX_PERSONA_KEY, me.membership.id);
        setApiAuth(token, me.membership.id);
        queryClient.clear();
        setState({ mode: "sandbox", status: "ready", me, error: null });
      } catch (error) {
        setState({ mode: "sandbox", status: "error", me: null, error: errorMessage(error) });
      }
    },
    [mode, queryClient],
  );

  const refreshMe = useCallback(async () => {
    try {
      const me = await apiFetch<MeResponse>("/auth/me");
      setState((previous) => ({ ...previous, status: "ready", me, error: null }));
    } catch {
      // On conserve l'état courant si le rafraîchissement échoue.
    }
  }, []);

  const retry = useCallback(() => setAttempt((value) => value + 1), []);

  const value = useMemo<AuthContextValue>(
    () => ({
      mode,
      status: state.status,
      me: state.status === "ready" || state.status === "loading" ? state.me : null,
      error: state.error,
      login,
      logout,
      switchPersona,
      refreshMe,
      retry,
    }),
    [mode, state.status, state.me, state.error, login, logout, switchPersona, refreshMe, retry],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (!context) throw new Error("useAuth doit être utilisé dans AuthProvider");
  return context;
}

export function useAppBase(): string {
  const { mode } = useAuth();
  return mode === "sandbox" ? "/demo" : "/app";
}
