import type { Permission, Role } from "@estatehub/types";

declare global {
  namespace Express {
    interface AuthState {
      userId: string;
      sessionId: string;
      isSuperAdmin: boolean;
      activeOrganizationId: string | null;
    }

    /** Organization access context – built by `requireOrganization`. */
    interface AccessContext {
      userId: string;
      organizationId: string;
      role: Role;
      permissions: readonly Permission[];
      /** null = all properties in the organization; otherwise the allowed property ids. */
      propertyIds: string[] | null;
      /** Tenant record of the current user (TENANT role only). */
      tenantId: string | null;
      ipAddress: string | null;
      userAgent: string | null;
    }

    interface Request {
      auth?: AuthState;
      ctx?: AccessContext;
    }
  }
}

export {};
