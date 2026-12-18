# ADR-007 — RBAC precedence and scopes

**Status:** Proposed · **Date:** 2026-12-18 · **Decision needed:** D9

## Context

**Nothing in the repository implements staff RBAC.**

- **Admin.** The admin is one env identity (`ADMIN_EMAIL`). Any valid admin cookie can do everything: enquiry management, vendor verification, review moderation, and reading private verification documents.
- **Existing authorisation.** The only authorisation is **vendor business membership** (`OWNER`, `MANAGER`, `STAFF`, ranked; `src/server/authz.ts`) plus ownership checks (`consumerUserId === auth.user.id`). This is R2 marketplace authorisation and does not apply to staff.
- **Mandatory R1 requirements** (PRD §7, ADM-03..11, TRD §8, Milestones §5):
  - 10 editable role templates
  - module, resource and action permissions
  - scopes: global, department, city, event, assigned lead, owned record
  - deny by default
  - user overrides with reason and expiry
  - permission preview
  - no self-escalation and a delegation ceiling
  - last-active-Super-Admin protection
  - audit with before and after values
  - session refresh after changes
  - no wildcards that grant future permissions

## Decision (proposed)

### 1. Data model (TRD §8 tables)

- **`permissions`.** A **code-owned registry** in `apps/api/src/rbac/permissions.ts`, synced to the table by an idempotent seed.
  - Key format `<module>.<resource?>.<action>` (e.g. `events.publish`, `payments.refund`, `reports.export`, `rbac.roles.manage`).
  - Columns: `module`, `resource`, `action`, `risk_level` (`normal` | `high` | `critical`) and `description`.
  - Keys are **never reused or renamed**; they are deprecated instead.
- **`roles`.** Columns: `key`, `name`, `is_system_template`, `status`.
  - The 10 PRD templates are seeded and **editable**.
  - `super_admin` is the only role with `is_super_admin = true`.
- **`role_permissions`.** Columns: `role_id`, `permission_id`, `scope_type`, `scope_constraint` (JSON allow-list, e.g. `{ "cityIds": [...] }`).
  - **Explicit rows only. There are no wildcards.** A new permission is granted to no role until someone grants it.
  - Super Admin is the exception, implemented as an explicit flag, not as a `*` grant.
- **`user_roles`.** Columns: `user_id`, `role_id`, `assigned_by`, `reason`, `effective_from`, `effective_to`, `revoked_at`.
- **`user_permission_overrides`.** Columns: `user_id`, `permission_id`, `effect` (`ALLOW` | `DENY`), `scope_type`, `scope_constraint`, `reason` (required), `expires_at`, `created_by`.
- **`access_scopes`.** Concrete assignments: `user_id`, `scope_type` (`DEPARTMENT`, `CITY`, `EVENT`), `scope_id`.
  - "Assigned lead" and "owned record" scopes are **derived** from the resource (`lead.assigned_to = user`, `record.owner_id = user`), not stored.
- **`staff_departments`.** A minimal lookup table for the department scope.

### 2. Evaluator

One **pure** function, shared by enforcement and the preview (ADM-09):

```text
evaluate(user, permissionKey, resource?) →
  1. user inactive / suspended / MFA required-but-missing       → DENY
  2. collect active grants: role_permissions of roles whose user_roles row is effective now
     + ALLOW overrides not expired
  3. if any non-expired DENY override matches permissionKey (scope-matched) → DENY   (explicit deny wins)
  4. if no grant for permissionKey                                → DENY   (deny by default)
  5. if resource given: ALLOW iff at least one grant's scope contains the resource
       GLOBAL ⊇ CITY ⊇ EVENT; DEPARTMENT; ASSIGNED_LEAD (lead.assignee = user); OWNED_RECORD (owner = user)
     else (list endpoints): return the UNION of grant scopes as a query filter
  6. return ALLOW + matched grant(s) for audit
```

- Super Admin short-circuits at step 2 to ALLOW. It is still subject to step 1 and to the delegation rules in §4.

### 3. Enforcement

These are all mandatory:

- **Guard.** A global Nest `PermissionGuard`. Endpoints without `@RequirePermission` or `@Public` fail closed. A unit test enumerates every route and fails CI if one is undeclared.
- **Resource scope.** Services call `authz.assertScope(user, key, resource)` after loading a resource and **before returning or mutating it**. On scope failure the API returns 404, so a resource outside the user's scope does not reveal that it exists. It returns 403 when the resource is visible but the action is not.
- **List queries.** List endpoints apply `authz.scopeFilter(user, key)` inside the DB query, never by filtering in memory after fetching.
- **High-risk actions** (`risk_level` ≥ `high`: publish, price change, refund, export, RBAC changes, check-in undo):
  - require a reason
  - write `audit_logs` with before and after values
  - may require step-up re-authentication

### 4. Delegation and safety rules

- **No self-escalation.** A user cannot change their own roles, overrides or scopes.
- **Delegation ceiling.** An assigner can grant only permissions **and scopes** they hold themselves with a `rbac.*.delegate` right. Admin cannot grant `rbac.*` beyond their own ceiling, and only Super Admin can grant Super Admin.
- **Last Super Admin.**
  - The last active Super Admin cannot be deactivated, demoted, suspended or deleted.
  - The check runs inside the same transaction, with `SELECT … FOR UPDATE` on Super Admin rows.
- **Approval thresholds.** Refunds above X need a second approver, and so on. These are configurable settings decided under D9 and D11.

### 5. Caching and revocation

- **Cache.** Effective grants are cached per user, in memory or Redis, keyed by a `permissions_version` counter on `users`. Any role, override, scope or role-permission change increments the affected users' versions.
- **Critical changes.** A removed grant or a scope reduction also **revokes the affected users' sessions** (ADR-006).

### 6. Audit

`audit_logs` columns:

- actor user ID and the actor's effective role keys
- action and permission key
- target type and ID
- `before` and `after` JSON with sensitive fields redacted
- reason, request ID, IP hash, user agent and timestamp

Writes are append-only (ADR-005). Searchable audit is delivered in Phase 10 (ADM-20).

### 7. Tests (Phase 2 exit gate)

- **Evaluator.** Unit tests covering the precedence table exhaustively.
- **Direct API matrix.** A role × permission × scope × positive/negative matrix driven from a fixture file. It covers every case in Milestones §5, including the Event Manager, Sales Executive, Finance, Support export, Check-in, Viewer, delegation-ceiling and last-Super-Admin cases.

## Alternatives considered

| Option | Why not chosen |
|---|---|
| Casbin or CASL policy engine | An extra DSL. Scopes are DB-relational here, and a small evaluator is easier to audit and test exhaustively. |
| Permissions only in code (no DB) | Roles must be editable from the admin UI (ADM-03, ADM-05). |
| JWT-embedded permissions | Revocation lag (ADR-006). |

## Consequences

- **Order of work.** Every protected admin module (Phases 4–10) depends on this. RBAC precedes them, per Milestones §2.
- **Registration rule.** Each new endpoint must register its permission key, and the CI route-enumeration test enforces it.

## Open questions / founder input

- **D9:** the default grant sets per role template. A draft matrix is produced in Phase 2 for approval.
- **D9:** the refund and discount approval thresholds, and which roles require step-up re-authentication.
