import { useQuery } from "@tanstack/react-query";
import type { DashboardResponse, NotificationsResponse, TeamResponse } from "@shared/api";
import { apiFetch } from "./api";
import { useAuth } from "./auth";

export interface MetaResponse {
  devMail: boolean;
  emailDelivery: string;
}

export function useMeta() {
  return useQuery({
    queryKey: ["meta"],
    queryFn: () => apiFetch<MetaResponse>("/meta"),
    staleTime: 5 * 60 * 1000,
  });
}

export function useDashboard() {
  const { me } = useAuth();
  return useQuery({
    queryKey: ["dashboard", me?.membership.id],
    queryFn: () => apiFetch<DashboardResponse>("/dashboard"),
    enabled: Boolean(me),
    staleTime: 15_000,
  });
}

export function useNotifications(limit = 30) {
  const { me } = useAuth();
  return useQuery({
    queryKey: ["notifications", me?.membership.id, limit],
    queryFn: () => apiFetch<NotificationsResponse>(`/notifications?limit=${limit}`),
    enabled: Boolean(me),
    staleTime: 15_000,
    refetchInterval: 45_000,
  });
}

export function useTeam() {
  const { me } = useAuth();
  return useQuery({
    queryKey: ["team", me?.membership.id],
    queryFn: () => apiFetch<TeamResponse>("/team"),
    enabled: Boolean(me),
  });
}
