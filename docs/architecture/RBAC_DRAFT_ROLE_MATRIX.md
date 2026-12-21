# RBAC draft role matrix (D9): **DRAFT, NOT APPLIED**

**Status:** awaiting founder approval (decision D9). Nothing in this file is active.

Until it is approved, the nine role templates other than Super Admin have **no grants**. Anyone holding only those roles can sign in but can do nothing, which is deny by default.

## Scope of this draft

- It covers only the 12 permissions that exist today: staff, roles and audit.
- Domain permissions are added with their modules in later phases, each with its own approval. These include events, bookings, payments, refunds, CRM and check-in.
- **No financial limits are proposed here**; none are invented.
- The data lives in `apps/api/src/cli/rbac-draft-matrix.ts`, and a test keeps that file and this table identical.

## How it would be applied (only after approval)

```
npm run build -w api
npm run seed:rbac-draft-matrix -w api                      # dry run: prints the changes
npm run seed:rbac-draft-matrix -w api -- --apply --approved-by="<name>" --decision="D9 <date>"
```

Applying it does four things:

- It replaces the grants of each listed template.
- It signs out every holder of a changed role (ADR-006 §7).
- It writes one audit record per role.
- It never touches `super_admin`, which holds every permission by its flag.

## Proposed grants

**Scope meanings:**

- **GLOBAL:** everywhere.
- **DEPARTMENT:** the staff member's assigned departments (`staff_access_scopes`).

| Role | Permission | Scope |
|---|---|---|
| `admin` | `rbac.users.read` | GLOBAL |
| `admin` | `rbac.users.invite` | GLOBAL |
| `admin` | `rbac.users.manage` | GLOBAL |
| `admin` | `rbac.sessions.revoke` | GLOBAL |
| `admin` | `rbac.roles.read` | GLOBAL |
| `admin` | `rbac.roles.assign` | GLOBAL |
| `admin` | `rbac.scopes.manage` | GLOBAL |
| `admin` | `rbac.departments.manage` | GLOBAL |
| `admin` | `audit.read` | GLOBAL |
| `event_manager` | `rbac.users.read` | DEPARTMENT |
| `sales_manager` | `rbac.users.read` | DEPARTMENT |
| `finance_manager` | `rbac.users.read` | DEPARTMENT |
| `marketing_manager` | `rbac.users.read` | DEPARTMENT |

These roles get no grants in this draft: `sales_executive`, `support_executive`, `check_in_staff` and `viewer`.

## Reserved for Super Admin in this draft

These are the critical permissions:

- `rbac.roles.manage`
- `rbac.overrides.manage`
- `rbac.users.mfa_reset`

MFA reset also requires the actor to be a Super Admin (ADR-006 §5), whatever their grants.

Because of the delegation ceiling, an Admin can assign only roles whose grants they hold themselves. They can never assign Super Admin.

## Questions for the founder

1. Should Admin hold `rbac.roles.manage`, or should role design stay with Super Admin?
2. Should managers see staff only in their own departments (as drafted), or everyone?
3. Should Finance Manager hold `audit.read`?
