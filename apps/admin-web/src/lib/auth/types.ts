import type { AuthMode } from "../env";

/** The signed-in staff member, as the admin UI needs it. Never contains tokens or secrets. */
export type StaffSession = {
  /** How this session was established. `development-placeholder` is NOT authentication. */
  mode: AuthMode;
  user: {
    id: string;
    name: string;
    email: string;
    roleLabel: string;
  };
  /**
   * Effective permission keys from apps/api (ADR-007 format `<module>.<resource?>.<action>`). Used only to
   * shape the UI (ADR-002 §4); every action is enforced again by apps/api.
   */
  permissions: readonly string[];
  /** Super Admin holds every permission by its flag (ADR-007), including ones not yet registered. */
  isSuperAdmin: boolean;
  roleKeys: readonly string[];
};

/**
 * One implementation per auth mode. The real implementation (`api`) delegates every decision to apps/api
 * (ADR-006); the development placeholder exists only for building screens locally.
 */
export interface AuthProvider {
  readonly mode: AuthMode;
  /** Reads and verifies the session cookie. Returns null when there is no valid session. */
  getSession(cookieValue: string | undefined): Promise<StaffSession | null>;
}
