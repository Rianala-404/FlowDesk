import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Suspense, lazy, useEffect } from "react";
import { BrowserRouter, Route, Routes, useLocation } from "react-router-dom";
import { AppShell, RequireUser, SandboxGate } from "@/components/AppShell";
import { FullScreenLoader } from "@/components/ui";
import { ApiError } from "@/lib/api";
import { AuthProvider } from "@/lib/auth";

const LandingPage = lazy(() =>
  import("@/pages/Landing").then((module) => ({ default: module.LandingPage })),
);
const DevMailPage = lazy(() =>
  import("@/pages/DevMailPage").then((module) => ({ default: module.DevMailPage })),
);
const NotFoundPage = lazy(() =>
  import("@/pages/NotFoundPage").then((module) => ({ default: module.NotFoundPage })),
);
const LoginPage = lazy(() =>
  import("@/pages/auth/AuthPages").then((module) => ({ default: module.LoginPage })),
);
const SignupPage = lazy(() =>
  import("@/pages/auth/AuthPages").then((module) => ({ default: module.SignupPage })),
);
const VerifyEmailPage = lazy(() =>
  import("@/pages/auth/AuthPages").then((module) => ({ default: module.VerifyEmailPage })),
);
const ForgotPasswordPage = lazy(() =>
  import("@/pages/auth/AuthPages").then((module) => ({ default: module.ForgotPasswordPage })),
);
const ResetPasswordPage = lazy(() =>
  import("@/pages/auth/AuthPages").then((module) => ({ default: module.ResetPasswordPage })),
);
const InvitationPage = lazy(() =>
  import("@/pages/auth/AuthPages").then((module) => ({ default: module.InvitationPage })),
);
const DashboardPage = lazy(() =>
  import("@/pages/app/DashboardPage").then((module) => ({ default: module.DashboardPage })),
);
const RequestsPage = lazy(() =>
  import("@/pages/app/RequestsPage").then((module) => ({ default: module.RequestsPage })),
);
const NewRequestChoosePage = lazy(() =>
  import("@/pages/app/NewRequestPage").then((module) => ({ default: module.NewRequestChoosePage })),
);
const NewRequestFormPage = lazy(() =>
  import("@/pages/app/NewRequestPage").then((module) => ({ default: module.NewRequestFormPage })),
);
const RequestDetailPage = lazy(() =>
  import("@/pages/app/RequestDetailPage").then((module) => ({ default: module.RequestDetailPage })),
);
const DraftEditPage = lazy(() =>
  import("@/pages/app/DraftEditPage").then((module) => ({ default: module.DraftEditPage })),
);
const ProcessesPage = lazy(() =>
  import("@/pages/app/ProcessesPage").then((module) => ({ default: module.ProcessesPage })),
);
const ProcessBuilderPage = lazy(() =>
  import("@/pages/app/ProcessBuilderPage").then((module) => ({
    default: module.ProcessBuilderPage,
  })),
);
const TeamPage = lazy(() =>
  import("@/pages/app/TeamPage").then((module) => ({ default: module.TeamPage })),
);
const NotificationsPage = lazy(() =>
  import("@/pages/app/NotificationsPage").then((module) => ({ default: module.NotificationsPage })),
);
const AccountPage = lazy(() =>
  import("@/pages/app/AccountPage").then((module) => ({ default: module.AccountPage })),
);

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 15_000,
      refetchOnWindowFocus: false,
      retry: (failureCount, error) => {
        if (error instanceof ApiError && error.status >= 400 && error.status < 500) return false;
        return failureCount < 1;
      },
    },
  },
});

const appRoutes = [
  { index: true, element: <DashboardPage /> },
  { path: "demandes", element: <RequestsPage /> },
  { path: "demandes/nouvelle", element: <NewRequestChoosePage /> },
  { path: "demandes/nouvelle/:processId", element: <NewRequestFormPage /> },
  { path: "demandes/:id", element: <RequestDetailPage /> },
  { path: "demandes/:id/modifier", element: <DraftEditPage /> },
  { path: "processus", element: <ProcessesPage /> },
  { path: "processus/:id", element: <ProcessBuilderPage /> },
  { path: "equipe", element: <TeamPage /> },
  { path: "notifications", element: <NotificationsPage /> },
  { path: "compte", element: <AccountPage /> },
];

function ScrollToTop() {
  const { pathname } = useLocation();
  useEffect(() => {
    window.scrollTo({ top: 0, behavior: "instant" as ScrollBehavior });
  }, [pathname]);
  return null;
}

function AppRoutes() {
  return (
    <Routes>
      <Route path="/" element={<LandingPage />} />
      <Route path="/connexion" element={<LoginPage />} />
      <Route path="/inscription" element={<SignupPage />} />
      <Route path="/verifier-email" element={<VerifyEmailPage />} />
      <Route path="/mot-de-passe-oublie" element={<ForgotPasswordPage />} />
      <Route path="/reinitialiser-mot-de-passe" element={<ResetPasswordPage />} />
      <Route path="/invitation/:token" element={<InvitationPage />} />
      <Route path="/dev/mail" element={<DevMailPage />} />

      <Route
        path="/app"
        element={
          <RequireUser>
            <AppShell />
          </RequireUser>
        }
      >
        {appRoutes.map((route) =>
          route.index ? (
            <Route key="app-index" index element={route.element} />
          ) : (
            <Route key={route.path} path={route.path} element={route.element} />
          ),
        )}
      </Route>

      <Route
        path="/demo"
        element={
          <SandboxGate>
            <AppShell />
          </SandboxGate>
        }
      >
        {appRoutes.map((route) =>
          route.index ? (
            <Route key="demo-index" index element={route.element} />
          ) : (
            <Route key={route.path} path={route.path} element={route.element} />
          ),
        )}
      </Route>

      <Route path="*" element={<NotFoundPage />} />
    </Routes>
  );
}

export default function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <AuthProvider>
          <ScrollToTop />
          <Suspense fallback={<FullScreenLoader label="Chargement de FlowDesk…" />}>
            <AppRoutes />
          </Suspense>
        </AuthProvider>
      </BrowserRouter>
    </QueryClientProvider>
  );
}
