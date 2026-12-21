/**
 * The authenticated caller of a request. Produced by the Authenticator (auth module), attached to the
 * request by AuthGuard, read by PermissionGuard, services and handlers (`@CurrentPrincipal()`).
 * Lives in common/ so the auth and rbac modules can both use it without importing each other.
 */
export interface Principal {
  readonly kind: "staff" | "customer" | "service";
  readonly id: string;
  /** Session ID, for revocation and audit. */
  readonly sessionId?: string;
  /** Effective permission keys (ADR-007): held at some scope and not explicitly denied globally. */
  readonly permissions: ReadonlySet<string>;
  readonly isSuperAdmin: boolean;
  readonly roleKeys: readonly string[];
  /** The rbac module's resolved grant set, used for scope checks. Opaque outside rbac. */
  readonly authz?: unknown;
}

export interface RequestWithPrincipal {
  principal?: Principal;
}
