"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { usePathname, useRouter } from "next/navigation";
import { hasPermission, type Permission, type SessionInfo } from "@estatehub/types";
import { ApiError, api } from "@/lib/api";
import { LoadingBlock, ErrorState } from "@/components/ui/states";

interface SessionContextValue {
  session: SessionInfo;
  can: (permission: Permission) => boolean;
  refresh: () => Promise<void>;
  logout: () => Promise<void>;
  switchOrganization: (organizationId: string) => Promise<void>;
}

const SessionContext = createContext<SessionContextValue | null>(null);

/**
 * Loads the current session from the API (the httpOnly cookie is the source
 * of truth). Unauthenticated visitors are sent to /login.
 */
export function SessionProvider({ children }: { children: ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const [session, setSession] = useState<SessionInfo | null>(null);
  const [error, setError] = useState<unknown>(null);

  const load = useCallback(async () => {
    try {
      setSession(await api.get<SessionInfo>("/auth/me"));
      setError(null);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        router.replace(`/login?next=${encodeURIComponent(pathname)}`);
        return;
      }
      setError(err);
    }
  }, [router, pathname]);

  useEffect(() => {
    void load();
    // Load once per mount; pages call refresh() after changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const value = useMemo<SessionContextValue | null>(() => {
    if (!session) return null;
    return {
      session,
      can: (p) => hasPermission(session.role, p),
      refresh: load,
      logout: async () => {
        await api.post("/auth/logout").catch(() => undefined);
        window.location.href = "/login";
      },
      switchOrganization: async (organizationId) => {
        const next = await api.post<SessionInfo>("/auth/switch-organization", { organizationId });
        setSession(next);
        window.location.href = next.role === "TENANT" ? "/portal/dashboard" : "/dashboard";
      },
    };
  }, [session, load]);

  if (error) return <ErrorState error={error} onRetry={load} className="min-h-screen" />;
  if (!value) return <LoadingBlock label="Loading your workspace…" className="min-h-screen" />;
  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

export function useSession() {
  const ctx = useContext(SessionContext);
  if (!ctx) throw new Error("useSession must be used within SessionProvider");
  return ctx;
}

/** Hides children unless the user holds the permission (the API enforces it regardless). */
export function Can({ permission, children, fallback = null }: { permission: Permission; children: ReactNode; fallback?: ReactNode }) {
  const { can } = useSession();
  return <>{can(permission) ? children : fallback}</>;
}
