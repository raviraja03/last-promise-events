/**
 * The authenticated caller of a request. Produced by the Authenticator, attached to the request by
 * AuthGuard, read by PermissionGuard and handlers (`@CurrentPrincipal()`).
 */
export interface Principal {
  readonly kind: "staff" | "customer" | "service";
  readonly id: string;
  /** Effective permission keys (ADR-007), already resolved from roles and overrides. */
  readonly permissions: ReadonlySet<string>;
  /** Session ID, for revocation and audit. */
  readonly sessionId?: string;
}

export interface RequestWithPrincipal {
  principal?: Principal;
}
